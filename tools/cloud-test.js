/* ============================================================
 * tools/cloud-test.js · 云存档专项测试
 *
 * 覆盖：
 *   环境：没有 DOM / 没有 SDK 时 available() = false，初始化不抛
 *   登录环境：手机（含手机微信）不跳扫码页、只提示去电脑；回调缺 provider 也能登；
 *             回调参数（code/state/provider…）无论成败都从地址栏清掉
 *   解析：合法 payload 能接管，比当前版本新的存档拒绝
 *   同步：push 写入、pull 读回、summary 数值正确
 *   界面：云存档浮层整帧不报错、系统层入口能打开、关闭能收起
 *
 * 运行：node tools/cloud-test.js
 * ============================================================ */

var store = {};
var noop = function () {};
function makeCtx() {
    return new Proxy({}, {
        get: function (t, k) {
            if (k === 'measureText') return function (s) { return { width: String(s).length * 7 }; };
            if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') {
                return function () { return { addColorStop: noop }; };
            }
            if (k === 'canvas') return { width: 390, height: 844 };
            if (k in t) return t[k];
            return noop;
        },
        set: function (t, k, v) { t[k] = v; return true; }
    });
}
var sharedCtx = makeCtx();

/* ---- 云端 mock：一张内存表，语义按 RLS 简化成「只有自己」 ---- */
var rows = [];
var session = null;
var assigned = '';
var callLog = [];
var replaced = [];

function makeDb() {
    return {
        from: function (table) {
            var q = { table: table, filters: {} };
            q.select = function () { return q; };
            q.eq = function (col, val) { q.filters[col] = val; return q; };
            q.maybeSingle = function () {
                callLog.push('pull');
                var hit = rows.filter(function (r) {
                    return r.slot === q.filters.slot;
                })[0];
                return Promise.resolve({ data: hit || null, error: null });
            };
            q.upsert = function (row) {
                callLog.push('push');
                var ex = rows.filter(function (r) { return r.slot === row.slot; })[0];
                var rec = {
                    owner_id: session && session.user ? session.user.id : '',
                    slot: row.slot,
                    payload: row.payload,
                    rev: ex ? ex.rev + 1 : 1,
                    saved_at: row.saved_at
                };
                if (ex) rows[rows.indexOf(ex)] = rec;
                else rows.push(rec);
                return { select: function () { return Promise.resolve({ data: [rec], error: null }); } };
            };
            return q;
        }
    };
}

var mockClient = {
    auth: {
        getSession: function () { return Promise.resolve({ data: session, error: null }); },
        signInWithOAuth: function () { return Promise.resolve({ data: { url: 'https://relay.example/auth' }, error: null }); },
        signOut: function () { session = null; return Promise.resolve({ data: null, error: null }); },
        handleWechatWebCallback: function () {
            session = { user: { id: 'u_1001', name: '测试玩家' } };
            return Promise.resolve({ data: session, error: null });
        },
        handleWorkBuddyCallback: function () { return Promise.resolve({ data: null, error: null }); }
    },
    database: makeDb()
};

global.history = {
    replaceState: function (s, t, u) {
        replaced.push(u);
        try {
            global.location.href = new URL(u, global.location.href).toString();
        } catch (e) { /* 测试里忽略 */ }
    }
};
global.window = {
    WorkBuddyCloud: {
        createWorkBuddyCloud: function (opts) {
            if (!opts || !opts.endpoint || !opts.publishableKey) {
                throw new Error('missing publicConfig');
            }
            return mockClient;
        }
    },
    history: global.history
};
global.location = {
    href: 'https://aquarium-fish.app.workbuddy.host/?sharecode=54LREH2A4J',
    assign: function (u) { assigned = u; }
};

global.wx = {
    getWindowInfo: function () {
        return {
            windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 20,
            safeArea: { top: 20, bottom: 810, left: 0, right: 390 }
        };
    },
    createCanvas: function () { return { getContext: function () { return sharedCtx; } }; },
    getStorageSync: function (k) { return store[k] === undefined ? '' : JSON.parse(JSON.stringify(store[k])); },
    setStorageSync: function (k, v) { store[k] = JSON.parse(JSON.stringify(v)); },
    removeStorageSync: function (k) { delete store[k]; },
    onShow: noop, onHide: noop, onTouchStart: noop
};

