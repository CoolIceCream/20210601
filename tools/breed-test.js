/* ============================================================
 * tools/breed-test.js · 繁育专项测试（0.25.0 简化版）
 *
 * 覆盖：
 *   性别：每条鱼 50/50 的 m/f、指定 sex 保留
 *   词条：槽位 / 上限 / 卖价按 Σlv / 遗传不重复不超上限
 *   饱食：饱食度 ≤ starveBelow 算饥饿 → 停产、停成长、不可繁育
 *   校验：同一条 / 性别反 / 未成鱼 / 鲨鱼 / 饥饿 / 疲劳 / 鱼篓满 / 缺钱 / 缺饵
 *   执行：扣钱扣饵扣饱食、双亲进疲劳、鱼苗直接进鱼篓（无鱼卵 / 孵化栏）
 *   双生：概率 28%、鱼篓只有 1 位时不出双生
 *   列表：candidatesOf 列出主缸 + 鱼篓成鱼，带 eligible / 饥饿 / 疲劳状态
 *   存档：v9 往返、老档 eggs / hatchery / nursery 转成鱼苗进鱼篓
 *   渲染：繁育浮层直接列鱼（不弹选鱼窗）、仓库两页（道具 / 鱼）
 *   触摸：打开自动挑、点列表选亲本、点饥饿鱼提示、开始繁育、点外关闭
 *
 * 运行：node tools/breed-test.js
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
var breed = require('../core/breed.js');
var storage = require('../core/storage.js');
var save = require('../core/save.js');
var wallet = require('../core/wallet.js');
var sim = require('../core/sim.js');
var C = require('../render/canvas.js');
var L = require('../ui/layout.js');
var touch = require('../ui/touch.js');
var session = require('../ui/session.js');
var breedRender = require('../render/breed.js');
var sheetRender = require('../render/sheet.js');

var vp = C.viewport;
var results = [];
function test(name, fn) { results.push({ name: name, fn: fn }); }
function assert(ok, msg) { if (!ok) throw new Error(msg); }
function near(a, b, tol, msg) {
    if (Math.abs(a - b) > tol) throw new Error(msg + '（实际 ' + a + '，期望 ' + b + '±' + tol + '）');
}
function center(r) { return Math.round(r.x + r.w / 2); }
function cY(r) { return Math.round(r.y + r.h / 2); }

function resetSession() {
    session.sheetOpen = true;
    session.sheetEase = 1;
    session.sheetTab = 4;
    session.codexDetail = null;
    session.bagSels = [];
    session.bagTab = 1;
    session.bagMode = false;
    session.modal = null;
    session.toast = null;
    session.sysOpen = false;
    session.sysArmed = 0;
    session.breedOpen = false;
    session.breedMother = '';
    session.breedFather = '';
    session.debug.open = false;
}

function setup() {
    resetSession();
    var s = stateModule.create();
    s.coins.fish = 100000;
    s.bag.bait = 20;
    s.fish = [];
    s.caught = [];
    s.shellLv = 0;
    return {
        state: s,
        session: session,
        viewport: vp,
        sim: sim,
        saveNow: function () {}
    };
}

/* 造一条成鱼并塞进指定容器 */
function adult(s, speciesId, sex, traits, zone) {
    var f = fishLib.create(speciesId, {
        growth: 100,
        sex: sex,
        traits: traits || [],
        hunger: 100,
        mood: 100
    });
    f.x = 120;
    f.y = 300;
    if (zone === 'bag') s.caught.push(f);
    else s.fish.push(f);
    return f;
}

/* 临时钉住 Math.random，跑完恢复 */
function withRandom(v, fn) {
    var old = Math.random;
    Math.random = function () { return v; };
    try { return fn(); } finally { Math.random = old; }
}

/* ============================================================
 * 用例
 * ============================================================ */

test('性别：每条鱼都有 m/f，长期接近 50/50', function () {
    var n = 2000;
    var m = 0;
    var f = 0;
    for (var i = 0; i < n; i++) {
        var x = fishLib.create('gold_fish', { growth: 10 });
        assert(x.sex === 'm' || x.sex === 'f', '性别必须是 m 或 f，实际 ' + x.sex);
        if (x.sex === 'm') m += 1; else f += 1;
    }
    var rate = m / n;
    assert(rate > 0.44 && rate < 0.56, '公鱼比例应在 50% 附近，实际 ' + (rate * 100).toFixed(1) + '%');
    return '公 ' + m + ' / 母 ' + f;
});

