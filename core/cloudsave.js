/* ============================================================
 * core/cloudsave.js · 云存档（网页版专用）
 *
 * 本地存档仍然走 localStorage，这一层只做「多一台设备也能接着玩」：
 *   登录（微信网页授权） → 拉一次云端档 → 与本地比新旧 → 谁新用谁
 *   之后每 60 秒把本地档推一次，换设备登录就自动下来。
 *
 * 设计取舍：
 *   · 不自动覆盖。云端更新时只挂一个 pending，等玩家在面板里点「载入」，
 *     免得在另一台设备随手一进就把当前进度冲掉。
 *   · 所有失败都落到 st.error 显示在面板上，不抛异常、不影响单机玩法。
 *   · 没有 DOM（微信小游戏 / Node 测试）时 available() 直接 false，
 *     上层连入口都不画。
 * ============================================================ */

var cfg = require('../config/index.js');
var platform = require('../platform.js');
var save = require('./save.js');

var CC = cfg.cloud;

var client = null;

/* 面板与提示都读这个对象，不要再另存一份状态 */
var st = {
    ready: false,       /* SDK 拿到了、client 建好了 */
    user: null,         /* { id, name, avatarUrl } */
    busy: '',           /* '' | 'login' | 'pull' | 'push' */
    error: '',
    online: false,      /* 至少成功连过一次服务器 */
    lastPushAt: 0,
    lastPullAt: 0,
    cloud: null,        /* { savedAt, rev, payload, summary } */
    pending: null       /* 云端比本地新时，暂存待玩家确认的 payload */
};

/* ---------------- 环境 ---------------- */

function sdkGlobal() {
    if (typeof window === 'undefined') return null;
    return window.WorkBuddyCloud || null;
}

function hasDom() {
    return typeof window !== 'undefined' && typeof location !== 'undefined';
}

function available() {
    return !!CC.enabled && hasDom() && !!sdkGlobal();
}

/* ---------------- 小工具 ---------------- */

function summaryOf(payload) {
    if (!payload || typeof payload !== 'object') return null;
    return {
        version: payload.v || 0,
        coins: Number(payload.coins && payload.coins.fish) || 0,
        fish: (payload.fish || []).length,
        bag: (payload.caught || []).length,
        eggs: (payload.eggs || []).length,
        codex: (payload.discovered || []).length,
        savedAt: Number(payload.savedAt) || 0
    };
}

function localSavedAt() {
    var raw = platform.getStorage(save.KEY);
    return (raw && Number(raw.savedAt)) || 0;
}

function userLabel() {
    if (!st.user) return '';
    if (st.user.name) return String(st.user.name);
    var id = String(st.user.id || '');
    return id ? ('玩家 ' + id.slice(-6)) : '已登录';
}

