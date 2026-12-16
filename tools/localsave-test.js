/* ============================================================
 * tools/localsave-test.js · 本地存档加固专项测试（1.2.1）
 *
 * 覆盖：
 *   双写：save 同时写主键 aquarium_save 与备份键 aquarium_save_bak
 *   读档：主存档正常时优先主键（备份是旧值也不会盖掉新档）
 *   恢复：主存档损坏 / 主存档被清掉 → 从备份恢复（source='backup'）
 *   写入失败：主键写失败不抛错，meta.ok=false，备份仍是最新，load 能从备份拿回最新进度
 *   清档：主键、备份键、旧键一起清掉，load 返回 null
 *   IndexedDB 兜底：小游戏/Node 环境不可用，loadFromBackup() 直接 resolve(null)
 *   老档兼容：v11 档照常迁移，回写后自动生成备份，备份可恢复
 *   系统面板：本机状态行 / 已保存时间 / 写入失败提示渲染不报错，且不遮挡按钮
 *
 * 运行：node tools/localsave-test.js
 * ============================================================ */

var store = {};
var noop = function () {};
var failKeys = {};

function makeCtx(rec) {
    return new Proxy({}, {
        get: function (t, k) {
            if (k === 'measureText') return function (s) { return { width: String(s).length * 7 }; };
            if (k === 'fillText') return function (s) { if (rec) rec.push(String(s)); };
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
var sharedCtx = makeCtx(null);
global.wx = {
    getWindowInfo: function () {
        return {
            windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 20,
            safeArea: { top: 20, bottom: 844, left: 0, right: 390 }
        };
    },
    createCanvas: function () { return { getContext: function () { return sharedCtx; } }; },
    getStorageSync: function (k) { return store[k] === undefined ? '' : JSON.parse(JSON.stringify(store[k])); },
    setStorageSync: function (k, v) {
        if (failKeys[k]) throw new Error('storage quota exceeded');
        store[k] = JSON.parse(JSON.stringify(v));
    },
    removeStorageSync: function (k) { delete store[k]; },
    onShow: noop, onHide: noop, onTouchStart: noop
};

var cfg = require('../config/index.js');
var stateModule = require('../core/state.js');
var wallet = require('../core/wallet.js');
var save = require('../core/save.js');
var platform = require('../platform.js');
var L = require('../ui/layout.js');
var session = require('../ui/session.js');
var sysmenu = require('../render/sysmenu.js');

var results = [];
function test(name, fn) { results.push({ name: name, fn: fn }); }
function assert(ok, msg) { if (!ok) throw new Error(msg); }
function fresh() {
    failKeys = {};
    save.clear();
    save.meta.ok = true;
    return stateModule.bootstrapFresh();
}
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* ---------------- 用例 ---------------- */

test('配置：版本号 1.2.2，本地存档键名固定', function () {
    assert(cfg.version === '1.2.2', '版本号应为 1.2.2，实际 ' + cfg.version);
    assert(save.KEY === 'aquarium_save', '主键名');
    assert(save.BAK_KEY === 'aquarium_save_bak', '备份键名');
    assert(save.meta && typeof save.meta === 'object', '应导出 meta');
    return 'version=' + cfg.version + ' · KEY=' + save.KEY + ' · BAK=' + save.BAK_KEY;
});

test('双写：save 同时写主键与备份键，内容一致', function () {
    var s = fresh();
    wallet.add(s, 'fish', 1234, 'test');
    s.foodLv = 4;
    var expectFish = s.coins.fish;
    save.save(s);
    assert(store[save.KEY] && store[save.BAK_KEY], '主键和备份键都应存在');
    assert(store[save.KEY].coins.fish === store[save.BAK_KEY].coins.fish, '两份鱼币一致');
    assert(store[save.BAK_KEY].foodLv === 4, '备份应含最新设置');
    return '主键 ' + JSON.stringify(store[save.KEY]).length + 'B / 备份 ' + JSON.stringify(store[save.BAK_KEY]).length + 'B';
});

test('meta：save 后记录时间与写入结果', function () {
    var s = fresh();
    save.save(s);
    assert(save.meta.at > 0, 'meta.at 应有时间戳');
    assert(save.meta.ok === true, '主键写入应成功');
    assert(save.meta.bak === true, '备份写入应成功');
    return 'at=' + save.meta.at + ' ok=' + save.meta.ok + ' bak=' + save.meta.bak;
});

test('读档：主存档正常时优先主键，不被旧备份覆盖', function () {
    var s = fresh();
    wallet.add(s, 'fish', 900, 'test');
    var expectFish = s.coins.fish;
    save.save(s);
    /* 伪造一份更旧的备份 */
    store[save.BAK_KEY].coins.fish = 5;
    store[save.BAK_KEY].foodLv = 1;
    var loaded = save.load();
    assert(loaded && loaded.source === 'current', '应读主键，实际 ' + (loaded && loaded.source));
    assert(loaded.state.coins.fish === expectFish, '应拿到主键里的 ' + expectFish + '，实际 ' + loaded.state.coins.fish);
    return 'source=current · 鱼币 900';
});

test('恢复：主存档损坏时从备份恢复', function () {
    var s = fresh();
    wallet.add(s, 'fish', 777, 'test');
    s.foodLv = 3;
    var expectFish = s.coins.fish;
    save.save(s);
    store[save.KEY] = '###corrupted###';
    var loaded = save.load();
    assert(loaded && loaded.source === 'backup', '应从备份恢复，实际 ' + (loaded && loaded.source));
    assert(loaded.state.coins.fish === expectFish, '鱼币应还原，实际 ' + loaded.state.coins.fish);
    assert(loaded.state.foodLv === 3, '设置应还原');
    /* 再损坏成半个对象也应识别 */
    store[save.KEY] = { v: 'oops', coins: null };
    var again = save.load();
    assert(again && again.source === 'backup', '半截对象也应回退备份');
    return '主键乱码 / 半截对象 → 备份恢复 777';
});

test('恢复：主存档被清掉（备份还在）时从备份恢复', function () {
    var s = fresh();
    wallet.add(s, 'fish', 456, 'test');
    var expectFish = s.coins.fish;
    save.save(s);
    delete store[save.KEY];
    var loaded = save.load();
    assert(loaded && loaded.source === 'backup', '应从备份恢复');
    assert(loaded.state.coins.fish === expectFish, '鱼币应还原，实际 ' + loaded.state.coins.fish);
    return '主键缺失 → 备份恢复 456';
});

test('写入失败：主键写不进去时不抛错，备份仍是最新且能读回', function () {
    var s = fresh();
    save.save(s);
    failKeys[save.KEY] = true;
    wallet.add(s, 'fish', 321, 'test');
    s.foodLv = 5;
    var expectFish = s.coins.fish;
    var threw = false;
    try {
        save.save(s);
    } catch (e) {
        threw = true;
    }
    assert(!threw, '主键写失败不应抛错');
    assert(save.meta.ok === false, 'meta.ok 应标记失败');
    assert(save.meta.bak === true, '备份应写成功');
    assert(store[save.BAK_KEY].foodLv === 5, '备份应是最新值');
    /* 主键还是上一次的旧值 → 读档仍读到主键（旧值），不是坏档 */
    var old = save.load();
    assert(old && old.source === 'current', '主键旧档仍可用');
    /* 主键坏了/丢了时才用备份 → 拿到最新进度 */
    delete store[save.KEY];
    var loaded = save.load();
    assert(loaded && loaded.source === 'backup', '应从备份恢复');
    assert(loaded.state.coins.fish === expectFish, '备份里应有最新鱼币，实际 ' + loaded.state.coins.fish);
    assert(loaded.state.foodLv === 5, '备份里应有最新设置');
    delete failKeys[save.KEY];
    return 'meta.ok=false · 备份保住最新进度（321 / Lv.5）';
});

test('清档：主键 / 备份键 / 旧键一起清掉，load 返回 null', function () {
    var s = fresh();
    save.save(s);
    store['aquarium_save_v2'] = { v: 2, fish: [] };
    store['aquarium_game_v1'] = { gold: 1, fish: [] };
    save.clear();
    assert(store[save.KEY] === undefined && store[save.BAK_KEY] === undefined, '主键与备份应被清掉');
    assert(store['aquarium_save_v2'] === undefined && store['aquarium_game_v1'] === undefined, '旧键也应清掉');
    assert(save.load() === null, '清档后应无档');
    return '主键 / 备份 / 旧键全部清空';
});

test('IndexedDB 兜底：小游戏环境不可用，loadFromBackup 直接 null', function () {
    assert(platform.idbAvailable() === false, 'wx 环境不应启用 IndexedDB');
    return save.loadFromBackup().then(function (res) {
        assert(res === null, '应 resolve null，实际 ' + JSON.stringify(res));
        return platform.idbSet(save.KEY, { a: 1 }).then(function (ok) {
            assert(ok === false, 'idbSet 在 wx 环境应返回 false');
            return 'idbAvailable=false · set=false · loadFromBackup=null';
        });
    });
});

test('老档兼容：v11 档照常迁移，回写后自动生成备份', function () {
    fresh();
    var s = stateModule.bootstrapFresh();
    wallet.add(s, 'fish', 888, 'test');
    var expectFish = s.coins.fish;
    var raw = save.serialize(s);
    raw.v = 11;
    store[save.KEY] = raw;
    var loaded = save.load();
    assert(loaded && loaded.source === 'migrated', 'v11 应走迁移，实际 ' + (loaded && loaded.source));
    assert(loaded.state.coins.fish === expectFish, '鱼币应保留，实际 ' + loaded.state.coins.fish);
    save.save(loaded.state);
    assert(store[save.KEY].v === cfg.saveVersion && store[save.BAK_KEY].v === cfg.saveVersion, '回写后主键与备份都应是新版本');
    delete store[save.KEY];
    var bak = save.load();
    assert(bak && bak.source === 'backup' && bak.state.coins.fish === expectFish, '备份应能还原');
    return 'v11 → v' + cfg.saveVersion + '，鱼币 888，备份可读';
});

test('系统面板：本地存档状态 / 已保存时间 / 写入失败提示', function () {
    var s = fresh();
    save.save(s);
    session.sysOpen = true;
    session.sysArmed = 0;

    var rec = [];
    sysmenu.draw(makeCtx(rec), s, session);
    var all = rec.join('|');
    assert(all.indexOf('本机自动存档') >= 0, '应有本机自动存档副标题，实际：' + all);
    assert(all.indexOf('本地存档') >= 0, '应有本地存档状态行');
    assert(/已保存 \d\d:\d\d/.test(all), '应显示已保存时间');
    assert(all.indexOf('可选') >= 0, '云存档应标注可选');

    /* 写入失败态 */
    var oldOk = save.meta.ok;
    save.meta.ok = false;
    var rec2 = [];
    sysmenu.draw(makeCtx(rec2), s, session);
    var all2 = rec2.join('|');
    assert(all2.indexOf('写入失败') >= 0, '应提示写入失败，实际：' + all2);
    save.meta.ok = oldOk;

    /* 没存过档的新机：默认文案 */
    var oldAt = save.meta.at;
    save.meta.at = 0;
    var rec3 = [];
    sysmenu.draw(makeCtx(rec3), s, session);
    assert(rec3.join('|').indexOf('每 6 秒保存') >= 0, '新机应显示默认副标题');
    save.meta.at = oldAt;

    session.sysOpen = false;
    return '正常 / 失败 / 新机 三种状态渲染正常';
});

test('布局：系统面板四行状态、云存档 / 存档码入口、提示与按钮互不重叠', function () {
    var c = L.sysCardRect();
    var cr = L.sysCloudRect();
    var cd = L.sysCodeRect();
    var b0 = L.sysBtnRect(0);
    var b1 = L.sysBtnRect(1);
    /* 第四行文字中心在 c.y+182，字高约 13 */
    assert(cr.y >= c.y + 182 + 9, '云存档行不能压到「本地存档」行：cr.y=' + (cr.y - c.y));
    assert(cr.y + cr.h <= cd.y - 4, '云存档行不能压到存档码行');
    /* 提示文字在 c.y+308，按钮从 c.y+338 开始 */
    assert(cd.y + cd.h <= c.y + 308 - 8, '存档码行不能压到提示文字');
    assert(c.y + 308 + 8 <= b0.y, '提示文字不能压到按钮');
    assert(b0.x + b0.w <= b1.x, '两个按钮不能重叠');
    assert(cr.x >= c.x && cr.x + cr.w <= c.x + c.w, '云存档行不能出卡片');
    assert(cd.x >= c.x && cd.x + cd.w <= c.x + c.w, '存档码行不能出卡片');
    assert(cd.y + cd.h <= c.y + c.h, '入口不能出卡片');
    assert(b1.y + b1.h <= c.y + c.h, '按钮不能出卡片');
    assert(c.y >= 0 && c.y + c.h <= L.H, '系统卡不能出屏');
    return '云存档行 y+' + (cr.y - c.y) + ' · 存档码行 y+' + (cd.y - c.y) + ' · 按钮 y+' + (b0.y - c.y);
});

/* ---------------- 汇总 ---------------- */

var pass = 0;
var fail = 0;
console.log('');
console.log('本地存档加固专项测试（1.2.1）');
console.log('----------------------------------------------------------------');

function report(r, i, ok, note) {
    if (ok) pass += 1; else fail += 1;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + String(i + 1).padStart(3, ' ') + ' ' + r.name);
    if (note) console.log('        ' + note);
}

(function runAll(idx) {
    if (idx >= results.length) {
        console.log('----------------------------------------------------------------');
        console.log('合计 ' + results.length + ' 项 · PASS ' + pass + ' · FAIL ' + fail);
        console.log('');
        if (fail) process.exitCode = 1;
        return;
    }
    var r = results[idx];
    var ret;
    try {
        ret = r.fn();
    } catch (e) {
        report(r, idx, false, e.message);
        runAll(idx + 1);
        return;
    }
    if (ret && typeof ret.then === 'function') {
        ret.then(function (note) {
            report(r, idx, true, note);
            runAll(idx + 1);
        }, function (e) {
            report(r, idx, false, e.message);
            runAll(idx + 1);
        });
        return;
    }
    report(r, idx, true, ret);
    runAll(idx + 1);
})(0);