test('性别：指定 sex 时原样保留', function () {
    var a = fishLib.create('gold_fish', { growth: 10, sex: 'f' });
    var b = fishLib.create('gold_fish', { growth: 10, sex: 'm' });
    assert(a.sex === 'f' && b.sex === 'm', '指定性别应被保留');
    return 'f / m 均保留';
});

test('词条：新鱼按稀有度给槽位，等级不超上限，L5 不掉落', function () {
    var rMax = 0;
    var sMax = 0;
    for (var i = 0; i < 400; i++) {
        var r = fishLib.rollTraits(fishLib.speciesById('gold_fish'));
        assert(r.length === 1, 'R 应 1 槽，实际 ' + r.length);
        rMax = Math.max(rMax, r[0].lv);

        var s = fishLib.rollTraits(fishLib.speciesById('dusk_betta'));
        assert(s.length === 2, 'SSR 应 2 槽，实际 ' + s.length);
        assert(s[0].id !== s[1].id, '同一条鱼不该有两个相同词条');
        sMax = Math.max(sMax, s[0].lv, s[1].lv);
    }
    assert(rMax <= 3, 'R 上限 L3，实际 L' + rMax);
    assert(sMax <= 4, '自然掉落上限 L4，实际 L' + sMax);
    return 'R 上限 L' + rMax + ' · SSR 上限 L' + sMax;
});

test('词条：卖价 = 1 + 0.06 × Σlv', function () {
    var a = fishLib.create('gold_fish', { growth: 100, traits: [] });
    var b = fishLib.create('gold_fish', { growth: 100, traits: [{ id: 'gold_scale', lv: 3 }] });
    near(fishLib.sellPriceOf(b) / fishLib.sellPriceOf(a), 1.18, 0.02, 'L3 应 +18%');
    assert(fishLib.traitSumOf(b) === 3, 'Σlv 应为 3');
    return '×' + (fishLib.sellPriceOf(b) / fishLib.sellPriceOf(a)).toFixed(3);
});

test('校验：同一条鱼不能自己配', function () {
    var env = setup();
    var a = adult(env.state, 'gold_lamp', 'f');
    var r = breed.canBreed(env.state, a.id, a.id);
    assert(!r.ok && r.reason === 'same', '应判定为同一条，实际 ' + r.reason);
    return r.text;
});

test('校验：雌雄位置不能反', function () {
    var env = setup();
    var m = adult(env.state, 'gold_lamp', 'm');
    var f = adult(env.state, 'gold_lamp', 'f');
    var r = breed.canBreed(env.state, m.id, f.id);
    assert(!r.ok && r.reason === 'sex', '左边必须是雌鱼，实际 ' + r.reason);
    return r.text;
});

test('校验：未成鱼不能繁育', function () {
    var env = setup();
    var f = fishLib.create('gold_lamp', { growth: 60, sex: 'f' });
    var m = adult(env.state, 'gold_lamp', 'm');
    env.state.fish.push(f);
    var r = breed.canBreed(env.state, f.id, m.id);
    assert(!r.ok && r.reason === 'grow', '未成鱼应被拦，实际 ' + r.reason);
    return r.text;
});

test('校验：小鲨鱼不参与繁育', function () {
    var env = setup();
    var s = adult(env.state, 'reef_shark', 'f');
    var m = adult(env.state, 'gold_lamp', 'm');
    var r = breed.canBreed(env.state, s.id, m.id);
    assert(!r.ok && r.reason === 'predator', '鲨鱼应被拦，实际 ' + r.reason);
    return r.text;
});

test('校验：钱不够 / 鱼饵不够分别拦下', function () {
    var env = setup();
    var f = adult(env.state, 'gold_lamp', 'f');   /* SR 雌 → 2000 金币 */
    var m = adult(env.state, 'gold_fish', 'm');
    env.state.coins.fish = 100;
    var r1 = breed.canBreed(env.state, f.id, m.id);
    assert(!r1.ok && r1.reason === 'poor', '钱不够应拦，实际 ' + r1.reason);

    env.state.coins.fish = 100000;
    env.state.bag.bait = 1;
    var r2 = breed.canBreed(env.state, f.id, m.id);
    assert(!r2.ok && r2.reason === 'bait', '鱼饵不够应拦，实际 ' + r2.reason);
    return 'poor / bait 都拦住';
});

