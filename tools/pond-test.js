/* ============================================================
 * tools/pond-test.js · 鱼塘 / 钓鱼 / 仓库专项测试
 *
 * 覆盖：
 *   配置：鱼塘三档且只开普通、鱼饵 10、珍珠 1 万、抛竿规则（20 饵 / 20 竿 / 30s）
 *   鱼饵：买（10/个、数量累加、钱不够拦截）、鱼饵不足 20 个不能进入玩法
 *   抛竿（0.32.0 百鬼夜行式）：池外不扣、池内扣 1、冷却、空竿、命中上钩率、脱钩
 *   产出：只给鱼苗（成长在鱼苗阶段）、按稀有度概率（R 28% / SR 12% / SSR 4%）
 *   结束：20 竿 / 时间到 / 鱼篓满自动收竿
 *   仓库：鱼进仓库、放缸（空位/满位）、直接卖（含贝壳加成）
 *   批量：全选 / 清空、多选卖鱼一次入账、鱼位不足只放一部分
 *   鱼饵：短按买 1、长按连买、没钱自动停手
 *   珍珠：打破珍珠贝 50%、珍珠卖 1 万
 *   存档：往返保留 pondLv/bag/caught、老档补默认
 *   渲染：鱼塘页 / 仓库页 / 抛竿浮层整帧不报错
 *
 * 运行：node tools/pond-test.js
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
var fishLib = require('../core/fish.js');
var pond = require('../core/pond.js');
var pondGame = require('../core/pondgame.js');
var shop = require('../core/shop.js');
var storage = require('../core/storage.js');
var save = require('../core/save.js');
var wallet = require('../core/wallet.js');
var C = require('../render/canvas.js');
var L = require('../ui/layout.js');
var touch = require('../ui/touch.js');
var sheetRender = require('../render/sheet.js');
var session = require('../ui/session.js');
var sim = require('../core/sim.js');

var vp = C.viewport;
function center(r) { return Math.round(r.x + r.w / 2); }
function cY(r) { return Math.round(r.y + r.h / 2); }
function setup() {
    session.sheetOpen = false;
    session.sheetEase = 0;
    session.sheetTab = 0;
    session.codexDetail = null;
    session.bagTab = 1;
    session.modal = null;
    session.toast = null;
    session.bagSels = [];
    session.bagMode = false;
    session.pondTapAt = 0;
    session.pondGame = null;
    session.sports = null;
    session.debug.open = false;
    session.debug.tapTimes.length = 0;
    var state = stateModule.bootstrapFresh();
    state.view.vp = vp;
    state.coins.fish = 1000000;
    sim.ensurePlacement(state, vp);
    return { state: state, session: session, viewport: vp, sim: sim, saveNow: function () {} };
}
/* 打开面板并切到指定页签（ease 直接置 1，跳过展开动画） */
function openTab(env, tab) {
    touch.tap(center(L.STORE_BTN), cY(L.STORE_BTN), env);
    env.session.sheetEase = 1;
    touch.tap(center(L.tabRect(tab, 1)), cY(L.tabRect(tab, 1)), env);
}

var results = [];
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function test(name, fn) {
    try {
        var note = fn();
        results.push({ ok: true, name: name, note: note || '' });
    } catch (e) {
        results.push({ ok: false, name: name, note: e.message });
    }
}
function fresh() {
    var s = stateModule.bootstrapFresh();
    s.coins.fish = 5000000;
    return s;
}

/* 抛竿钓鱼测试用的固定池塘矩形（和真机布局同尺寸，但坐标写死便于断言） */
var AREA = { x: 14, y: 78, w: 362, h: 656 };

/* 开一场干净的游戏：不自动刷鱼、不自动换鱼，由测试自己摆鱼 */
function quietGame(s) {
    pond.buyBait(s, 20);
    var r = pondGame.start(s, AREA);
    assert(r.ok, '应能开场，实际 ' + (r.reason || 'ok'));
    var g = r.game;
    g.spawnIn = 99999;
    g.fish.length = 0;
    return g;
}

function addFish(g, x, y, rarity, speciesId, name) {
    var f = {
        uid: g.nextUid++, speciesId: speciesId || 'gold_fish', name: name || '小金鱼',
        rarity: rarity || 'R', growth: 80, x: x, baseY: y, y: y,
        dir: -1, speed: 0, bob: 0, state: 'swim', stateT: 0
    };
    g.fish.push(f);
    return f;
}

/* 抛一竿并推进到落水结算之后（0.6s） */
function castAndSettle(s, g, x, y) {
    var r = pondGame.cast(s, g, x, y);
    assert(r.ok, '抛竿应成功，实际 ' + (r.reason || 'ok'));
    for (var i = 0; i < 12; i++) pondGame.step(s, g, 0.05);
    return r;
}

/* 把 Math.random 固定成一串序列，用来断言概率分支 */
function withRand(seq, fn) {
    var real = Math.random;
    var i = 0;
    Math.random = function () {
        var v = seq[Math.min(i, seq.length - 1)];
        i += 1;
        return v;
    };
    try {
        return fn();
    } finally {
        Math.random = real;
    }
}

/* ---------------- 配置 ---------------- */

test('鱼塘三档且只开放普通', function () {
    var P = cfg.pond;
    assert(P.levels.length === 3, '应有 3 档鱼塘');
    assert(P.openMax === 1, 'openMax 应为 1');
    assert(P.levels[0].rarity === 'R', '第 1 档应为 R');
    return P.levels.map(function (l) { return l.lv + ':' + l.name; }).join(' ');
});

test('鱼饵 10 金币、珍珠 1 万', function () {
    assert(cfg.pond.bait.price === 10, '鱼饵应为 10 金币');
    assert(pond.baitPrice() === 10, 'baitPrice 应返回 10');
    assert(cfg.pond.pearlPrice === 10000, '珍珠应为 1 万');
    return '饵 10 / 珠 10000';
});

test('新档鱼塘 1 级、仓库空', function () {
    var s = fresh();
    assert(s.pondLv === 1, 'pondLv 应为 1');
    assert(pond.baitOf(s) === 0 && pond.oysterOf(s) === 0 && pond.pearlOf(s) === 0, 'bag 应全 0');
    assert(pond.caughtCount(s) === 0, 'caught 应为空');
    return 'pondLv=1 bag=0 caught=0';
});