function clearCallbackParams() {
    if (!hasDom() || !window.history) return;
    try {
        var url = new URL(location.href);
        ['code', 'state', 'provider'].forEach(function (k) { url.searchParams.delete(k); });
        history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (e) { /* 改地址栏失败不影响登录结果 */ }
}

/* ---------------- 初始化 / 会话 ---------------- */

function init() {
    if (client) return st;
    if (!available()) {
        st.error = hasDom() ? '' : '只有网页版支持云存档';
        return st;
    }
    var WB = sdkGlobal();
    if (typeof WB.createWorkBuddyCloud !== 'function') {
        st.error = '云存档组件没加载出来';
        return st;
    }
    try {
        client = WB.createWorkBuddyCloud({
            endpoint: CC.endpoint,
            oauthRelayBaseUrl: CC.oauthRelayBaseUrl,
            publishableKey: CC.publishableKey
        });
    } catch (e) {
        client = null;
        st.error = '云存档初始化失败';
        return st;
    }
    st.ready = true;
    resume();
    return st;
}

/* 启动时跑一次：先处理授权回调，再恢复已有会话，最后拉云端档。
 * 整个过程不阻塞游戏，失败只写 st.error。 */
function resume() {
    if (!client) return;

    var hasCb = false;
    var provider = '';
    if (hasDom()) {
        try {
            var url = new URL(location.href);
            hasCb = url.searchParams.has('code') || url.searchParams.has('error');
            provider = url.searchParams.get('provider') || '';
        } catch (e) { hasCb = false; }
    }

    var chain = Promise.resolve(null);

    if (hasCb) {
        var handler = provider === 'workbuddy'
            ? client.auth.handleWorkBuddyCallback
            : (provider === 'wechat' ? client.auth.handleWechatWebCallback : null);
        if (typeof handler !== 'function') {
            st.error = '这个登录方式用不了，请更新页面后重试';
            return;
        }
        st.busy = 'login';
        chain = handler.call(client.auth).then(function (r) {
            st.busy = '';
            if (r && r.error) {
                st.error = r.error.message || '登录失败';
                return null;
            }
            if (r && r.data) {
                st.user = r.data.user || null;
                clearCallbackParams();
                return r.data;
            }
            /* 空结果 = 普通打开，不是错误 */
            return null;
        });
    }

    chain.then(function () {
        return client.auth.getSession();
    }).then(function (r) {
        if (r && r.error) throw r.error;
        var s = r && r.data;
        if (s && s.user) {
            st.user = s.user;
            return pull();
        }
        return null;
    }).catch(function (e) {
        st.busy = '';
        st.error = (e && e.message) || '连接云端失败';
    });
}

/* 微信网页登录：微信内一键授权，电脑浏览器出二维码 */
function signIn() {
    if (!client) init();
    if (!client) return;
    if (st.busy) return;

    var back = '';
    try {
        var url = new URL(location.href);
        ['code', 'state', 'provider'].forEach(function (k) { url.searchParams.delete(k); });
        back = url.toString();
    } catch (e) {
        back = CC.endpoint + '/';
    }

    st.busy = 'login';
    st.error = '';
    client.auth.signInWithOAuth({
        provider: 'wechat',
        redirectTo: back
    }).then(function (r) {
        st.busy = '';
        if (r && r.error) {
            st.error = r.error.message || '打开微信登录失败';
            return;
        }
        if (r && r.data && r.data.url) location.assign(r.data.url);
        else st.error = '没有拿到登录地址';
    }, function (e) {
        st.busy = '';
        st.error = (e && e.message) || '打开微信登录失败';
    });
}

function signOut() {
    if (!client) return Promise.resolve(false);
    return client.auth.signOut().then(function () {
        st.user = null;
        st.cloud = null;
        st.pending = null;
        st.lastPushAt = 0;
        st.error = '';
        return true;
    }, function () {
        st.error = '退出登录失败';
        return false;
    });
}

/* ---------------- 拉 / 推 ---------------- */

/* 判断该不该把云端档推给玩家确认。
 * 两种情况：
 *   1) 云端明显更新 —— 典型是另一台设备刚玩过；
 *   2) 本机几乎没进度（换设备、清过缓存）但云端有档 —— 这时候如果直接
 *      自动上传，会用开局档把老玩家的云端进度覆盖掉，所以一并提示。 */
function decidePending() {
    if (!st.cloud) {
        st.pending = null;
        return;
    }
    var local = localSavedAt();
    var raw = platform.getStorage(save.KEY) || {};
    var playSec = Number(raw.stats && raw.stats.playSeconds) || 0;
    var newer = st.cloud.savedAt - local > CC.newerSeconds * 1000;
    var freshDevice = playSec < CC.freshDeviceSeconds;
    st.pending = (newer || freshDevice) ? st.cloud.payload : null;
}

function pull() {
    if (!client || !st.user) return Promise.resolve(null);
    if (st.busy) return Promise.resolve(null);

    st.busy = 'pull';
    return client.database
        .from(CC.table)
        .select('payload, rev, saved_at')
        .eq('slot', CC.slot)
        .maybeSingle()
        .then(function (r) {
            st.busy = '';
            st.lastPullAt = Date.now();
            if (r && r.error) {
                st.error = r.error.message || '读取云端存档失败';
                return null;
            }
            var row = r && r.data;
            if (!row || !row.payload) {
                st.cloud = null;
                st.pending = null;
                st.online = true;
                return null;
            }
            st.online = true;
            st.cloud = {
                savedAt: Date.parse(row.saved_at) || 0,
                rev: Number(row.rev) || 0,
                payload: row.payload,
                summary: summaryOf(row.payload)
            };
            st.error = '';
            decidePending();
            return st.cloud;
        }, function (e) {
            st.busy = '';
            st.error = (e && e.message) || '读取云端存档失败';
            return null;
        });
}

function push(state) {
    if (!client || !st.user) return Promise.resolve(false);
    if (st.busy) return Promise.resolve(false);

    var payload = save.serialize(state);
    var size = 0;
    try { size = JSON.stringify(payload).length; } catch (e) { size = 0; }
    if (size > CC.maxBytes) {
        st.error = '存档太大，暂时传不上去';
        return Promise.resolve(false);
    }

    st.busy = 'push';
    var row = {
        slot: CC.slot,
        payload: payload,
        saved_at: new Date().toISOString()
    };

    return client.database
        .from(CC.table)
        .upsert(row, { onConflict: 'owner_id,slot' })
        .select()
        .then(function (r) {
            st.busy = '';
            if (r && r.error) {
                st.error = r.error.message || '上传失败';
                return false;
            }
            /* 空数组 = 被 RLS 挡了，不是成功 */
            if (!r || !r.data || !r.data.length) {
                st.error = '上传没有生效，请重新登录再试';
                return false;
            }
            var back = r.data[0];
            st.error = '';
            st.online = true;
            st.lastPushAt = Date.now();
            st.cloud = {
                savedAt: Date.parse(back.saved_at) || Date.now(),
                rev: Number(back.rev) || 0,
                payload: payload,
                summary: summaryOf(payload)
            };
            st.pending = null;
            return true;
        }, function (e) {
            st.busy = '';
            st.error = (e && e.message) || '网络异常，上传失败';
            return false;
        });
}

/* 主循环每 6 秒存一次本地，这里按 autoPushSeconds 节流，别把数据库当 localStorage 使。
 * pending 期间暂停自动上传：云端更新还没被玩家确认，不能悄悄用本机旧档盖掉它。 */
function autoPush(state) {
    if (!client || !st.user || st.busy || st.pending) return;
    var now = Date.now();
    if (now - st.lastPushAt < CC.autoPushSeconds * 1000) return;
    push(state);
}

/* ---------------- 接管云端档 ---------------- */

/* 返回可以直接替换 env.state 的新 state；解析失败返回 null。
 * 调用方负责：reinit 渲染、ensurePlacement、立刻本地落盘。 */
function adopt(payload) {
    var next = save.adopt(payload);
    if (!next) {
        st.error = '云端存档读不出来（版本不匹配）';
        return null;
    }
    st.pending = null;
    return next;
}

module.exports = {
    available: available,
    init: init,
    resume: resume,
    signIn: signIn,
    signOut: signOut,
    pull: pull,
    push: push,
    autoPush: autoPush,
    adopt: adopt,
    summaryOf: summaryOf,
    localSavedAt: localSavedAt,
    userLabel: userLabel,
    status: st
};

/* 截图 / 自动化核对界面状态用；小游戏里 window 不存在，这行自然跳过 */
if (typeof window !== 'undefined') window.__cloudState = st;