test('校验：饥饿的亲本不能繁育（饱食 ≤ starveBelow）', function () {
    var env = setup();
    var f = adult(env.state, 'gold_lamp', 'f');
    var m = adult(env.state, 'gold_fish', 'm');
    var line = cfg.economy.production.starveBelow;

    f.hunger = line;
    var r1 = breed.canBreed(env.state, f.id, m.id);
    assert(!r1.ok && r1.reason === 'hungry', '雌鱼饿到线应被拦，实际 ' + r1.reason);

    f.hunger = 100;
    m.hunger = line - 5;
    var r2 = breed.canBreed(env.state, f.id, m.id);
    assert(!r2.ok && r2.reason === 'hungry', '雄鱼饿到线应被拦，实际 ' + r2.reason);

    f.hunger = line + 1;
    m.hunger = 100;
    var r3 = breed.canBreed(env.state, f.id, m.id);
    assert(r3.ok, '刚好高过饥饿线应可繁育：' + (r3.text || ''));
    return r1.text;
});

test('校验：鱼篓满了放不下鱼苗，先拦下', function () {
    var env = setup();
    var f = adult(env.state, 'gold_fish', 'f');
    var m = adult(env.state, 'gold_fish', 'm');
    var cap = cfg.economy.bagCap || 20;
    while (env.state.caught.length < cap) {
        env.state.caught.push(fishLib.create('gold_fish', { growth: 10, sex: 'f' }));
    }
    var r = breed.canBreed(env.state, f.id, m.id);
    assert(!r.ok && r.reason === 'bag', '鱼篓满应拦，实际 ' + r.reason);
    assert(breed.bagRoom(env.state) === 0, '空位应为 0');
    return r.text;
});

test('校验：繁育后双亲进疲劳，冷却中不能再配', function () {
    var env = setup();
    var f = adult(env.state, 'gold_fish', 'f');
    var m = adult(env.state, 'gold_fish', 'm');
    var r0 = breed.breed(env.state, f.id, m.id);
    assert(r0.ok, '第一次应成功：' + (r0.text || ''));
    assert(r0.fatigue === cfg.breed.fatigueSeconds, '默认疲劳应为 ' + cfg.breed.fatigueSeconds + '，实际 ' + r0.fatigue);
    assert(breed.fatigueLeft(f) > 0 && breed.fatigueLeft(m) > 0, '双亲都应在疲劳中');

    var r1 = breed.canBreed(env.state, f.id, m.id);
    assert(!r1.ok && r1.reason === 'fatigue', '疲劳中应拦，实际 ' + r1.reason);

    /* 冷却走完（清掉 breedAt）又能配 */
    f.breedAt = 0;
    m.breedAt = 0;
    var r2 = breed.canBreed(env.state, f.id, m.id);
    assert(r2.ok, '冷却结束应恢复可繁育：' + (r2.text || ''));
    return '疲劳 ' + r0.fatigue + 's · ' + r1.text;
});

test('执行：扣钱、扣鱼饵、扣饱食，鱼苗直接进鱼篓（没有鱼卵 / 孵化栏）', function () {
    var env = setup();
    var f = adult(env.state, 'gold_lamp', 'f');    /* SR：2000 金币 */
    var m = adult(env.state, 'gold_fish', 'm');
    var coin0 = env.state.coins.fish;
    var bait0 = env.state.bag.bait;
    var hunger0 = f.hunger;

    var r = breed.breed(env.state, f.id, m.id);
    assert(r.ok, '应该能繁育：' + (r.text || ''));
    assert(env.state.coins.fish === coin0 - 2000, '应扣 2000，实际差 ' + (coin0 - env.state.coins.fish));
    assert(env.state.bag.bait === bait0 - cfg.breed.baitCost, '应扣鱼饵 ' + cfg.breed.baitCost);
    assert(f.hunger === hunger0 - cfg.breed.hungerCost, '雌鱼饱食应 −' + cfg.breed.hungerCost);
    assert(env.state.caught.length === 1, '鱼苗应直接进鱼篓，实际 ' + env.state.caught.length);
    assert(env.state.eggs === undefined && env.state.hatchery === undefined, '不该再有 eggs / hatchery 容器');
    assert(r.baby && r.baby.growth === cfg.breed.babyGrowth, '鱼苗成长应为 ' + cfg.breed.babyGrowth);
    assert(breed.fatigueLeft(f) > 0 && breed.fatigueLeft(m) > 0, '两条亲本都应疲劳');
    return '金币 −2000 · 饵 −3 · 饱食 −40 · 鱼苗进鱼篓';
});