/* ---------------- 鱼饵 ---------------- */

test('买鱼饵：10/个、数量累加', function () {
    var s = fresh();
    var before = s.coins.fish;
    var r = pond.buyBait(s, 3);
    assert(r.ok, '买鱼饵应成功');
    assert(pond.baitOf(s) === 3, '应有 3 个鱼饵，实际 ' + pond.baitOf(s));
    assert(before - s.coins.fish === 30, '应扣 30 金币，实际 ' + (before - s.coins.fish));
    return '3 个 / 扣 30';
});

test('钱不够买鱼饵被拦截', function () {
    var s = fresh();
    s.coins.fish = 5;
    var r = pond.buyBait(s, 1);
    assert(!r.ok && r.reason === 'poor', '余额不足应返回 poor');
    assert(pond.baitOf(s) === 0, '失败不应加鱼饵');
    return 'poor';
});

test('商店里鱼饵固定价 10、购买 +1', function () {
    var s = fresh();
    var st = shop.statusOf(s, shop.itemById('bait'));
    assert(st.price === 10, '商店鱼饵价应为 10，实际 ' + st.price);
    assert(st.level === '×0', '徽标应显示 ×0，实际 ' + st.level);
    shop.buy(s, 'bait');
    assert(pond.baitOf(s) === 1, '买一次应 +1');
    var st2 = shop.statusOf(s, shop.itemById('bait'));
    assert(st2.price === 10, '再买价格仍应 10（不涨价）');
    return '价 10 · 买后 ×1';
});

/* ---------------- 抛竿钓鱼（0.32.0 · 百鬼夜行式） ---------------- */

test('钓鱼配置：20 饵下场、20 竿 / 30 秒、上钩率参考百鬼夜行', function () {
    var g = cfg.pond.game;
    assert(g.minBait === 20, 'minBait 应为 20，实际 ' + g.minBait);
    assert(g.castsPerRun === 20 && g.duration === 30, '一场应为 20 竿 / 30 秒');
    assert(g.captureRate.R === 0.28 && g.captureRate.SR === 0.12 && g.captureRate.SSR === 0.04,
        '上钩率应为 R 28% / SR 12% / SSR 4%');
    assert(g.fryGrowth.max < cfg.economy.stage.juvenileAt, '鱼苗成长上限应低于幼鱼阈值');
    assert(!('oysterRate' in g), '鱼塘钓鱼不应再有珍珠贝产出（只能靠运动会）');
    assert(pond.statusOf(fresh()).minBait === 20, 'statusOf 应带 minBait');
    return '20 饵 · 20 竿/30s · ' + JSON.stringify(g.captureRate);
});

test('鱼饵不足 20 个不能进入玩法，满 20 个才开放', function () {
    var s = fresh();
    pond.buyBait(s, 19);
    var st = pond.statusOf(s);
    assert(st.canCast === false && st.minBait === 20, '19 个时鱼塘按钮应为不可用');
    var r = pondGame.canEnter(s);
    assert(!r.ok && r.reason === 'low_bait', '19 个应被拦，实际 ' + JSON.stringify(r));
    var g0 = pondGame.start(s, AREA);
    assert(!g0.ok && g0.reason === 'low_bait', 'start 也应被拦');

    pond.buyBait(s, 1);
    assert(pond.statusOf(s).canCast === true, '20 个时鱼塘按钮应可用');
    var r2 = pondGame.canEnter(s);
    assert(r2.ok, '20 个应能进入');
    var g1 = pondGame.start(s, AREA);
    assert(g1.ok && g1.game.castsLeft === 20 && g1.game.phase === 'play', '进场应有 20 竿');
    assert(pond.baitOf(s) === 20, '进场本身不扣鱼饵');
    return '19 拦 / 20 进（不扣饵）';
});

test('抛竿：池塘内扣 1 饵、池外不扣、冷却期不能连抛', function () {
    var s = fresh();
    var g = quietGame(s);
    var r0 = pondGame.cast(s, g, 5, 5);
    assert(!r0.ok && r0.reason === 'outside', '池外应返回 outside，实际 ' + (r0.reason || 'ok'));
    assert(pond.baitOf(s) === 20 && g.casts === 0, '池外不扣饵不计次');

    var r1 = pondGame.cast(s, g, 100, 200);
    assert(r1.ok, '池内应能抛竿');
    assert(pond.baitOf(s) === 19, '应扣 1 个鱼饵，实际 ' + pond.baitOf(s));
    assert(g.casts === 1 && g.castsLeft === 19 && g.shots.length === 1, '应记 1 竿、剩 19 竿');

    var r2 = pondGame.cast(s, g, 150, 220);
    assert(!r2.ok && r2.reason === 'cooldown', '冷却期内应返回 cooldown');
    assert(pond.baitOf(s) === 19, '冷却拦截不扣饵');
    return '池外 0 扣 · 池内扣 1 · 冷却拦截';
});

test('空竿：落点没碰到鱼，鱼饵照扣、不产出', function () {
    var s = fresh();
    var g = quietGame(s);
    castAndSettle(s, g, 100, 200);
    var res = g.shots[0].result;
    assert(res && res.kind === 'miss', '应判空竿，实际 ' + JSON.stringify(res));
    assert(g.misses === 1 && g.hits === 0, '空竿计数应 +1');
    assert(pond.caughtCount(s) === 0, '空竿不应有产出');
    assert(pond.baitOf(s) === 19, '空竿也扣 1 个鱼饵');
    return '空竿 · 饵 20 → 19 · 无产出';
});