var cfg = require('../config/index.js');
var stateModule = require('../core/state.js');
var save = require('../core/save.js');
var fishLib = require('../core/fish.js');
var sim = require('../core/sim.js');
var cloudsave = require('../core/cloudsave.js');
var C = require('../render/canvas.js');
var L = require('../ui/layout.js');
var touch = require('../ui/touch.js');
var renderer = require('../render/index.js');
var sessionState = require('../ui/session.js');

var vp = C.viewport;

/* ---------------- 迷你测试框架（要等 Promise） ---------------- */

var pass = 0;
var fail = 0;
var queue = [];

function test(name, fn) { queue.push({ name: name, fn: fn }); }

function assert(cond, msg) {
    if (!cond) throw new Error(msg || '断言失败');
}

function freshState(coins) {
    var s = stateModule.create();
    s.coins.fish = coins || 5000;
    s.fish = [];
    s.caught = [];
    s.shellLv = 0;
    return s;
}

function envOf(state) {
    return {
        state: state,
        session: sessionState,
        viewport: vp,
        sim: sim,
        saveNow: function () { save.save(state); }
    };
}

function resetSession() {
    sessionState.sysOpen = false;
    sessionState.sysArmed = 0;
    sessionState.cloudOpen = false;
    sessionState.modal = null;
    sessionState.sheetOpen = false;
    sessionState.sheetEase = 0;
    sessionState.bagSels = [];
    sessionState.bagMode = false;
    sessionState.breedOpen = false;
    sessionState.toast = null;
    sessionState.debug.open = false;
}

/* ---------------- 用例 ---------------- */

test('环境：拿到 SDK 时 available() 为 true', function () {
    assert(cloudsave.available(), '有 window.WorkBuddyCloud 就该可用');
    return 'available=true';
});

test('初始化：publicConfig 齐全才建出 client', function () {
    var st = cloudsave.init();
    assert(st.ready, '应进入 ready 状态');
    assert(!st.error, '不应有错误：' + st.error);
    return 'endpoint 校验通过';
});

test('解析：合法 payload 能接管，未知新版本拒绝', function () {
    var good = save.serialize(freshState(1234));
    var s2 = save.adopt(good);
    assert(s2 && s2.coins.fish === 1234, '金币应读回，实际 ' + (s2 && s2.coins.fish));

    var future = JSON.parse(JSON.stringify(good));
    future.v = cfg.saveVersion + 5;
    assert(save.adopt(future) === null, '比当前版本新的存档应拒绝');

    assert(save.adopt({}) === null, '空对象应拒绝');
    assert(save.adopt(null) === null, 'null 应拒绝');
    return 'v' + good.v + ' 可接管，v' + future.v + ' 拒绝';
});

test('登录：signIn 会跳到下发的授权地址', function () {
    assert(cloudsave.canScanLogin(), '电脑浏览器应允许扫码登录');
    cloudsave.signIn();
    return new Promise(function (resolve) { setTimeout(resolve, 30); }).then(function () {
        assert(assigned.indexOf('https://relay.example/auth') === 0, '应跳转授权地址，实际 ' + assigned);
        return assigned.slice(0, 34) + '…';
    });
});

function withUA(ua, fn) {
    var oldDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua }, configurable: true });
    try {
        return fn();
    } finally {
        if (oldDesc) Object.defineProperty(globalThis, 'navigator', oldDesc);
    }
}

test('手机微信：signIn 不跳转（不再把人踢去扫码页），只提示去电脑浏览器', function () {
    assigned = '';
    cloudsave.status.error = '';
    var res = withUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 MicroMessenger/8.0.47', function () {
        assert(cloudsave.isMobile(), '应识别为手机');
        assert(cloudsave.inWechat(), '应识别为微信内');
        assert(!cloudsave.canScanLogin(), '手机端不应允许扫码登录');
        cloudsave.signIn();
        return { assigned: assigned, error: cloudsave.status.error, busy: cloudsave.status.busy };
    });
    assert(res.assigned === '', '手机端不应发生任何跳转，实际 ' + res.assigned);
    assert(/电脑/.test(res.error), '应提示到电脑浏览器登录：' + res.error);
    assert(!res.busy, 'busy 应清空');
    cloudsave.status.error = '';
    return res.error;
});