test('执行：子代鱼种跟随雌鱼，性别随机，图鉴收录', function () {
    var env = setup();
    var f = adult(env.state, 'peach_koi', 'f');
    var m = adult(env.state, 'gold_dragon', 'm');
    var r = breed.breed(env.state, f.id, m.id);
    assert(r.ok, '应该能繁育');
    assert(r.baby.speciesId === 'peach_koi', '子代应是雌鱼鱼种，实际 ' + r.baby.speciesId);
    assert(r.baby.sex === 'm' || r.baby.sex === 'f', '鱼苗应带性别');
    assert(env.state.discovered && env.state.discovered.peach_koi, '繁育苗应被图鉴收录');
    return r.baby.speciesId + ' · ' + r.baby.sex;
});

test('速繁：L5 速繁把疲劳压到 120 秒，不低于 40% 下限', function () {
    var f = fishLib.create('dusk_betta', { growth: 100, sex: 'f', traits: [{ id: 'breed_fast', lv: 5 }] });
    var m = fishLib.create('gold_fish', { growth: 100, sex: 'm' });
    var sec = breed.fatigueSecondsOf(f, m);
    near(sec, Math.round(cfg.breed.fatigueSeconds * 0.4), 1, 'L5 速繁应缩到 40%');
    assert(sec >= 30, '不应低于 30s 硬下限');
    assert(breed.fatigueSecondsOf(m, m) === cfg.breed.fatigueSeconds, '无速繁应为基准值');
    return sec + 's';
});

test('双生：L5 双生概率 28%，触发时一次给两条鱼苗', function () {
    var env = setup();
    var f = adult(env.state, 'dusk_betta', 'f', [{ id: 'breed_twin', lv: 5 }]);
    var m = adult(env.state, 'gold_fish', 'm');
    near(breed.twinChanceOf(f), 0.28, 1e-9, 'L5 双生概率应为 28%');

    var r = withRandom(0, function () { return breed.breed(env.state, f.id, m.id); });
    assert(r.ok, '应该能繁育');
    assert(r.twin === true, '随机数钉 0 应触发双生');
    assert(r.babies.length === 2 && env.state.caught.length === 2, '双生应给 2 条鱼苗，实际 ' + env.state.caught.length);
    return '概率 28% · 鱼苗 ' + env.state.caught.length + ' 条';
});

test('双生：鱼篓只剩 1 个空位时只出 1 条', function () {
    var env = setup();
    var f = adult(env.state, 'dusk_betta', 'f', [{ id: 'breed_twin', lv: 5 }]);
    var m = adult(env.state, 'gold_fish', 'm');
    var cap = cfg.economy.bagCap || 20;
    while (env.state.caught.length < cap - 1) {
        env.state.caught.push(fishLib.create('gold_fish', { growth: 10, sex: 'f' }));
    }
    var r = withRandom(0, function () { return breed.breed(env.state, f.id, m.id); });
    assert(r.ok, '鱼篓还有 1 位应能繁育');
    assert(r.twin === false, '只有 1 个空位时不该出双生');
    assert(env.state.caught.length === cap, '只应多 1 条，实际 ' + env.state.caught.length + '/' + cap);
    return '篓 ' + cap + ' 满 · 只出 1 条';
});