test('命中鱼 → 上钩成功只给鱼苗（成长在鱼苗阶段 / 进仓库 / 图鉴收录）', function () {
    var s = fresh();
    var g = quietGame(s);
    addFish(g, 150, 300, 'R');
    withRand([0.05, 0.5, 0.5], function () { castAndSettle(s, g, 150, 300); });
    var res = g.shots[0].result;
    assert(res && res.kind === 'fish', '应上钩，实际 ' + JSON.stringify(res));
    assert(g.hits === 1 && g.misses === 0 && g.escapes === 0, '命中 / 上钩计数不对');
    assert(pond.caughtCount(s) === 1, '鱼苗应进仓库');
    var f = s.caught[0];
    var fg = cfg.pond.game.fryGrowth;
    assert(f.growth >= fg.min - 0.01 && f.growth <= fg.max + 0.01, '成长应在鱼苗区间，实际 ' + f.growth);
    assert(fishLib.stageOf(f.growth) === 'fry', '必须是鱼苗阶段，实际 ' + fishLib.stageOf(f.growth));
    assert(f.speciesId === 'gold_fish', '应是命中的那条鱼');
    assert(s.discovered.gold_fish && s.discovered.gold_fish.n >= 1, '图鉴应记录收录');
    assert(g.caught.length === 1 && g.caught[0].kind === 'fish', '战利品应记录鱼苗');
    assert(pond.oysterOf(s) === 0, '鱼塘钓鱼不应产出珍珠贝');
    return '鱼苗 ' + f.growth.toFixed(1) + '%';
});

test('命中但没上钩 → 脱钩、鱼受惊游走，不产出', function () {
    var s = fresh();
    var g = quietGame(s);
    var f = addFish(g, 150, 300, 'R');
    withRand([0.9], function () { castAndSettle(s, g, 150, 300); });
    var res = g.shots[0].result;
    assert(res && res.kind === 'escape', '应脱钩，实际 ' + JSON.stringify(res));
    assert(g.hits === 1 && g.escapes === 1, '命中 +1、脱钩 +1');
    assert(f.state === 'flee', '脱钩的鱼应受惊游走');
    assert(pond.caughtCount(s) === 0, '脱钩不应有产出');
    assert(pond.baitOf(s) === 19, '脱钩也扣 1 个鱼饵');
    return '脱钩 · 鱼受惊 · 无产出';
});

test('上钩率按稀有度区分：SR 12% / SSR 4%', function () {
    function trial(rarity, roll) {
        var s = fresh();
        var g = quietGame(s);
        addFish(g, 150, 300, rarity);
        var kind = null;
        withRand([roll, 0.5, 0.5], function () {
            castAndSettle(s, g, 150, 300);
            kind = g.shots[0].result.kind;
        });
        return kind;
    }
    assert(trial('SR', 0.15) === 'escape', 'SR 掷 0.15 应脱钩');
    assert(trial('SR', 0.05) === 'fish', 'SR 掷 0.05 应上钩');
    assert(trial('SSR', 0.05) === 'escape', 'SSR 掷 0.05 应脱钩');
    assert(trial('SSR', 0.02) === 'fish', 'SSR 掷 0.02 应上钩');
    return 'SR 12% / SSR 4% 边界正确';
});

test('上钩概率约等于配置的 R 档 28%（500 次采样）', function () {
    var s = fresh();
    var g = quietGame(s);
    s.bag.bait = 5000;
    g.castsLeft = 5000;
    g.duration = 99999;
    var N = 500;
    var okN = 0, escN = 0, missN = 0;
    var allFry = true;
    for (var i = 0; i < N; i++) {
        g.t = 0;
        g.castCd = 0;
        g.fish.length = 0;
        g.shots.length = 0;
        g.caught.length = 0;
        s.caught.length = 0;
        addFish(g, 150, 300, 'R');
        var c = pondGame.cast(s, g, 150, 300);
        assert(c.ok, '第 ' + i + ' 竿应能抛：' + (c.reason || ''));
        for (var k = 0; k < 8; k++) pondGame.step(s, g, 0.05);
        var res = g.shots[g.shots.length - 1].result;
        assert(res, '竿子应落水结算');
        if (res.kind === 'fish') {
            okN += 1;
            allFry = allFry && fishLib.stageOf(res.growth) === 'fry';
        } else if (res.kind === 'escape') escN += 1;
        else missN += 1;
    }
    var rate = okN / N;
    assert(missN === 0, '正对鱼抛竿不应有 ' + missN + ' 次空竿');
    assert(rate > 0.21 && rate < 0.35, '上钩率应≈28%，实际 ' + (rate * 100).toFixed(1) + '%');
    assert(escN > 260, '没上钩的应脱钩游走，实际 ' + escN);
    assert(okN > 100 && allFry, '钓到的应全部是鱼苗');
    assert(pond.oysterOf(s) === 0, '500 竿也不应产出珍珠贝');
    return '上钩 ' + okN + '/' + N + ' (' + (rate * 100).toFixed(1) + '%) · 鱼苗 ' + okN +
        ' · 脱钩 ' + escN;
});

test('抛完 20 竿或时间到自动收竿，收竿后不能再抛', function () {
    var s = fresh();
    var g = quietGame(s);
    g.castsLeft = 0;
    pondGame.step(s, g, 0.016);
    assert(g.phase === 'done' && g.ended === 'casts', '没竿了应自动收竿');
    var r = pondGame.cast(s, g, 100, 100);
    assert(!r.ok && r.reason === 'over', '收竿后不能再抛');

    var s2 = fresh();
    var g2 = quietGame(s2);
    g2.t = g2.duration - 0.01;
    pondGame.step(s2, g2, 0.05);
    assert(g2.phase === 'done' && g2.ended === 'time', '时间到应自动收竿');
    return '次数 / 时间 都自动收竿';
});

/* ---------------- 鱼篓上限 ---------------- */

test('鱼篓满时不能进场，卖一条后又能进', function () {
    var s = fresh();
    pond.buyBait(s, 40);
    while (pond.caughtCount(s) < pond.bagCapOf(s)) {
        s.caught.push(fishLib.create(cfg.species[0].id, { growth: 30 }));
    }
    assert(pond.bagCapOf(s) === 20, '默认上限应是 20，实际 ' + pond.bagCapOf(s));
    assert(pond.statusOf(s).bagFull === true, 'statusOf 应标出 bagFull');
    var r = pondGame.start(s, AREA);
    assert(!r.ok && r.reason === 'bag_full', '满了应返回 bag_full，实际 ' + (r.reason || 'ok'));

    var one = s.caught[0].id;
    pond.sellCaught(s, one);
    assert(pond.caughtCount(s) === 19, '卖一条后应剩 19');
    var r2 = pondGame.start(s, AREA);
    assert(r2.ok, '腾出位置后应能进场');
    return '满 20 拦截 · 卖 1 条恢复';
});

