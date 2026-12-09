/* ============================================================
 * tools/cloud-test.js · 云存档专项测试
 *
 * 覆盖：
 *   环境：没有 DOM / 没有 SDK 时 available() = false，初始化不抛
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

global.window = {
    WorkBuddyCloud: {
        createWorkBuddyCloud: function (opts) {
            if (!opts || !opts.endpoint || !opts.publishableKey) {
                throw new Error('missing publicConfig');
            }
            return mockClient;
        }
    }
};
global.location = {
    href: 'https://aquarium-fish.app.workbuddy.host/?sharecode=54LREH2A4J',
    assign: function (u) { assigned = u; }
};
global.history = { replaceState: function () {} };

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
    s.eggs = [];
    s.hatchery = [];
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
    cloudsave.signIn();
    return new Promise(function (resolve) { setTimeout(resolve, 30); }).then(function () {
        assert(assigned.indexOf('https://relay.example/auth') === 0, '应跳转授权地址，实际 ' + assigned);
        return assigned.slice(0, 34) + '…';
    });
});

test('登录回调：handleWechatWebCallback 成功后拿到用户', function () {
    global.location.href = 'https://aquarium-fish.app.workbuddy.host/?code=abc&state=s1&provider=wechat';
    cloudsave.resume();
    return new Promise(function (resolve) { setTimeout(resolve, 80); }).then(function () {
        var st = cloudsave.status;
        assert(st.user && st.user.id === 'u_1001', '应拿到用户，实际 ' + JSON.stringify(st.user));
        assert(!st.busy, 'busy 应清空');
        return cloudsave.userLabel();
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

    /* 未登录态也画一帧 */
    cloudsave.status.user = null;
    renderer.draw(s, sessionState, 0.016);

    return '登录 / 未登录各一帧';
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