test('列表：可繁殖的鱼直接列出主缸 + 鱼篓里的成鱼，带饥饿 / 疲劳状态', function () {
    var env = setup();
    var f1 = adult(env.state, 'gold_fish', 'f');
    var m1 = adult(env.state, 'gold_fish', 'm', null, 'bag');
    var hungry = adult(env.state, 'peach_koi', 'f');
    hungry.hunger = cfg.economy.production.starveBelow;
    var tired = adult(env.state, 'gold_fish', 'm');
    tired.breedAt = Date.now() + 60000;
    var baby = fishLib.create('gold_fish', { growth: 30, sex: 'f' });
    env.state.fish.push(baby);                              /* 幼鱼不列 */
    adult(env.state, 'reef_shark', 'f');                    /* 鲨鱼不列 */

    var list = breed.candidatesOf(env.state);
    var ids = list.map(function (c) { return c.fish.id; });
    assert(list.length === 4, '应列 4 条成鱼，实际 ' + list.length + '（' + ids.join(',') + '）');
    assert(ids.indexOf(baby.id) < 0, '幼鱼不该出现');
    var bc = list.filter(function (c) { return c.fish.id === m1.id; })[0];
    assert(list[0].zone === 'tank', '主缸鱼应标 tank，实际 ' + list[0].zone);
    assert(bc && bc.zone === 'bag', '鱼篓成鱼应标 bag');
    assert(list[0].eligible === true && bc.eligible === true, '满饱成鱼应可繁育');

    var hc = list.filter(function (c) { return c.fish.id === hungry.id; })[0];
    var tc = list.filter(function (c) { return c.fish.id === tired.id; })[0];
    assert(hc && hc.hungry === true && hc.eligible === false, '饥饿鱼应标 hungry 且不可选');
    assert(tc && tc.fatigue > 0 && tc.eligible === false, '疲劳鱼应带疲劳秒数且不可选');
    assert(breed.eligibleCount(env.state) === 2, '可繁育应为 2 条，实际 ' + breed.eligibleCount(env.state));
    return '列 ' + list.length + ' 条 · 可繁育 ' + breed.eligibleCount(env.state) + ' 条';
});

test('饱食：饥饿线（starveBelow）停产、停成长', function () {
    var env = setup();
    var f = adult(env.state, 'gold_fish', 'f');
    var line = cfg.economy.production.starveBelow;
    f.growth = 50;
    f.hunger = line;
    assert(fishLib.isHungry(f), '饱食 = 饥饿线应算饥饿');
    assert(fishLib.incomePerSecond(f) === 0, '饥饿应停产');
    assert(fishLib.passiveGrowthPerSecond(f) === 0, '饥饿应停成长');

    f.hunger = line + 1;
    assert(!fishLib.isHungry(f), '高过线不算饥饿');
    assert(fishLib.incomePerSecond(f) > 0, '不饿应恢复产出');
    assert(fishLib.passiveGrowthPerSecond(f) > 0, '不饿应恢复成长');
    return '线 ' + line + ' → 产出 0 / 成长 0';
});

test('存档：v9 往返保留性别与词条，鱼篓里的鱼苗一起存回', function () {
    var env = setup();
    var f = adult(env.state, 'gold_lamp', 'f', [{ id: 'gold_scale', lv: 3 }]);
    var m = adult(env.state, 'gold_fish', 'm', [{ id: 'fast_grow', lv: 2 }]);
    breed.breed(env.state, f.id, m.id);

    var raw = save.serialize(env.state);
    store['aquarium_save'] = raw;
    assert(raw.v === cfg.saveVersion, '存档版本应为 ' + cfg.saveVersion);
    assert(raw.eggs === undefined && raw.hatchery === undefined, '存档不该再写 eggs / hatchery');
    assert(raw.fish[0].sx === 'f', '主缸鱼应存性别');
    assert(raw.caught.length === 1, '鱼篓里的鱼苗应存下，实际 ' + raw.caught.length);

    var back = save.load();
    assert(back && back.state, '应能读回存档');
    var s2 = back.state;
    assert(s2.fish[0].sex === 'f', '读回应保留雌鱼性别');
    assert(s2.fish[0].traits[0].lv === 3, '读回应保留词条等级，实际 ' + JSON.stringify(s2.fish[0].traits));
    assert(s2.caught.length === 1, '读回鱼篓应有 1 条鱼苗');
    assert(s2.caught[0].growth === cfg.breed.babyGrowth, '鱼苗成长应保留');
    return 'v' + raw.v + ' · 缸 ' + s2.fish.length + ' · 篓 ' + s2.caught.length;
});