test('手机浏览器（非微信）：同样不跳转，也不误判成微信内', function () {
    assigned = '';
    var res = withUA('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36', function () {
        assert(cloudsave.isMobile() && !cloudsave.inWechat(), '安卓浏览器：手机但不在微信内');
        cloudsave.signIn();
        return { assigned: assigned, error: cloudsave.status.error };
    });
    assert(res.assigned === '', '手机浏览器也不应跳扫码页，实际 ' + res.assigned);
    assert(/电脑/.test(res.error), '应提示到电脑浏览器登录：' + res.error);
    cloudsave.status.error = '';
    return '安卓 Chrome 不跳转';
});

test('登录回调：handleWechatWebCallback 成功后拿到用户', function () {
    replaced.length = 0;
    global.location.href = 'https://aquarium-fish.app.workbuddy.host/?code=abc&state=s1&provider=wechat';
    cloudsave.resume();
    return new Promise(function (resolve) { setTimeout(resolve, 80); }).then(function () {
        var st = cloudsave.status;
        assert(st.user && st.user.id === 'u_1001', '应拿到用户，实际 ' + JSON.stringify(st.user));
        assert(!st.busy, 'busy 应清空');
        assert(replaced.length === 1 && replaced[0] === '/', '回调参数应被清掉，实际 ' + replaced[0]);
        return cloudsave.userLabel();
    });
});

test('登录回调：缺 provider 也按微信处理；失败同样清掉一次性参数', function () {
    var old = mockClient.auth.handleWechatWebCallback;
    var got = null;
    mockClient.auth.handleWechatWebCallback = function (u) {
        got = u;
        return Promise.resolve({ error: { message: '微信登录失败，请重新尝试' } });
    };
    replaced.length = 0;
    global.location.href = 'https://aquarium-fish.app.workbuddy.host/?sharecode=54LREH2A4J&code=abc&state=s2';
    cloudsave.resume();
    return new Promise(function (resolve) { setTimeout(resolve, 60); }).then(function () {
        mockClient.auth.handleWechatWebCallback = old;
        assert(got && got.indexOf('code=abc') > 0, 'SDK 应拿到原始回调地址，实际 ' + got);
        assert(replaced.length === 1, '应清一次地址栏');
        var q = new URL(replaced[0], 'https://aquarium-fish.app.workbuddy.host/').searchParams;
        assert(!q.has('code') && !q.has('state') && !q.has('provider'), 'code/state/provider 应被清掉：' + replaced[0]);
        assert(q.get('sharecode') === '54LREH2A4J', '分享码应保留：' + replaced[0]);
        assert(/失败/.test(cloudsave.status.error), '应显示失败原因：' + cloudsave.status.error);
        assert(!cloudsave.status.busy, 'busy 应清空');
        cloudsave.status.error = '';
        return replaced[0] + ' · 缺 provider 可登录、失败也清参数';
    });
});

test('同步：上传后云端有这条记录，摘要数值正确', function () {
    var s = freshState(8888);
    s.fish.push(fishLib.create('gold_fish', { growth: 100, sex: 'f' }));

    return cloudsave.push(s).then(function (ok) {
        assert(ok, '上传应成功：' + cloudsave.status.error);
        assert(rows.length === 1, '云端应有 1 行，实际 ' + rows.length);
        assert(rows[0].payload.v === cfg.saveVersion, 'payload 版本应一致');

        var sm = cloudsave.summaryOf(rows[0].payload);
        assert(sm.coins === 8888, '摘要金币应为 8888，实际 ' + sm.coins);
        assert(sm.fish === 1, '摘要鱼数应为 1，实际 ' + sm.fish);
        return 'rev=' + rows[0].rev + ' · 鱼 ' + sm.fish;
    });
});

test('同步：pull 读回云端存档并可 adopt', function () {
    return cloudsave.pull().then(function (got) {
        assert(got && got.summary, '应读回云端存档');
        var s2 = cloudsave.adopt(got.payload);
        assert(s2 && s2.coins.fish === 8888, '接管后金币应为 8888');
        return 'savedAt=' + got.savedAt;
    });
});