test('钓鱼途中鱼篓满了：这一竿判 bag_full 并立刻收竿', function () {
    var s = fresh();
    var g = quietGame(s);
    while (pond.caughtCount(s) < 19) {
        s.caught.push(fishLib.create(cfg.species[0].id, { growth: 20 }));
    }
    addFish(g, 150, 300, 'R');
    withRand([0.05, 0.5, 0.5], function () { castAndSettle(s, g, 150, 300); });
    assert(pond.caughtCount(s) === 20 && g.phase === 'play', '第 20 条应能钓到，游戏继续');

    g.castCd = 0;
    g.fish.length = 0;
    addFish(g, 150, 300, 'R');
    withRand([0.05, 0.5, 0.5], function () { castAndSettle(s, g, 150, 300); });
    var res = g.shots[g.shots.length - 1].result;
    assert(res && res.kind === 'bag_full', '满篓时应判 bag_full，实际 ' + JSON.stringify(res));
    assert(g.phase === 'done' && g.ended === 'bag', '满篓应立即收竿');
    assert(pond.caughtCount(s) === 20, '不应超过鱼篓上限');
    return '第 21 条 bag_full → 收竿';
});

test('老存档里鱼比上限多时，上限自动放宽到实际条数', function () {
    var s = fresh();
    for (var i = 0; i < 30; i++) {
        s.caught.push(fishLib.create(cfg.species[0].id, { growth: 30 }));
    }
    assert(pond.bagCapOf(s) === 30, '上限应放宽到 30，实际 ' + pond.bagCapOf(s));
    return '30 条 → 上限 30';
});

/* ---------------- 仓库：放缸 / 卖 ---------------- */

test('仓库鱼放进鱼缸（有空位）', function () {
    var s = fresh();
    var got = fishLib.create(cfg.species[0].id, { growth: 20 });
    s.caught.push(got);

    var fishCountBefore = s.fish.length;
    var mv = pond.moveToTank(s, got.id);
    assert(mv.ok, '有空位时应能放进鱼缸');
    assert(s.fish.length === fishCountBefore + 1, '鱼缸应多一条');
    assert(pond.caughtCount(s) === 0, '仓库应少一条');
    return '放入缸 ' + mv.tank + ' 号';
});

test('鱼缸满时放缸被拦截', function () {
    var s = fresh();
    var got = fishLib.create(cfg.species[0].id, { growth: 20 });
    s.caught.push(got);

    /* 把鱼缸塞满 */
    while (storage.roomOf(s) > 0) {
        s.fish.push(fishLib.create(cfg.species[0].id, { growth: 50, tank: 0 }));
    }
    var mv = pond.moveToTank(s, got.id);
    assert(!mv.ok && mv.reason === 'full', '满缸应返回 full');
    assert(pond.caughtCount(s) === 1, '失败的鱼应留在仓库');
    return 'full';
});

test('仓库鱼直接卖，含招财贝壳加成', function () {
    var s = fresh();
    var f = fishLib.create(cfg.species[0].id, { growth: 100 });
    s.caught.push(f);

    s.shellLv = 0;
    var p0 = pond.caughtList(s)[0].price;
    s.shellLv = 3;
    var p3 = pond.caughtList(s)[0].price;
    assert(p3 > p0, '3 级贝壳时仓库卖价应更高：' + p0 + ' → ' + p3);

    var before = s.coins.fish;
    var r = pond.sellCaught(s, f.id);
    assert(r.ok, '卖仓库鱼应成功');
    assert(r.price === p3, '成交价应等于展示价 ' + p3 + '，实际 ' + r.price);
    assert(s.coins.fish === before + p3, '入账应等于成交价');
    assert(pond.caughtCount(s) === 0, '卖完仓库应为空');
    return '+' + p3;
});

/* ---------------- 珍珠 ---------------- */

test('打破珍珠贝约 50% 出珍珠', function () {
    var s = fresh();
    s.bag.oyster = 600;
    var pearls = 0;
    for (var i = 0; i < 600; i++) {
        var r = pond.breakOyster(s);
        assert(r.ok, '有贝壳时应能打破');
        if (r.pearl) pearls += 1;
    }
    var rate = pearls / 600;
    assert(rate > 0.42 && rate < 0.58, '出珠率应≈50%，实际 ' + (rate * 100).toFixed(1) + '%');
    assert(pond.oysterOf(s) === 0, '600 个应全部消耗完');
    return pearls + '/600（' + (rate * 100).toFixed(1) + '%）';
});

test('珍珠卖 1 万', function () {
    var s = fresh();
    s.bag.pearl = 1;
    var before = s.coins.fish;
    var r = pond.sellPearl(s);
    assert(r.ok, '有珍珠应能卖');
    assert(r.price === 10000, '单价应 1 万，实际 ' + r.price);
    assert(s.coins.fish - before === 10000, '应入账 1 万');
    assert(pond.pearlOf(s) === 0, '卖完珍珠应为 0');
    return '+10000';
});

test('没有珍珠时卖珍珠被拦截', function () {
    var s = fresh();
    var r = pond.sellPearl(s);
    assert(!r.ok && r.reason === 'none', '没珍珠应返回 none');
    return 'none';
});

/* ---------------- 存档 ---------------- */

test('存档往返保留 pondLv/bag/caught', function () {
    var s = fresh();
    s.pondLv = 1;
    s.bag.bait = 7;
    s.bag.oyster = 2;
    s.bag.pearl = 3;
    s.caught.push(fishLib.create(cfg.species[1].id, { growth: 64 }));

    save.save(s);
    var loaded = save.load();
    assert(loaded, '应能读档');
    var L = loaded.state;
    assert(L.pondLv === 1, 'pondLv 应保留');
    assert(pond.baitOf(L) === 7, 'bait 应保留 7，实际 ' + pond.baitOf(L));
    assert(pond.oysterOf(L) === 2, 'oyster 应保留 2');
    assert(pond.pearlOf(L) === 3, 'pearl 应保留 3');
    assert(pond.caughtCount(L) === 1, 'caught 应保留 1 条');
    assert(L.caught[0].growth > 60, '仓库鱼的成长值应保留');
    return '往返 OK';
});