test('存档：v8 老档的鱼卵 / 在孵蛋 / 培育缸全转成鱼苗进鱼篓', function () {
    var raw = {
        v: 8, savedAt: Date.now(), lastSeenAt: Date.now(), t: 10,
        coins: { fish: 5000, s: 0 }, acc: 0, foodLv: 1, shellLv: 0,
        auto: false, corals: 0, storageLv: 1, tankCount: 1, activeTank: 0,
        stats: {}, discovered: {},
        pondLv: 1, bag: { bait: 0, oyster: 0, pearl: 0 }, caught: [],
        fish: [],
        eggs: [
            { id: 'e1', sp: 'gold_fish', sx: 'f', tr: [{ id: 'gold_scale', lv: 2 }], tw: 1, sec: 180, bt: 1 },
            { id: 'e2', sp: 'peach_koi', sx: 'm', tr: [], tw: 0, sec: 180, bt: 2 }
        ],
        hatchery: [{ id: 'h1', sp: 'dusk_betta', sx: 'm', tr: [], tw: 0, sec: 180, st: 1, ht: Date.now() + 60000 }],
        nursery: [{ id: 'n1', sp: 'peach_koi', g: 22, h: 80, m: 70, tr: [], sx: 'm', ev: 0, b: 0 }],
        breedSeq: 3
    };
    store['aquarium_save'] = raw;
    var res = save.load();
    assert(res && res.source === 'migrated', 'v8 应被识别为需要迁移');
    /* 双生蛋 2 + 单蛋 1 + 在孵蛋 1 + 培育缸 1 = 5 条鱼苗 */
    assert(res.state.caught.length === 5, '应转出 5 条鱼苗，实际 ' + res.state.caught.length);
    assert(res.state.eggs === undefined && res.state.hatchery === undefined, '不该保留老容器');
    var n = res.state.caught.filter(function (b) { return b.id === 'n1'; })[0];
    assert(n && n.growth === 22 && n.speciesId === 'peach_koi', '培育缸子代属性应保留');
    var gold = res.state.caught.filter(function (b) { return b.speciesId === 'gold_fish'; });
    assert(gold.length === 2, '双生蛋应转成 2 条 gold_fish，实际 ' + gold.length);
    assert(gold[0].growth === cfg.breed.babyGrowth, '蛋转鱼苗成长应为 ' + cfg.breed.babyGrowth);
    assert(gold[0].traits[0] && gold[0].traits[0].id === 'gold_scale' && gold[0].traits[0].lv === 2, '蛋上的词条应保留');
    assert(res.state.discovered && res.state.discovered.dusk_betta, '转出的鱼苗应补进图鉴');
    return '篓 +' + res.state.caught.length + '（双生 / 在孵 / 培育缸）';
});

test('存档：v5 老档（无 sex、词条是 value）能升级', function () {
    var raw = {
        v: 5, savedAt: Date.now(), lastSeenAt: Date.now(), t: 10,
        coins: { fish: 5000, s: 0 }, acc: 0, foodLv: 1, shellLv: 0,
        auto: false, corals: 0, storageLv: 1, tankCount: 1, activeTank: 0,
        stats: {}, discovered: {},
        pondLv: 1, bag: { bait: 0, oyster: 0, pearl: 0 }, caught: [],
        fish: [{
            id: 'old1', sp: 'gold_fish', g: 80, h: 70, m: 60,
            tr: [{ id: 'output_up', value: 3.5 }], b: 0, x: 100, y: 300, tk: 0
        }]
    };
    store['aquarium_save'] = raw;
    var res = save.load();
    assert(res && res.source === 'migrated', 'v5 应被识别为需要迁移');
    var f = res.state.fish[0];
    assert(f.sex === 'm' || f.sex === 'f', '老档鱼应补上性别，实际 ' + f.sex);
    assert(f.traits[0].id === 'gold_scale', '老「高产」应变成金鳞');
    assert(f.traits[0].lv >= 1 && f.traits[0].lv <= 3, '等级应在 1–3，实际 ' + f.traits[0].lv);
    assert(res.state.caught.length === 0, '老档不应凭空多出鱼苗');
    return 'sex=' + f.sex + ' · ' + f.traits[0].id + ' L' + f.traits[0].lv;
});