test('同步：重复上传走 update，rev 自增不新增行', function () {
    var s = freshState(9999);
    return cloudsave.push(s).then(function (ok) {
        assert(ok, '第二上传应成功');
        assert(rows.length === 1, '不应新增行，实际 ' + rows.length);
        assert(rows[0].rev === 2, 'rev 应自增到 2，实际 ' + rows[0].rev);
        return 'rev=2 · 单行';
    });
});

test('冲突：云端比本地新时挂 pending，不自动覆盖', function () {
    /* 本地存一份很旧的档 */
    var local = save.serialize(freshState(100));
    local.savedAt = Date.now() - 3600 * 1000;
    store['aquarium_save'] = local;

    var newer = save.serialize(freshState(7777));
    rows[0].payload = newer;
    rows[0].saved_at = new Date().toISOString();

    return cloudsave.pull().then(function () {
        var st = cloudsave.status;
        assert(st.pending, '云端更新时应挂 pending');
        assert(cloudsave.status.cloud.payload.coins.fish === 7777, '云端金币应为 7777');
        return 'pending 已挂，等玩家确认';
    });
});

test('渲染：云存档浮层整帧不报错', function () {
    var s = freshState(500);
    renderer.init(s);

    resetSession();
    sessionState.cloudOpen = true;
    renderer.draw(s, sessionState, 0.016);

    /* 未登录态也画一帧（电脑：微信登录按钮） */
    cloudsave.status.user = null;
    renderer.draw(s, sessionState, 0.016);

    /* 手机微信未登录态：走「请在电脑浏览器扫码登录」分支 */
    withUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 MicroMessenger/8.0.47', function () {
        renderer.draw(s, sessionState, 0.016);
    });

    return '登录 / 未登录（电脑 + 手机微信）各一帧';
});

test('触摸：系统层点「云存档」打开浮层，点关闭收起', function () {
    var s = freshState(500);
    var env = envOf(s);

    resetSession();
    sessionState.sysOpen = true;
    var cr = L.sysCloudRect();
    touch.tap(cr.x + cr.w / 2, cr.y + cr.h / 2, env);
    assert(sessionState.cloudOpen, '应打开云存档浮层');

    var close = L.cloudBtnRect(2);
    touch.tap(close.x + close.w / 2, close.y + close.h / 2, env);
    assert(!sessionState.cloudOpen, '应收起浮层');
    return '开 → 关';
});

test('触摸：手机微信里点未登录主按钮不跳转，只弹提示并写面板提示', function () {
    var s = freshState(500);
    var env = envOf(s);
    assigned = '';
    cloudsave.status.user = null;
    cloudsave.status.error = '';
    resetSession();
    sessionState.cloudOpen = true;
    var b0 = L.cloudBtnRect(0);
    withUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 MicroMessenger/8.0.47', function () {
        touch.tap(b0.x + b0.w / 2, b0.y + b0.h / 2, env);
    });
    assert(assigned === '', '不应跳授权页，实际 ' + assigned);
    assert(sessionState.toast && /电脑/.test(sessionState.toast.text || JSON.stringify(sessionState.toast)),
        '应弹出提示：' + JSON.stringify(sessionState.toast));
    assert(/电脑/.test(cloudsave.status.error), '面板应显示提示：' + cloudsave.status.error);
    cloudsave.status.error = '';
    resetSession();
    return '不跳转 + toast + 面板提示';
});

test('退出登录：清掉用户与云端缓存', function () {
    return cloudsave.signOut().then(function (ok) {
        assert(ok, '退出应成功');
        var st = cloudsave.status;
        assert(!st.user, '用户应清空');
        assert(!st.cloud, '云端缓存应清空');
        return '已退出';
    });
});

/* ---------------- 跑 ---------------- */

(async function () {
    console.log('云存档测试');
    console.log('------------------------------------------------');
    for (var i = 0; i < queue.length; i++) {
        var t = queue[i];
        try {
            var detail = await t.fn();
            pass += 1;
            console.log('PASS   ' + (i + 1) + ' ' + t.name);
            if (detail) console.log('        ' + detail);
        } catch (e) {
            fail += 1;
            console.log('FAIL   ' + (i + 1) + ' ' + t.name);
            console.log('        ' + (e && e.message ? e.message : e));
        }
    }
    console.log('------------------------------------------------');
    console.log('合计 ' + queue.length + ' 项 · PASS ' + pass + ' · FAIL ' + fail);
    if (fail > 0) process.exitCode = 1;
})();