test('老档无池塘字段补默认', function () {
    var raw = { v: 4, foodLv: 2, coins: { fish: 100, s: 0 }, fish: [] };
    store['aquarium_save'] = JSON.parse(JSON.stringify(raw));
    var loaded = save.load();
    assert(loaded, '老档应能读');
    var L = loaded.state;
    assert(L.pondLv === 1, '老档 pondLv 应补 1');
    assert(pond.baitOf(L) === 0 && pond.oysterOf(L) === 0 && pond.pearlOf(L) === 0, '老档 bag 应补 0');
    assert(pond.caughtCount(L) === 0, '老档 caught 应为空');
    return '补默认 OK';
});

/* ---------------- 渲染 ---------------- */

test('鱼塘页整帧渲染不报错', function () {
    var session = require('../ui/session.js');
    var C = require('../render/canvas.js');
    var s = fresh();
    s.view.vp = C.viewport;
    s.bag.bait = 5;
    s.caught.push(fishLib.create(cfg.species[0].id, { growth: 42 }));
    session.sheetOpen = true;
    session.sheetEase = 1;
    session.sheetTab = 3;
    session.codexDetail = null;
    session.modal = null;
    session.bagSels = [];
    require('../render/index.js').draw(sharedCtx, s, session);
    return '整帧渲染通过';
});

test('抛竿钓鱼浮层整帧渲染不报错（进行中 / 结算卡）', function () {
    var s = fresh();
    s.view.vp = C.viewport;
    s.bag.bait = 20;
    s.caught.push(fishLib.create(cfg.species[0].id, { growth: 18 }));
    var g = pondGame.start(s, L.pondGamePondRect()).game;
    g.fish.length = 0;
    addFish(g, 120, 300, 'R', 'gold_fish', '小金鱼');
    addFish(g, 240, 420, 'SR', 'peach_koi', '桃花鲤');
    g.caught.push({ kind: 'fish', speciesId: 'gold_fish', name: '小金鱼', rarity: 'R', growth: 18 });
    g.caught.push({ kind: 'fish', speciesId: 'peach_koi', name: '桃花鲤', rarity: 'R', growth: 26 });
    pondGame.cast(s, g, 120, 300);
    for (var i = 0; i < 3; i++) pondGame.step(s, g, 0.05);

    session.sheetOpen = true;
    session.sheetEase = 1;
    session.sheetTab = 3;
    session.codexDetail = null;
    session.modal = null;
    session.bagSels = [];
    session.sports = null;
    session.pondGame = g;
    var renderer = require('../render/index.js');
    renderer.draw(sharedCtx, s, session);
    pondGame.finish(g, 'casts');
    renderer.draw(sharedCtx, s, session);
    session.pondGame = null;
    return '进行中 / 结算卡 各一帧通过';
});

test('仓库页整帧渲染不报错（两个子页各画一帧）', function () {
    var session = require('../ui/session.js');
    var C = require('../render/canvas.js');
    var s = fresh();
    s.view.vp = C.viewport;
    s.bag.oyster = 2;
    s.bag.pearl = 1;
    s.bag.bait = 4;
    var f = fishLib.create(cfg.species[2].id, { growth: 88 });
    s.caught.push(f);
    s.caught.push(fishLib.create(cfg.species[0].id, { growth: 20 }));
    session.sheetOpen = true;
    session.sheetEase = 1;
    session.sheetTab = 4;
    session.codexDetail = null;
    session.modal = null;
    session.bagSels = [f.id];

    var renderer = require('../render/index.js');
    var notes = [];
    var names = ['道具', '鱼'];
    for (var i = 0; i < 2; i++) {
        session.bagTab = i;
        renderer.draw(sharedCtx, s, session);
        notes.push(names[i]);
    }
    session.bagTab = 1;
    return notes.join(' / ') + ' 各一帧通过';
});

/* ---------------- 触摸 ---------------- */

test('触摸：鱼塘页点「抛竿钓鱼」进场，点水面才扣饵，关闭可退出', function () {
    var env = setup();
    env.state.bag.bait = 20;
    openTab(env, 3);
    assert(env.session.sheetTab === 3, '应切到鱼塘页，实际 ' + env.session.sheetTab);

    var b = L.pondCastRect(1);
    touch.tap(center(b), cY(b), env);
    assert(env.session.pondGame && env.session.pondGame.open, '应打开抛竿钓鱼浮层');
    assert(env.session.pondGame.castsLeft === 20, '进场应有 20 竿');
    assert(env.state.bag.bait === 20, '点入口不扣鱼饵');

    var pondR = L.pondGamePondRect();
    touch.tap(center(pondR), cY(pondR), env);
    assert(env.state.bag.bait === 19, '点水面抛竿应扣 1 个鱼饵，实际 ' + env.state.bag.bait);
    assert(env.session.pondGame.casts === 1 && env.session.pondGame.shots.length === 1, '应记 1 竿');
    assert(env.session.pondGame.castsLeft === 19, '应剩 19 竿');

    for (var i = 0; i < 8; i++) touch.step(env, 0.05);
    assert(env.session.pondGame.shots[0].done === true, '竿子应落水结算');

    var cr = L.pondGameCloseRect();
    touch.tap(center(cr), cY(cr), env);
    assert(env.session.pondGame === null, '点关闭键应收竿退出');
    return '进场 20 竿 · 抛 1 竿 → 19 饵 · 关闭退出';
});

test('触摸：鱼饵不到 20 个点抛竿只提示、不进场', function () {
    var env = setup();
    env.state.bag.bait = 19;
    openTab(env, 3);
    var b = L.pondCastRect(1);
    touch.tap(center(b), cY(b), env);
    assert(env.session.pondGame === null, '不应打开浮层');
    assert(env.state.bag.bait === 19, '不应扣鱼饵');
    assert(env.session.toast && env.session.toast.text.indexOf('20') >= 0,
        '应提示需要 20 个鱼饵，实际 ' + (env.session.toast ? env.session.toast.text : '无'));
    return '提示 ' + (env.session.toast ? env.session.toast.text : '');
});