test('渲染：繁育浮层直接列出鱼（可繁育 / 饥饿 / 疲劳 / 空列表）不报错', function () {
    var env = setup();
    var f = adult(env.state, 'gold_lamp', 'f', [{ id: 'gold_scale', lv: 2 }]);
    var m = adult(env.state, 'gold_fish', 'm', [{ id: 'fast_grow', lv: 3 }]);
    var hungry = adult(env.state, 'peach_koi', 'f');
    hungry.hunger = 5;
    var tired = adult(env.state, 'gold_fish', 'm');
    tired.breedAt = Date.now() + 90000;

    session.breedOpen = true;
    session.breedMother = f.id;
    session.breedFather = m.id;
    breedRender.draw(sharedCtx, env.state, session);

    /* 还没选亲本（空槽态） */
    session.breedMother = '';
    session.breedFather = '';
    breedRender.draw(sharedCtx, env.state, session);

    /* 清空所有成鱼：应画「还没有成鱼」引导 */
    env.state.fish = [];
    env.state.caught = [];
    breedRender.draw(sharedCtx, env.state, session);
    session.breedOpen = false;
    return '满列表 / 空槽 / 空列表 三态各画一帧';
});

test('渲染：繁育面板布局给出可点的鱼卡格子，不重叠', function () {
    var c = L.breedCardRect();
    var cap = L.breedListCap();
    assert(cap >= 4, '鱼卡至少能放 4 格，实际 ' + cap);
    var r0 = L.breedListCellRect(0);
    var r1 = L.breedListCellRect(1);
    var r2 = L.breedListCellRect(2);
    assert(r0.w > 80 && r0.h >= 40, '鱼卡尺寸应够画缩略图 + 文字');
    assert(r1.y === r0.y && r1.x > r0.x + r0.w - 1, '第二列应在右侧且不重叠');
    assert(r2.y >= r0.y + r0.h, '换行应在下一行');
    assert(r0.y + r0.h <= c.y + c.h && r2.x >= c.x, '鱼卡应落在卡片内');
    return cap + ' 格 · ' + Math.round(r0.w) + '×' + Math.round(r0.h);
});

test('渲染：仓库两页（道具 / 鱼 / 空）不报错', function () {
    var env = setup();
    rendererInit(env.state);
    var f = adult(env.state, 'gold_lamp', 'f', [{ id: 'gold_scale', lv: 2 }], 'bag');
    env.state.bag.oyster = 2;
    env.state.bag.bait = 5;

    session.sheetTab = 4;
    session.bagTab = 1;
    session.bagSels = [f.id];
    sheetRender.draw(sharedCtx, env.state, session);

    session.bagSels = [];
    sheetRender.draw(sharedCtx, env.state, session);

    session.bagTab = 0;
    session.bagSels = ['item:oyster'];
    sheetRender.draw(sharedCtx, env.state, session);

    session.bagSels = ['item:pearl'];
    sheetRender.draw(sharedCtx, env.state, session);

    session.bagSels = ['item:bait'];
    sheetRender.draw(sharedCtx, env.state, session);

    /* 鱼页空态 */
    env.state.caught = [];
    session.bagTab = 1;
    session.bagSels = [];
    sheetRender.draw(sharedCtx, env.state, session);
    return '鱼页 / 道具三态 / 空态 均通过';
});

function rendererInit(state) {
    require('../render/index.js').init(state);
}

test('触摸：仓库页点「繁育」打开浮层，自动挑「可繁育」的一公一母（跳过饿鱼）', function () {
    var env = setup();
    var hungryF = adult(env.state, 'gold_fish', 'f');
    hungryF.hunger = 10;
    var goodF = adult(env.state, 'gold_lamp', 'f');
    var goodM = adult(env.state, 'gold_fish', 'm');

    var r = L.bagBreedRect(session.sheetEase);
    touch.tap(center(r), cY(r), env);

    assert(session.breedOpen === true, '繁育浮层应打开');
    assert(session.breedMother === goodF.id, '应跳过饥饿鱼选到可繁育雌鱼，实际 ' + session.breedMother);
    assert(session.breedFather === goodM.id, '应自动选中雄鱼，实际 ' + session.breedFather);
    return 'mother=' + session.breedMother + ' · father=' + session.breedFather;
});