test('触摸：结算卡「回鱼塘」关闭浮层，「再钓一次」重开一场', function () {
    var env = setup();
    env.state.bag.bait = 40;
    openTab(env, 3);
    var b = L.pondCastRect(1);
    touch.tap(center(b), cY(b), env);
    var g = env.session.pondGame;
    assert(g, '应打开');
    pondGame.finish(g, 'casts');
    var back = L.pondGameEndBtnRect(1);
    touch.tap(center(back), cY(back), env);
    assert(env.session.pondGame === null, '回鱼塘应关掉浮层');

    touch.tap(center(b), cY(b), env);
    var g2 = env.session.pondGame;
    assert(g2 && g2.phase === 'play', '应再次进场');
    pondGame.finish(g2, 'time');
    var again = L.pondGameEndBtnRect(0);
    touch.tap(center(again), cY(again), env);
    var g3 = env.session.pondGame;
    assert(g3 && g3.open && g3.phase === 'play' && g3.castsLeft === 20, '再钓一次应重开一场');
    assert(env.state.bag.bait === 40, '重开不额外扣饵');
    env.session.pondGame = null;
    return '回鱼塘 / 再钓一次 OK';
});

test('触摸：仓库点格子选中，详情卡出现操作按钮', function () {
    var env = setup();
    var f = fishLib.create(cfg.species[0].id, { growth: 50 });
    env.state.caught.push(f);
    openTab(env, 4);
    assert(env.session.sheetTab === 4, '应切到仓库页');

    var r = L.bagCellRect(0, 1);
    touch.tap(center(r), cY(r), env);
    assert(env.session.bagSels[0] === f.id, '应选中这条鱼，实际 ' + env.session.bagSels.join(','));

    /* 选中后详情卡应该给出「放缸 / 卖出」两枚按钮 */
    var acts = sheetRender.bagActionsOf(env.state, env.session);
    assert(acts.length === 2, '应有 2 枚按钮，实际 ' + acts.length);
    assert(acts[0].key === 'tank' && acts[1].key === 'sell', '按钮顺序应是放缸 / 卖出');
    return '选中 ' + f.id + ' · 按钮 ' + acts.length;
});

test('触摸：再点同一格取消选中', function () {
    var env = setup();
    env.state.caught.push(fishLib.create(cfg.species[0].id, { growth: 50 }));
    openTab(env, 4);

    var r = L.bagCellRect(0, 1);
    touch.tap(center(r), cY(r), env);
    assert(env.session.bagSels.length === 1, '第一下应选中');
    touch.tap(center(r), cY(r), env);
    assert(env.session.bagSels.length === 0, '第二下应取消，实际 ' + env.session.bagSels.length);
    return '选中 → 取消';
});

test('触摸：点详情卡「放进鱼缸」，鱼从仓库进缸', function () {
    var env = setup();
    var f = fishLib.create(cfg.species[0].id, { growth: 50 });
    env.state.caught.push(f);
    openTab(env, 4);

    var r = L.bagCellRect(0, 1);
    touch.tap(center(r), cY(r), env);

    var b = L.bagDetailBtnRect(0, 2, 1);
    touch.tap(center(b), cY(b), env);

    assert(env.state.caught.length === 0, '仓库应变空');
    assert(env.state.fish.length === 2, '鱼缸应变 2 条（开局 1 + 放入 1），实际 ' + env.state.fish.length);
    assert(env.session.bagSels.length === 0, '放入后应清空选中');
    return '进缸 OK';
});

test('触摸：点详情卡「卖出」，仓库少一条、钱到账', function () {
    var env = setup();
    var f = fishLib.create(cfg.species[0].id, { growth: 100 });
    env.state.caught.push(f);
    openTab(env, 4);

    var price = pond.caughtList(env.state)[0].price;
    var before = env.state.coins.fish;

    var r = L.bagCellRect(0, 1);
    touch.tap(center(r), cY(r), env);
    var b = L.bagDetailBtnRect(1, 2, 1);
    touch.tap(center(b), cY(b), env);

    assert(env.state.caught.length === 0, '仓库应清空');
    assert(env.state.coins.fish === before + price, '应入账 ' + price);
    return '+' + price;
});

test('触摸：道具子页选中珍珠贝，点「打破」消耗一个', function () {
    var env = setup();
    env.state.bag.oyster = 1;
    openTab(env, 4);

    /* 仓库只有 道具 / 鱼 两页，珍珠贝在「道具」页（索引 0） */
    var tr = L.bagTabRect(0, 1);
    touch.tap(center(tr), cY(tr), env);
    assert(env.session.bagTab === 0, '应切到道具子页，实际 ' + env.session.bagTab);

    var c = L.bagCellRect(0, 1);
    touch.tap(center(c), cY(c), env);
    assert(env.session.bagSels[0] === 'item:oyster', '应选中珍珠贝，实际 ' + env.session.bagSels.join(','));

    var b = L.bagDetailBtnRect(0, 1, 1);
    touch.tap(center(b), cY(b), env);
    assert(env.state.bag.oyster === 0, '打破后珍珠贝应归 0，实际 ' + env.state.bag.oyster);
    return 'oyster 1 → 0';
});

test('触摸：仓库默认落在「鱼」子页，两个子页可来回切', function () {
    var env = setup();
    openTab(env, 4);
    assert(env.session.bagTab === 1, '默认应停在鱼子页，实际 ' + env.session.bagTab);

    var notes = [];
    var names = ['道具', '鱼'];
    for (var i = 0; i < 2; i++) {
        var tr = L.bagTabRect(i, 1);
        touch.tap(center(tr), cY(tr), env);
        assert(env.session.bagTab === i, '应切到 ' + names[i] + ' 子页，实际 ' + env.session.bagTab);
        notes.push(names[i] + '=' + env.session.bagTab);
    }
    return notes.join(' · ');
});

/* ---------------- 仓库批量选择 ---------------- */

test('触摸：全选选中全部格子，再点清空', function () {
    var env = setup();
    env.state.caught.push(fishLib.create(cfg.species[0].id, { growth: 40 }));
    env.state.caught.push(fishLib.create(cfg.species[1].id, { growth: 60 }));
    openTab(env, 4);

    var sr = L.bagChipRect(1, 1);
    touch.tap(center(sr), cY(sr), env);
    assert(env.session.bagSels.length === 2, '全选应选中 2 条，实际 ' + env.session.bagSels.length);
    assert(env.session.bagMode === true, '全选应顺带打开批量模式');

    touch.tap(center(sr), cY(sr), env);
    assert(env.session.bagSels.length === 0, '再点一次应清空');
    return '全选 2 → 清空 0';
});

test('触摸：全选 12 条后批量卖出，一次入账', function () {
    var env = setup();
    for (var i = 0; i < 12; i++) {
        env.state.caught.push(fishLib.create(cfg.species[0].id, { growth: 30 + i }));
    }
    openTab(env, 4);

    var total = 0;
    var list = pond.caughtList(env.state);
    for (var k = 0; k < list.length; k++) total += list[k].price;
    var before = env.state.coins.fish;

    var sr = L.bagChipRect(1, 1);
    touch.tap(center(sr), cY(sr), env);
    assert(env.session.bagSels.length === 12, '全选应覆盖 12 条，实际 ' + env.session.bagSels.length);

    var b = L.bagDetailBtnRect(1, 2, 1);   /* 批量模式：右键 = 批量卖出 */
    touch.tap(center(b), cY(b), env);
    assert(env.state.caught.length === 0, '应把 12 条全部卖掉，实际剩 ' + env.state.caught.length);
    assert(env.state.coins.fish === before + total, '应一次入账 ' + total);
    return '12 条全选 → 全卖 +' + total;
});

test('触摸：开批量后连点两格 = 加选，不互相替换', function () {
    var env = setup();
    env.state.caught.push(fishLib.create(cfg.species[0].id, { growth: 100 }));
    env.state.caught.push(fishLib.create(cfg.species[1].id, { growth: 100 }));
    openTab(env, 4);

    var chip = L.bagChipRect(0, 1);
    touch.tap(center(chip), cY(chip), env);
    assert(env.session.bagMode === true, '应进入批量模式');

    var r0 = L.bagCellRect(0, 1);
    var r1 = L.bagCellRect(1, 1);
    touch.tap(center(r0), cY(r0), env);
    touch.tap(center(r1), cY(r1), env);
    assert(env.session.bagSels.length === 2, '应选中 2 条，实际 ' + env.session.bagSels.length);

    var total = pond.caughtList(env.state)[0].price + pond.caughtList(env.state)[1].price;
    var before = env.state.coins.fish;
    var b = L.bagDetailBtnRect(1, 2, 1);
    touch.tap(center(b), cY(b), env);

    assert(env.state.caught.length === 0, '仓库应清空');
    assert(env.state.coins.fish === before + total, '应入账 ' + total);
    return '2 条 +' + total;
});

test('触摸：批量放缸，鱼位不够的留在仓库', function () {
    var env = setup();
    /* 只留 1 个鱼位 */
    while (storage.roomOf(env.state) > 1) {
        env.state.fish.push(fishLib.create(cfg.species[0].id, { growth: 50, tank: 0 }));
    }
    env.state.caught.push(fishLib.create(cfg.species[0].id, { growth: 40 }));
    env.state.caught.push(fishLib.create(cfg.species[1].id, { growth: 60 }));
    openTab(env, 4);

    var sr = L.bagChipRect(1, 1);
    touch.tap(center(sr), cY(sr), env);
    var b = L.bagDetailBtnRect(0, 2, 1);
    touch.tap(center(b), cY(b), env);

    assert(env.state.caught.length === 1, '应只放进去 1 条，剩 1 条，实际剩 ' + env.state.caught.length);
    assert(storage.roomOf(env.state) === 0, '鱼缸应刚好填满');
    assert(env.session.toast && env.session.toast.text.indexOf('剩') >= 0,
        '应提示还有剩余，实际 ' + (env.session.toast ? env.session.toast.text : '无'));
    return '放入 1 · 剩 1';
});

test('触摸：退出批量模式会清空多选', function () {
    var env = setup();
    env.state.caught.push(fishLib.create(cfg.species[0].id, { growth: 40 }));
    openTab(env, 4);

    var chip = L.bagChipRect(0, 1);
    touch.tap(center(chip), cY(chip), env);
    var r0 = L.bagCellRect(0, 1);
    touch.tap(center(r0), cY(r0), env);
    assert(env.session.bagSels.length === 1, '应先选中 1 条');

    touch.tap(center(chip), cY(chip), env);
    assert(env.session.bagMode === false, '应退出批量');
    assert(env.session.bagSels.length === 0, '退出时选择应清空');
    return '批量关 → 选择清空';
});

/* ---------------- 鱼饵长按连买 ---------------- */

test('触摸：短按鱼饵购买键只买 1 个', function () {
    var env = setup();
    env.state.coins.fish = 500;
    openTab(env, 0);
    var list = shop.list(env.state);
    var idx = 0;
    for (var i = 0; i < list.length; i++) if (list[i].item.id === 'bait') idx = i;
    var br = L.buyRect(idx, 1);
    var x = center(br);
    var y = cY(br);

    touch.press(x, y, env);
    assert(touch.release(env) === false, '短按不该标记成长按');
    touch.tap(x, y, env);
    assert(pond.baitOf(env.state) === 1, '短按应只买 1 个，实际 ' + pond.baitOf(env.state));
    return '1 个 / 扣 10';
});