test('触摸：点列表里的鱼按性别选亲本，点饥饿鱼只提示不选中', function () {
    var env = setup();
    var f1 = adult(env.state, 'gold_fish', 'f');
    var f2 = adult(env.state, 'peach_koi', 'f');
    var hungryM = adult(env.state, 'gold_fish', 'm');
    hungryM.hunger = 5;
    var m = adult(env.state, 'gold_fish', 'm');

    session.breedOpen = true;
    session.breedMother = f1.id;
    session.breedFather = m.id;

    /* 候选顺序（主缸内按插入顺序）：f1, f2, hungryM, m */
    var list = breed.candidatesOf(env.state);
    var i2 = -1;
    var ih = -1;
    var im = -1;
    for (var k = 0; k < list.length; k++) {
        if (list[k].fish.id === f2.id) i2 = k;
        if (list[k].fish.id === hungryM.id) ih = k;
        if (list[k].fish.id === m.id) im = k;
    }

    var c2 = L.breedListCellRect(i2);
    touch.tap(center(c2), cY(c2), env);
    assert(session.breedMother === f2.id, '点第二条雌鱼应换母方，实际 ' + session.breedMother);

    var ch = L.breedListCellRect(ih);
    session.toast = null;
    touch.tap(center(ch), cY(ch), env);
    assert(session.breedFather === m.id, '点饥饿雄鱼不该改父方，实际 ' + session.breedFather);
    assert(session.toast && session.toast.text.indexOf('饿') >= 0, '应提示饿了，实际 ' + (session.toast && session.toast.text));

    var cm = L.breedListCellRect(im);
    touch.tap(center(cm), cY(cm), env);
    assert(session.breedFather === m.id, '点可繁育雄鱼应选中');
    return '母 ' + f2.id + ' · 饥饿提示「' + session.toast.text + '」';
});

test('触摸：点「开始繁育」鱼苗直接进鱼篓，再点被疲劳拦下', function () {
    var env = setup();
    var f = adult(env.state, 'gold_lamp', 'f');
    var m = adult(env.state, 'gold_fish', 'm');
    session.breedOpen = true;
    session.breedMother = f.id;
    session.breedFather = m.id;

    var g = L.breedGoRect();
    touch.tap(center(g), cY(g), env);

    assert(env.state.caught.length === 1, '鱼篓应有 1 条鱼苗，实际 ' + env.state.caught.length);
    assert(session.toast && session.toast.text.indexOf('繁育成功') === 0, '应提示繁育成功，实际 ' + (session.toast && session.toast.text));

    session.toast = null;
    touch.tap(center(g), cY(g), env);
    assert(env.state.caught.length === 1, '疲劳中不该再出鱼苗');
    assert(session.toast && session.toast.text.indexOf('疲劳') >= 0, '应提示疲劳，实际 ' + (session.toast && session.toast.text));
    return session.toast.text;
});

test('触摸：点卡片外关闭浮层', function () {
    var env = setup();
    session.breedOpen = true;
    touch.tap(4, 4, env);
    assert(session.breedOpen === false, '点卡片外应关闭');
    return '已关闭';
});

test('主循环：鱼苗先进鱼篓，放进缸后随 sim.step 长大，不再有孵化倒计时', function () {
    var env = setup();
    var f = adult(env.state, 'gold_lamp', 'f');
    var m = adult(env.state, 'gold_fish', 'm');
    var r0 = breed.breed(env.state, f.id, m.id);
    assert(r0.ok, '应该能繁育');
    assert(env.state.caught.length === 1, '鱼苗先进鱼篓');
    assert(!('hatchAt' in env.state.caught[0]), '鱼苗不该带孵化倒计时');

    /* 放进主缸后由 sim.step 正常推进成长 */
    var baby = env.state.caught.pop();
    baby.x = 120;
    baby.y = 300;
    env.state.fish.push(baby);
    var g0 = baby.growth;
    for (var i = 0; i < 600; i++) sim.step(env.state, 0.016, vp);
    assert(env.state.caught.length === 0, '鱼篓不应凭空多鱼');
    assert(baby.growth > g0, '鱼苗在缸里应随时间长大，' + g0 + ' → ' + baby.growth);
    return 'growth ' + g0.toFixed(1) + ' → ' + baby.growth.toFixed(1);
});

/* ---------------- 汇总 ---------------- */
console.log('');
console.log('繁育专项测试');
console.log('----------------------------------------------------------------');
var pass = 0;
var fail = 0;
results.forEach(function (r, i) {
    var ok = true;
    var note = '';
    try {
        note = r.fn();
    } catch (e) {
        ok = false;
        note = e.message;
    }
    if (ok) pass += 1; else fail += 1;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + String(i + 1).padStart(3, ' ') + ' ' + r.name);
    if (note) console.log('        ' + note);
});
console.log('----------------------------------------------------------------');
console.log('合计 ' + results.length + ' 项 · PASS ' + pass + ' · FAIL ' + fail);
console.log('');
if (fail) process.exitCode = 1;