test('触摸：长按鱼饵购买键连续买，抬手不再多买', function () {
    var env = setup();
    env.state.coins.fish = 500;
    openTab(env, 0);
    var list = shop.list(env.state);
    var idx = 0;
    for (var i = 0; i < list.length; i++) if (list[i].item.id === 'bait') idx = i;
    var br = L.buyRect(idx, 1);
    var x = center(br);
    var y = cY(br);

    var realNow = Date.now;
    var t = 5000000;
    Date.now = function () { return t; };
    try {
        touch.press(x, y, env);
        t += 340;
        touch.step(env, 0.016);
        assert(pond.baitOf(env.state) === 1, '按住 320ms 应买第 1 个，实际 ' + pond.baitOf(env.state));
        t += 120;
        touch.step(env, 0.016);
        t += 120;
        touch.step(env, 0.016);
        assert(pond.baitOf(env.state) === 3, '应连着买到 3 个，实际 ' + pond.baitOf(env.state));
        assert(env.state.coins.fish === 470, '应扣 30 金币，实际水位 ' + env.state.coins.fish);

        assert(touch.release(env) === true, '长按出过手，抬手应被吞掉');
        assert(pond.baitOf(env.state) === 3, '抬手不该再多买');
    } finally {
        Date.now = realNow;
    }
    return '长按 3 个 / 扣 30';
});

test('触摸：长按到没钱自动停手', function () {
    var env = setup();
    env.state.coins.fish = 25;
    openTab(env, 0);
    var list = shop.list(env.state);
    var idx = 0;
    for (var i = 0; i < list.length; i++) if (list[i].item.id === 'bait') idx = i;
    var br = L.buyRect(idx, 1);
    var x = center(br);
    var y = cY(br);

    var realNow = Date.now;
    var t = 6000000;
    Date.now = function () { return t; };
    try {
        touch.press(x, y, env);
        for (var k = 0; k < 10; k++) {
            t += 120;
            touch.step(env, 0.016);
        }
        assert(pond.baitOf(env.state) === 2, '25 金币只够 2 个，实际 ' + pond.baitOf(env.state));
        assert(env.state.coins.fish === 5, '应剩 5 金币，实际 ' + env.state.coins.fish);
        touch.release(env);
    } finally {
        Date.now = realNow;
    }
    return '2 个 · 余 5';
});

/* ---------------- 一键捕捞成鱼（M17） ---------------- */

test('一键捕捞：只捞当前缸的成鱼，鱼苗/幼鱼和别的缸不动', function () {
    var s = fresh();
    s.fish = [];
    s.caught = [];
    s.tankCount = 2;
    s.activeTank = 0;
    var a1 = fishLib.create(cfg.species[0].id, { growth: 100, tank: 0 });
    var a2 = fishLib.create(cfg.species[1].id, { growth: 100, tank: 0 });
    var juv = fishLib.create(cfg.species[0].id, { growth: 50, tank: 0 });
    var fry = fishLib.create(cfg.species[0].id, { growth: 10, tank: 0 });
    var other = fishLib.create(cfg.species[0].id, { growth: 100, tank: 1 });
    s.fish = [a1, juv, a2, fry, other];
    s.view.selFish = a1.id;

    var n0 = pond.adultCountOf(s);
    var r = pond.dumpAdultsToBag(s);

    assert(n0 === 2, '当前缸成鱼应 2 条，实际 ' + n0);
    assert(r.ok && r.count === 2, '应捞 2 条，实际 ' + r.count);
    assert(s.fish.length === 3, '缸里应剩 3 条，实际 ' + s.fish.length);
    assert(s.fish.indexOf(a1) < 0 && s.fish.indexOf(a2) < 0, '两条成鱼应离开鱼缸');
    assert(s.fish.indexOf(juv) >= 0 && s.fish.indexOf(fry) >= 0 && s.fish.indexOf(other) >= 0,
        '幼鱼/鱼苗/别的缸的鱼应留下');
    assert(s.caught.length === 2 && s.caught[0] === a1 && s.caught[1] === a2,
        '仓库应按原顺序收到 2 条');
    assert(s.view.selFish === '', '被捞走的选中成鱼应清掉选中');
    assert(a1.tank === 0 && a1.x === 0 && a1.y === 0, '进仓库后应清掉位置');
    assert(pond.adultCountOf(s) === 0, '捞完后当前缸应没有成鱼');
    return '成鱼 2 → 仓库 · 留 3';
});

test('一键捕捞：没有成鱼时返回失败、不动鱼', function () {
    var s = fresh();
    s.fish = [];
    s.caught = [];
    s.fish.push(fishLib.create(cfg.species[0].id, { growth: 99, tank: 0 }));
    var r = pond.dumpAdultsToBag(s);
    assert(!r.ok && r.count === 0, '没有成鱼应返回 ok:false');
    assert(s.fish.length === 1 && s.caught.length === 0, '鱼和仓库都不该变');
    return 'ok=false';
});

test('鱼缸动作按钮布局：两枚都在鱼缸内、互不重叠、不压底栏和提示条', function () {
    var a = L.actBtnRect(0);
    var b = L.actBtnRect(1);
    function noOverlap(r1, r2) {
        return r1.x + r1.w <= r2.x || r2.x + r2.w <= r1.x ||
            r1.y + r1.h <= r2.y || r2.y + r2.h <= r1.y;
    }
    assert(noOverlap(a, b), '两枚悬浮按钮不应重叠');
    assert(a.x >= C.FRAME_X && b.x + b.w <= C.W - C.FRAME_X, '按钮应留在鱼缸玻璃内');
    assert(a.y >= C.TANK_TOP + 6 && a.y + a.h < C.TANK_TOP + 80, '按钮应贴近鱼缸顶部');
    assert(noOverlap(a, L.STORE_BTN) && noOverlap(b, L.SYS_BTN), '不应压到底栏按钮');
    assert(a.w >= 90 && b.w >= 60, '按钮宽度应容得下文字');
    return 'x=' + a.x + ' / ' + b.x + ' · y=' + a.y + ' · h=' + a.h;
});

/* ---------------- 汇总 ---------------- */
console.log('');
console.log('鱼塘 / 仓库专项测试');
console.log('----------------------------------------------------------------');
var pass = 0;
var fail = 0;
results.forEach(function (r, i) {
    if (r.ok) pass += 1; else fail += 1;
    console.log((r.ok ? 'PASS' : 'FAIL') + '  ' + String(i + 1).padStart(3, ' ') + ' ' + r.name);
    if (r.note) console.log('        ' + r.note);
});
console.log('----------------------------------------------------------------');
console.log('合计 ' + results.length + ' 项 · PASS ' + pass + ' · FAIL ' + fail);
console.log('');
if (fail) process.exitCode = 1;
