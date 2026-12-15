/* ============================================================
 * tools/sports-test.js · 小鱼运动会专项测试（0.30.0）
 *
 * 覆盖：
 *   配置：三项比赛 / 4 队上限 / 每日次数 / 神行·扶摇·拔山词条
 *   战力：稀有度 × 成长 × 物种擅长 × 进化 × 对应词条
 *   报名：候选列表 / 自动推荐三条不重复 / 阵容校验
 *   竞速：连点攒 surge 封顶、步进冲线、名次 1~4、时限兜底
 *   跳高：蓄力曲线（中心最高、不足/过载衰减）、完美区判定、
 *         2 次取最高、NPC 各 2 跳、自动蓄满释放、名次
 *   搏斗：4 队单败淘汰、半决赛胜 → 决赛 / 负 → 季军赛、
 *         决赛夺冠 / 季军 / 第四、roundEnd 等待按钮、NPC 模拟
 *   结算：积分 4/3/2/1、奖牌阈值、发奖落账、只能结一次
 *   每日：跨天重置、次数扣减
 *   存档：v10 往返、v9 老档补默认 sports、state.create 默认
 *   渲染：报名 / 竞速 / 跳高 / 搏斗 / 单项结算 / 总成绩 各画一帧不报错
 *   触摸：鱼塘入口打开 → 自动推荐 → 开始（扣次数）→ 三项打完 →
 *         结算发奖 → 再来一场 / 返回鱼塘；跳高按住蓄力松手起跳
 *
 * 运行：node tools/sports-test.js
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
var sports = require('../core/sports.js');
var wallet = require('../core/wallet.js');
var save = require('../core/save.js');
var sim = require('../core/sim.js');
var C = require('../render/canvas.js');
var L = require('../ui/layout.js');
var touch = require('../ui/touch.js');
var session = require('../ui/session.js');
var sportsRender = require('../render/sports.js');

var vp = C.viewport;
var results = [];
function test(name, fn) { results.push({ name: name, fn: fn }); }
function assert(ok, msg) { if (!ok) throw new Error(msg); }
function near(a, b, tol, msg) {
    if (Math.abs(a - b) > tol) throw new Error(msg + '（实际 ' + a + '，期望 ' + b + '±' + tol + '）');
}
function centerX(r) { return Math.round(r.x + r.w / 2); }
function centerY(r) { return Math.round(r.y + r.h / 2); }

/* 线性伪随机：同一 seed 结果可复现 */
function seeded(seed) {
    var x = seed || 1;
    return function () {
        x = (x * 1103515245 + 12345) & 0x7fffffff;
        return x / 0x7fffffff;
    };
}

function resetSession() {
    session.sheetOpen = true;
    session.sheetEase = 1;
    session.sheetTab = 3;
    session.codexDetail = null;
    session.bagSels = [];
    session.bagTab = 1;
    session.bagMode = false;
    session.modal = null;
    session.toast = null;
    session.sysOpen = false;
    session.sysArmed = 0;
    session.breedOpen = false;
    session.sports = null;
    session.debug.open = false;
}

function setup() {
    resetSession();
    var s = stateModule.create();
    s.coins.fish = 1000;
    s.bag.bait = 3;
    s.fish = [];
    s.caught = [];
    return {
        state: s,
        session: session,
        viewport: vp,
        sim: sim,
        saveNow: function () {}
    };
}

/* 造一条仓库里的鱼 */
function caughtFish(s, speciesId, opts) {
    opts = opts || {};
    var f = fishLib.create(speciesId, {
        growth: opts.growth == null ? 100 : opts.growth,
        sex: opts.sex || 'f',
        traits: opts.traits || [],
        hunger: 100,
        mood: 100,
        evo: opts.evo || 0
    });
    s.caught.push(f);
    return f;
}

/* 三个不同项目的鱼各一条：autoPick 一定能把三项都填满 */
function fillRoster(env) {
    var a = caughtFish(env.state, 'gold_fish', { traits: [{ id: 'sprint', lv: 2 }] });
    var b = caughtFish(env.state, 'peach_koi', { traits: [{ id: 'leap', lv: 2 }] });
    var c = caughtFish(env.state, 'honey_puffer', { traits: [{ id: 'grapple', lv: 2 }] });
    return { a: a, b: b, c: c };
}

/* ---------------- 配置 ---------------- */

test('配置：三项比赛、每项 4 队、每日 5 次、积分 4/3/2/1', function () {
    assert(cfg.sports.enabled === true, '运动会应默认开启');
    assert(sports.MAX_TEAMS === 4, '每项队伍上限应为 4，实际 ' + sports.MAX_TEAMS);
    assert(sports.DAILY_LIMIT === 5, '每日次数应为 5，实际 ' + sports.DAILY_LIMIT);
    assert(sports.eventIds().join(',') === 'race,jump,grapple', '项目顺序应为 race,jump,grapple');
    assert(sports.pointsFor(1) === 4 && sports.pointsFor(2) === 3 &&
        sports.pointsFor(3) === 2 && sports.pointsFor(4) === 1, '名次积分应为 4/3/2/1');
    assert(sports.eventCfg('jump').trait === 'leap', '跳高对应词条应为 leap');
    return '3 项 · 4 队 · 每日 ' + sports.DAILY_LIMIT + ' 次';
});

test('词条：神行 / 扶摇 / 拔山 三条新词条已加入，且不影响卖价', function () {
    var names = {};
    var types = {};
    cfg.traits.list.forEach(function (t) { names[t.id] = t.name; types[t.type] = t.values.slice(); });
    assert(names.sprint === '神行', 'sprint 应叫神行');
    assert(names.leap === '扶摇', 'leap 应叫扶摇');
    assert(names.grapple === '拔山', 'grapple 应叫拔山');
    assert(types.sprint[0] === 6 && types.sprint[4] === 40, '词条数值档位应为 6~40');
    assert(types.sprint.length === 5 && types.leap.length === 5 && types.grapple.length === 5, '三词条各 5 档');
    /* 新词条 type 不是 sell，不增加卖价；SSR 鱼可到 5 档（+40%） */
    var f = fishLib.create('gold_koi', { growth: 100, traits: [{ id: 'sprint', lv: 5 }] });
    assert(fishLib.traitEffect(f, 'sprint') === 40, '神行 5 档应 +40%，实际 ' + fishLib.traitEffect(f, 'sprint'));
    assert(fishLib.traitEffect(f, 'sell') === 0, '神行不应加到卖价');
    return '神行/扶摇/拔山 · 5 档 6→40%';
});

test('物种：14 种鱼都配了合法的擅长项目，三项各有鱼擅长', function () {
    var ids = sports.eventIds();
    var cnt = { race: 0, jump: 0, grapple: 0 };
    cfg.species.forEach(function (sp) {
        assert(ids.indexOf(sp.sport) >= 0, sp.id + ' 的 sport 不合法：' + sp.sport);
        cnt[sp.sport] += 1;
    });
    assert(cnt.race > 0 && cnt.jump > 0 && cnt.grapple > 0, '三项都应至少有一种擅长鱼');
    return 'race ' + cnt.race + ' / jump ' + cnt.jump + ' / grapple ' + cnt.grapple;
});

/* ---------------- 战力 ---------------- */

test('战力：稀有度 × 成长 × 擅长 × 进化 × 对应词条（SSR/成鱼/擅长/5 档 = 180.32）', function () {
    var env = setup();
    var f = caughtFish(env.state, 'gold_koi', { growth: 100, traits: [{ id: 'leap', lv: 5 }] });
    /* gold_koi：SSR 1.12 × 成长 1.0 × 擅长 1.15 × 进化 0 阶 1.0 × (1+40%) = 180.32 */
    near(sports.powerOf(f, 'jump'), 180.32, 0.01, '满配 SSR 擅长鱼战力不对');
    /* 非擅长项目不吃 1.15，也不吃扶摇词条 */
    near(sports.powerOf(f, 'race'), 112, 0.01, '非擅长项目战力应为 112');
    assert(sports.fitOf(f, 'jump') === 1.15 && sports.fitOf(f, 'race') === 1, '擅长系数不对');
    assert(sports.traitPctOf(f, 'jump') === 40 && sports.traitPctOf(f, 'race') === 0, '词条只该加到对应项目');

    /* 成长：鱼苗按 70% 打底，线性到成鱼 100% */
    var baby = caughtFish(env.state, 'gold_fish', { growth: 0 });
    var adult = caughtFish(env.state, 'gold_fish', { growth: 100 });
    assert(baby.growth < 1, '新鱼苗成长应接近 0');
    near(sports.powerOf(adult, 'race') / sports.powerOf(baby, 'race'),
        1 / cfg.sports.growthFloor, 0.25, '成长 0→100 的倍率应接近 1/0.7');

    /* 进化：金鲤鱼每阶 +6% */
    var e0 = caughtFish(env.state, 'gold_koi', { growth: 100 });
    var e1 = fishLib.create('gold_koi', { growth: 100 });
    e1.evo = 1;
    near(sports.powerOf(e1, 'jump') / sports.powerOf(e0, 'jump'), 1.06, 0.002, '进化一阶应 +6%');
    return '180.32 / 112 / 进化 +6%';
});

/* ---------------- 报名 ---------------- */

test('报名：候选只取仓库、自动推荐三条互不重复且接近最优', function () {
    var env = setup();
    var a = fillRoster(env).a;
    caughtFish(env.state, 'jade', { growth: 100, traits: [{ id: 'sprint', lv: 5 }] });
    caughtFish(env.state, 'gold_dragon', { growth: 100, traits: [{ id: 'grapple', lv: 5 }] });
    /* 缸里的鱼不参与报名 */
    var tankFish = fishLib.create('red_arrow', { growth: 100, traits: [{ id: 'sprint', lv: 5 }] });
    env.state.fish.push(tankFish);

    var list = sports.candidates(env.state);
    assert(list.length === 5, '候选应只列仓库 5 条，实际 ' + list.length);
    list.forEach(function (it) {
        assert(it.fish && it.powers.race > 0 && it.powers.jump > 0 && it.powers.grapple > 0, '每条鱼应有三个项目战力');
        assert(it.fish !== tankFish, '缸里的鱼不应进候选');
    });

    var pick = sports.autoPick(env.state);
    assert(pick && pick.race && pick.jump && pick.grapple, '自动推荐应填满三项');
    assert(pick.race !== pick.jump && pick.race !== pick.grapple && pick.jump !== pick.grapple, '三项不能是同一条鱼');
    var sum = 0;
    ['race', 'jump', 'grapple'].forEach(function (id) {
        sum += sports.powerOf(sports.findCaught(env.state, pick[id]), id);
    });
    /* 最优解：jade 竞速 + gold_koi? 这里没有金鲤；断言推荐总和高于「按直觉硬塞」 */
    assert(sum > 380, '自动推荐应挑出高分阵容，实际总和 ' + sum.toFixed(1));
    assert(sports.validateLineup(env.state, pick).ok, '自动推荐的阵容应通过校验');
    return '候选 ' + list.length + ' · 总和 ' + sum.toFixed(1);
});

test('报名：校验空位 / 重复 / 鱼已不在仓库', function () {
    var env = setup();
    var r = fillRoster(env);
    var s = env.state;

    var v0 = sports.validateLineup(s, { race: r.a.id, jump: r.b.id, grapple: '' });
    assert(!v0.ok && v0.reason === 'empty' && v0.event === 'grapple', '缺项应报 empty/grapple');

    var v1 = sports.validateLineup(s, { race: r.a.id, jump: r.a.id, grapple: r.c.id });
    assert(!v1.ok && v1.reason === 'dup', '同一条鱼上两项应报 dup');

    r.c.tank = 0;
    s.caught.splice(s.caught.indexOf(r.c), 1);
    var v2 = sports.validateLineup(s, { race: r.a.id, jump: r.b.id, grapple: r.c.id });
    assert(!v2.ok && v2.reason === 'gone' && v2.event === 'grapple', '鱼不在仓库应报 gone');

    var made = sports.createMeet(s, { race: r.a.id, jump: r.b.id, grapple: r.c.id });
    assert(!made.ok && made.reason === 'gone', '鱼不在了 createMeet 也应拒绝');
    return 'empty / dup / gone 三态都对';
});

/* ---------------- 竞速 ---------------- */

test('竞速：4 队同场、连点攒 surge 封顶、先到终点拿第 1', function () {
    var env = setup();
    var r = fillRoster(env);
    var made = sports.createMeet(env.state, { race: r.a.id, jump: r.b.id, grapple: r.c.id }, seeded(7));
    assert(made.ok, '应能创建比赛');
    var meet = made.meet;
    var ev = meet.events.race;
    assert(ev.entrants.length === 4, '竞速应有 4 队同场，实际 ' + ev.entrants.length);
    assert(ev.entrants.filter(function (e) { return e.isPlayer; }).length === 1, '应有且只有 1 条玩家鱼');
    ev.entrants.forEach(function (e) {
        assert(e.power > 0 && e.team, '每队应有战力与队名');
    });
    assert(ev.over === false && ev.surge === 0, '开局未结束、无冲刺');

    for (var k = 0; k < 3; k++) sports.raceTap(ev);
    near(ev.surge, 2.4, 0.001, '连点 3 下应到 surge 封顶 2.4');
    assert(ev.taps === 3, 'taps 应计到 3');

    var steps = 0;
    while (!ev.over && steps < 2000) {
        if (steps % 2 === 0) sports.raceTap(ev);
        sports.raceStep(ev, 0.05);
        steps += 1;
    }
    assert(ev.over, '竞速应在时限内结束');
    assert(ev.order.length === 4, '完赛名次应排满 4 队，实际 ' + ev.order.length);
    var ranks = ev.entrants.map(function (e) { return e.rank; }).sort();
    assert(ranks.join(',') === '1,2,3,4', '名次应为 1~4，实际 ' + ranks.join(','));
    assert(ev.playerRank === 1, '玩家满速连点应拿第 1，实际第 ' + ev.playerRank);
    var list = sports.rankingOf(ev);
    assert(list.length === 4 && list[0].rank === 1 && list[0].isPlayer, 'rankingOf 应把玩家排第一');
    return '4 队 · ' + steps + ' 步 · 第 ' + ev.playerRank + ' 名';
});

test('竞速：完全不点会被 NPC 超过，时限兜底也能结赛', function () {
    var env = setup();
    var r = fillRoster(env);
    var ev = sports.createMeet(env.state, { race: r.a.id, jump: r.b.id, grapple: r.c.id }, seeded(11)).meet.events.race;
    var n = 0;
    while (!ev.over && n < 4000) { sports.raceStep(ev, 0.1); n += 1; }
    assert(ev.over, '不操作也应靠时限结束');
    assert(ev.playerRank >= 3, '站着不动应排在第 3/4，实际第 ' + ev.playerRank);
    return '不点 ' + ev.t.toFixed(1) + 's · 第 ' + ev.playerRank + ' 名';
});

/* ---------------- 跳高 ---------------- */

test('跳高：蓄力曲线中心最高、不足与过载都衰减，完美区判定正确', function () {
    var J = cfg.sports.jump;
    var peak = sports.jumpCoef(J.center);
    near(peak, 1 + J.perfectBoost, 1e-6, '最佳区中心应 = 1.12');
    var lowEdge = sports.jumpCoef(J.perfectMin);
    var highEdge = sports.jumpCoef(J.perfectMax);
    assert(peak > lowEdge && peak > highEdge, '中心应高于最佳区边缘');
    near(lowEdge, 1, 1e-6, '最佳区下沿应 = 1');
    near(highEdge, 1, 1e-6, '最佳区上沿应 = 1');
    near(sports.jumpCoef(0), J.lowCoef, 1e-6, '完全不蓄力应 = 0.70');
    near(sports.jumpCoef(J.chargeMax), J.highCoef, 1e-6, '蓄满过载应 = 0.80');
    assert(sports.chargeVerdict(0) === '不足', '0 应为不足');
    assert(sports.chargeVerdict(J.center) === '完美', '中心应为完美');
    assert(sports.chargeVerdict(J.center + 4) === '不错', '偏离中心 4 应是不错');
    assert(sports.chargeVerdict(J.center + 6) === '不错', '最佳区边缘附近也是不错');
    assert(sports.chargeVerdict(100) === '过载', '超过最佳区应为过载');
    return 'peak ' + peak.toFixed(3) + ' · low ' + lowEdge.toFixed(2) + ' · high ' + highEdge.toFixed(2);
});

test('跳高：4 队各 2 跳、玩家按住蓄力松手起跳、2 跳取最高后结赛', function () {
    var env = setup();
    var r = fillRoster(env);
    var ev = sports.createMeet(env.state, { race: r.a.id, jump: r.b.id, grapple: r.c.id }, seeded(21)).meet.events.jump;
    assert(ev.entrants.length === 4, '跳高应有 4 队');
    ev.entrants.forEach(function (e) {
        if (e.isPlayer) {
            assert(e.attempts.length === 0 && e.best === 0, '玩家开局应由自己跳，不该预设成绩');
        } else {
            assert(e.attempts.length === 2, '每队 NPC 都应有 2 次试跳记录，实际 ' + e.attempts.length);
            assert(e.best > 0 && e.best >= e.attempts[0].height && e.best >= e.attempts[1].height, '最高值应取两次中的较大者');
        }
    });
    assert(ev.player.attempts.length === 0 && ev.attemptsLeft === 2, '玩家开局应有 2 次机会');

    /* 第一跳：按住 0.7s（110%/s → 77% 中心）松手 */
    assert(sports.jumpPress(ev) === true, '按下应进入蓄力');
    assert(sports.jumpPress(ev) === false, '蓄力中不能重复按下');
    for (var i = 0; i < 7; i++) sports.jumpStep(ev, 0.1);
    near(ev.charge, 77, 0.01, '0.7s 应蓄到 77%');
    var res = sports.jumpRelease(ev, function () { return 0.5; });
    assert(res && res.verdict === '完美', '77% 松手应为完美，实际 ' + (res && res.verdict));
    near(res.coef, 1.12, 1e-6, '完美系数应为 1.12（rng=0.5 无抖动）');
    near(res.height, ev.player.power * 1.12, 0.01, '高度应 = 战力 × 系数');
    assert(ev.player.attempts.length === 1 && ev.attemptsLeft === 1, '第一跳后剩 1 次');
    assert(ev.flying && !ev.over, '第一跳后进入飞行动画、比赛未结束');
    assert(sports.jumpPress(ev) === false, '飞行中不能起跳');
    assert(sports.jumpRelease(ev) === null, '飞行中松手无效');

    /* 等飞行落地后第二跳：直接不蓄力松手（过低） */
    for (var k = 0; k < 12; k++) sports.jumpStep(ev, 0.1);
    assert(!ev.flying && ev.attemptsLeft === 1, '落地后应可第二跳');
    assert(sports.jumpPress(ev) === true, '第二跳按下');
    var res2 = sports.jumpRelease(ev, function () { return 0.5; });
    assert(res2 && res2.verdict === '不足', '不蓄力松手应为不足');
    assert(ev.attemptsLeft === 0, '两跳用完');
    assert(ev.player.best === res.height, '最高应保留第一跳的完美成绩');
    for (var m = 0; m < 12; m++) sports.jumpStep(ev, 0.1);
    assert(ev.over, '第二跳落地后应结赛');
    var rk = sports.rankingOf(ev);
    assert(rk.length === 4 && rk[0].rank === 1 && rk[3].rank === 4, '名次应排满 1~4');
    return '第 1 跳完美 ' + res.height.toFixed(1) + ' · 最高 ' + ev.player.best.toFixed(1) + ' · 第 ' + ev.playerRank + ' 名';
});

test('跳高：蓄满自动松手（不手动放也会起跳）', function () {
    var env = setup();
    var r = fillRoster(env);
    var ev = sports.createMeet(env.state, { race: r.a.id, jump: r.b.id, grapple: r.c.id }, seeded(5)).meet.events.jump;
    sports.jumpPress(ev);
    for (var i = 0; i < 14; i++) sports.jumpStep(ev, 0.1);
    assert(ev.flying && ev.lastVerdict === '过载', '蓄满应自动释放并判过载，实际 ' + ev.lastVerdict);
    assert(ev.attemptsLeft === 1, '自动释放也应消耗一次机会');
    return '过载自动释放 · 剩 ' + ev.attemptsLeft + ' 次';
});

/* ---------------- 搏斗 ---------------- */

test('搏斗：半决赛胜 → 决赛夺冠（第 1 名）', function () {
    var env = setup();
    var r = fillRoster(env);
    var ev = sports.createMeet(env.state, { race: r.a.id, jump: r.b.id, grapple: r.c.id }, seeded(31)).meet.events.grapple;
    assert(Object.keys(ev.entrants).length === 4, '搏斗应有 4 队');
    assert(ev.round === 'semi' && ev.phase === 'fight', '应从半决赛开打');
    assert(ev.bracket.sf2.winner && ev.bracket.sf1.winner === null, '另一场半决赛由 NPC 预先打出结果');

    var guard = 0;
    while (ev.phase === 'fight' && guard < 400) { sports.grappleTap(ev); sports.grappleStep(ev, 0.03); guard += 1; }
    assert(ev.phase === 'roundEnd' && ev.over === false, '半决赛结束应停在 roundEnd，不直接结赛');
    assert(ev.roundWon === true && ev.bracket.sf1.winner === ev.playerId, '连续点击应赢下半决赛');
    assert(ev.round === 'semi', '等按钮期间 round 仍应停在 semi（界面靠它显示半决赛结果）');
    assert(ev.bracket.final.a === ev.playerId && ev.bracket.final.b === ev.bracket.sf2.winner, '下一轮对阵应已排好');
    assert(sports.grappleBeginNext(ev) === true && ev.phase === 'fight' && ev.rope === 0 && ev.t === 0,
        '按钮应开启下一轮并重置绳子与计时');
    assert(ev.round === 'final' && ev.opponentId === ev.bracket.sf2.winner, '赢家应进入决赛对阵另一场胜者');

    guard = 0;
    while (!ev.over && guard < 400) {
        if (ev.phase === 'roundEnd') sports.grappleBeginNext(ev);
        sports.grappleTap(ev);
        sports.grappleStep(ev, 0.03);
        guard += 1;
    }
    assert(ev.over && ev.phase === 'done', '决赛结束应结赛');
    assert(ev.playerRank === 1 && ev.championId === ev.playerId, '应夺冠');
    assert(ev.thirdId && ev.runnerUpId, '季军赛与亚军都应有归属');
    var rk = sports.rankingOf(ev);
    assert(rk.length === 4 && rk[0].rank === 1 && rk[0].isPlayer && rk[3].rank === 4, '名次应排满 1~4');
    return '半决赛胜 → 决赛胜 · 冠军';
});

test('搏斗：半决赛负 → 季军赛胜（第 3 名）', function () {
    var env = setup();
    var r = fillRoster(env);
    var ev = sports.createMeet(env.state, { race: r.a.id, jump: r.b.id, grapple: r.c.id }, seeded(32)).meet.events.grapple;

    /* 一下不点，等对手把绳子拉过去 */
    var guard = 0;
    while (ev.phase === 'fight' && guard < 400) { sports.grappleStep(ev, 0.05); guard += 1; }
    assert(ev.phase === 'roundEnd' && ev.roundWon === false, '不操作应输掉半决赛');
    assert(ev.over === false && ev.playerRank === 0 && ev.round === 'semi', '半决赛后还没定名次，round 也不该提前切走');
    assert(ev.bracket.third.a === ev.playerId && ev.bracket.third.b === ev.bracket.sf2.loser, '败者组对阵应已排好');
    assert(sports.grappleBeginNext(ev) === true, '按钮应进入季军赛');
    assert(ev.round === 'third' && ev.opponentId === ev.bracket.sf2.loser, '败者应进季军赛对阵另一场败者');

    guard = 0;
    while (!ev.over && guard < 400) { sports.grappleTap(ev); sports.grappleStep(ev, 0.03); guard += 1; }
    assert(ev.over && ev.playerRank === 3 && ev.thirdId === ev.playerId, '季军赛获胜应为第 3 名，实际 ' + ev.playerRank);
    assert(ev.championId && ev.championId !== ev.playerId, '冠军应由 NPC 决赛打出');
    assert(ev.fourthId && ev.thirdId !== ev.fourthId, '季军与第四应是两队');
    return '半决赛负 → 季军赛胜 · 第 3 名';
});

/* ---------------- 积分 / 奖牌 / 结算 ---------------- */

test('积分与奖牌阈值：12/10 金、9/7 银、6/3 铜，总积分 = 三项名次分之和', function () {
    function meetWith(ranks) {
        return {
            order: ['race', 'jump', 'grapple'],
            events: {
                race: { over: true, playerRank: ranks[0] },
                jump: { over: true, playerRank: ranks[1] },
                grapple: { over: true, playerRank: ranks[2] }
            }
        };
    }
    assert(sports.meetScore(meetWith([1, 1, 1])) === 12, '三项第 1 应 12 分');
    assert(sports.meetScore(meetWith([1, 2, 3])) === 9, '4+3+2 应 9 分');
    assert(sports.meetScore(meetWith([4, 4, 4])) === 3, '三项第 4 应 3 分');
    assert(sports.rewardTier(12).key === 'gold' && sports.rewardTier(10).key === 'gold', '10 分及以上金牌');
    assert(sports.rewardTier(9).key === 'silver' && sports.rewardTier(7).key === 'silver', '7~9 分银牌');
    assert(sports.rewardTier(6).key === 'bronze' && sports.rewardTier(3).key === 'bronze', '3~6 分铜牌');
    var g = sports.rewardTier(10);
    assert(g.coins === 6666 && g.bait === 2 && g.oyster === 1, '金牌奖励不对：' + JSON.stringify(g));
    var s = sports.rewardTier(8);
    assert(s.coins === 3888 && s.bait === 1 && s.oyster === 0, '银牌奖励不对：' + JSON.stringify(s));
    var b = sports.rewardTier(3);
    assert(b.coins === 1888 && b.bait === 1, '铜牌奖励不对：' + JSON.stringify(b));
    return '金 ' + g.coins + ' / 银 ' + s.coins + ' / 铜 ' + b.coins;
});

test('结算：发鱼币鱼饵珍珠贝、记奖牌与最佳、只能结一次、未完赛不能结', function () {
    var env = setup();
    var s = env.state;
    s.sports = { day: 0, count: 2, best: 7, total: 2, medals: { gold: 0, silver: 1, bronze: 1 } };
    var c0 = s.coins.fish;
    var b0 = s.bag.bait;
    var o0 = s.bag.oyster;

    var notOver = {
        order: ['race', 'jump', 'grapple'],
        events: {
            race: { over: true, playerRank: 1 },
            jump: { over: true, playerRank: 1 },
            grapple: { over: false, playerRank: 4 }
        },
        settled: false
    };
    assert(sports.settle(s, notOver, 1700000000000) === null, '还有项目没打完不该结算');
    assert(s.coins.fish === c0 && s.sports.count === 2, '未结算不该改钱或次数');

    var meet = {
        order: ['race', 'jump', 'grapple'],
        events: {
            race: { over: true, playerRank: 1 },
            jump: { over: true, playerRank: 1 },
            grapple: { over: true, playerRank: 2 }
        },
        settled: false
    };
    var res = sports.settle(s, meet, 1700000000000);
    assert(res && res.score === 11 && res.tier.key === 'gold', '11 分应为金牌，实际 ' + (res && res.score));
    assert(s.coins.fish === c0 + 6666, '应发 6666 鱼币，实际 ' + (s.coins.fish - c0));
    assert(s.bag.bait === b0 + 2 && s.bag.oyster === o0 + 1, '应发 2 鱼饵 + 1 珍珠贝');
    assert(s.sports.medals.gold === 1 && s.sports.medals.silver === 1, '奖牌应累加');
    assert(s.sports.best === 11 && s.sports.total === 3, '最佳与总场次应更新');
    assert(meet.settled === true && meet.score === 11 && meet.reward.key === 'gold', 'meet 上应记结算结果');

    assert(sports.settle(s, meet, 1700000000000) === null, '同一场不能结第二次');
    assert(s.coins.fish === c0 + 6666, '重复结算不该再发钱');
    return '11 分金牌 · +6666 币 +2 饵 +1 贝';
});

/* ---------------- 每日次数 ---------------- */

test('每日：同一天次数递减到 0 为止，跨天自动重置', function () {
    var env = setup();
    var s = env.state;
    var day1 = new Date(2026, 11, 15, 10, 0, 0).getTime();
    var day2 = new Date(2026, 11, 16, 0, 1, 0).getTime();

    assert(sports.attemptsLeft(s, day1) === 5, '新的一天应有 5 次');
    for (var i = 0; i < 5; i++) assert(sports.consumeAttempt(s, day1) === true, '第 ' + (i + 1) + ' 次应能扣');
    assert(sports.attemptsLeft(s, day1) === 0, '扣完应为 0');
    assert(sports.consumeAttempt(s, day1) === false, '次数用完不能再扣');
    assert(s.sports.count === 5, 'count 应为 5');

    assert(sports.attemptsLeft(s, day2) === 5, '跨天应重置成 5 次');
    assert(s.sports.count === 0, '跨天后 count 应清零');
    assert(s.sports.day === sports.dayKey(day2), 'day 应更新为当天');
    return '5 次/天 · 跨天清零';
});

/* ---------------- 存档 ---------------- */

test('存档：state.create 带默认 sports，v10 往返保留，v9 老档补默认', function () {
    var s = stateModule.create();
    assert(s.sports && s.sports.count === 0 && s.sports.best === 0 &&
        s.sports.medals && s.sports.medals.gold === 0, '新档应有默认 sports');

    s.sports = { day: 20261215, count: 3, best: 11, total: 7, medals: { gold: 2, silver: 1, bronze: 4 } };
    var raw = save.serialize(s);
    assert(raw.v === cfg.saveVersion && raw.sports && raw.sports.best === 11, '序列化应写出 sports');
    var back = save.adopt(raw);
    assert(back && back.sports.best === 11 && back.sports.medals.bronze === 4 &&
        back.sports.count === 3, 'v10 往返后 sports 应保留');

    /* v9 老档没有 sports 字段 */
    var old = save.serialize(s);
    old.v = 9;
    delete old.sports;
    var mig = save.adopt(old);
    assert(mig, 'v9 老档应能读出来');
    assert(mig.sports && mig.sports.count === 0 && mig.sports.best === 0, 'v9 老档应补默认 sports');
    return 'v' + cfg.saveVersion + ' 往返 OK · v9 补默认 OK';
});

/* ---------------- 渲染 ---------------- */

test('渲染：报名 / 竞速 / 跳高 / 搏斗 / 单项结算 / 总成绩 各画一帧不报错', function () {
    var env = setup();
    var r = fillRoster(env);
    touch.openSports(env);
    var sp = session.sports;
    assert(sp && sp.open && sp.phase === 'lineup', 'openSports 应进入报名页');
    sp.pick = { race: r.a.id, jump: r.b.id, grapple: r.c.id };
    sp.eventIdx = 1;
    sportsRender.draw(sharedCtx, env.state, session);

    /* 空仓库态也画一帧 */
    var saved = env.state.caught;
    env.state.caught = [];
    sp.pick = { race: '', jump: '', grapple: '' };
    sportsRender.draw(sharedCtx, env.state, session);
    env.state.caught = saved;
    sp.pick = { race: r.a.id, jump: r.b.id, grapple: r.c.id };

    var made = sports.createMeet(env.state, sp.pick, seeded(41));
    assert(made.ok, '应能创建比赛');
    sp.meet = made.meet;

    sp.phase = 'race'; sportsRender.draw(sharedCtx, env.state, session);
    sp.phase = 'jump'; sportsRender.draw(sharedCtx, env.state, session);
    sp.phase = 'grapple'; sportsRender.draw(sharedCtx, env.state, session);

    /* 把三项都打完 → 单项结算 / 总成绩 */
    var evs = made.meet.events;
    var n = 0;
    while (!evs.race.over && n < 2000) { sports.raceTap(evs.race); sports.raceStep(evs.race, 0.05); n += 1; }
    var j = evs.jump;
    for (var a = 0; a < 2; a++) {
        sports.jumpPress(j);
        for (var c = 0; c < 7; c++) sports.jumpStep(j, 0.1);
        sports.jumpRelease(j, function () { return 0.5; });
        for (var f = 0; f < 12; f++) sports.jumpStep(j, 0.1);
    }
    var g = evs.grapple;
    var guard = 0;
    while (!g.over && guard < 200) {
        if (g.phase === 'roundEnd') sports.grappleBeginNext(g);
        sports.grappleTap(g);
        sports.grappleStep(g, 0.04);
        guard += 1;
    }
    assert(evs.race.over && evs.jump.over && evs.grapple.over, '三项都应打完');
    sp.idx = 0; sp.phase = 'eventEnd';
    sportsRender.draw(sharedCtx, env.state, session);
    sp.idx = 1; sportsRender.draw(sharedCtx, env.state, session);
    sp.idx = 2; sportsRender.draw(sharedCtx, env.state, session);

    sports.settle(env.state, made.meet, Date.now());
    sp.phase = 'meetEnd';
    sportsRender.draw(sharedCtx, env.state, session);
    sp.idx = 0; /* me.drawEventEnd 用 sp.idx 取项目 */
    return '6 个阶段各画一帧';
});

test('布局：报名页各区不重叠、鱼格落在屏幕内、底部按钮在安全区内', function () {
    var W = C.W, H = C.H;
    var ev0 = L.sportsEventCardRect(0);
    var ev2 = L.sportsEventCardRect(2);
    var prev = L.sportsPickerPrevRect();
    assert(ev2.y + ev2.h < prev.y, '第 3 个项目卡应在选鱼行上方');
    var first = L.sportsPickCellRect(0);
    var last = L.sportsPickCellRect(L.SP_PER_PAGE - 1);
    assert(first.x >= 14 && first.y > prev.y + prev.h, '第一格应在选鱼行下面');
    assert(last.y + last.h <= L.sportsHintRect().y, '最后一格应在提示卡上方');
    var hint = L.sportsHintRect();
    var auto = L.sportsAutoBtnRect();
    var start = L.sportsStartBtnRect();
    assert(hint.y + hint.h <= auto.y, '提示卡应在底部按钮上方');
    assert(auto.x + auto.w < start.x && start.x + start.w <= W - 12, '两颗按钮应并排且不出屏');
    assert(auto.y + auto.h <= H, '按钮应在屏幕内');
    var close = L.sportsCloseRect();
    assert(close.x + close.w <= W, '关闭键不应出屏');
    return '每页 ' + L.SP_PER_PAGE + ' 格（' + L.SP_COLS + '×' + L.SP_GRID_ROWS + '）';
});

/* ---------------- 触摸流程 ---------------- */

test('触摸：鱼塘页点「小鱼运动会」打开报名页，自动推荐 → 开始扣次数进入竞速', function () {
    var env = setup();
    fillRoster(env);
    session.sheetOpen = true;
    session.sheetTab = 3;
    session.sheetEase = 1;

    var pr = L.pondSportRect(session.sheetEase);
    touch.tap(centerX(pr), centerY(pr), env);
    assert(session.sports && session.sports.open === true, '点鱼塘运动会按钮应打开浮层');
    assert(session.sports.phase === 'lineup', '应先到报名页');
    assert(sports.attemptsLeft(env.state, Date.now()) === 5, '打开浮层不该扣次数');

    /* 没选鱼点开始：应提示、不开赛、不扣次数 */
    var sr = L.sportsStartBtnRect();
    touch.tap(centerX(sr), centerY(sr), env);
    assert(session.sports.phase === 'lineup', '没选齐鱼不该开赛');
    assert(sports.attemptsLeft(env.state, Date.now()) === 5, '没开赛不该扣次数');

    /* 自动推荐 → 三项都有人 */
    var ar = L.sportsAutoBtnRect();
    touch.tap(centerX(ar), centerY(ar), env);
    var pick = session.sports.pick;
    assert(pick.race && pick.jump && pick.grapple, '自动推荐应填满三项');
    assert(pick.race !== pick.jump && pick.race !== pick.grapple && pick.jump !== pick.grapple, '三条鱼应互不重复');

    /* 开始 */
    touch.tap(centerX(sr), centerY(sr), env);
    assert(session.sports.phase === 'race', '应进入竞速，实际 ' + session.sports.phase);
    assert(session.sports.meet && session.sports.meet.events.race, '应已生成比赛');
    assert(sports.attemptsLeft(env.state, Date.now()) === 4, '开赛应扣 1 次，剩 ' + sports.attemptsLeft(env.state, Date.now()));

    /* 连点屏幕攒冲刺 */
    for (var i = 0; i < 4; i++) touch.tap(195, 420, env);
    var rev = session.sports.meet.events.race;
    assert(rev.taps === 4 && rev.surge > 1.5, '点屏幕应攒冲刺，taps=' + rev.taps);
    return '报名 → 开赛扣次数 → 竞速连点 OK';
});

test('触摸：跳高按住屏幕蓄力、松手起跳，飞行动画点一下跳过', function () {
    var env = setup();
    var r = fillRoster(env);
    touch.openSports(env);
    session.sports.pick = { race: r.a.id, jump: r.b.id, grapple: r.c.id };
    session.sports.meet = sports.createMeet(env.state, session.sports.pick, seeded(51)).meet;
    session.sports.phase = 'jump';
    var ev = session.sports.meet.events.jump;

    /* 按住 → 蓄力 */
    touch.press(195, 420, env);
    assert(ev.holding === true, '按下应进入蓄力');
    for (var i = 0; i < 7; i++) touch.step(env, 0.1);
    near(ev.charge, 77, 0.01, '按住 0.7s 应蓄到 77%');

    /* 松手：返回 true 吞掉点击，同时起跳 */
    var consumed = touch.release(env);
    assert(consumed === true, '松手起跳应吞掉本次点击');
    assert(ev.flying && ev.player.attempts.length === 1, '松手应立即起跳');
    assert(ev.lastVerdict === '完美', '77% 应为完美，实际 ' + ev.lastVerdict);

    /* 飞行中点一下 → 跳过动画（剩 1 次机会时仍可第二跳） */
    touch.tap(195, 420, env);
    assert(ev.flyT === 999, '飞行中点击应快进动画');
    touch.step(env, 0.05);
    assert(!ev.flying && ev.attemptsLeft === 1, '快进后应落地并剩 1 次机会');

    /* 按到关闭键上不该蓄力（让点击正常关闭） */
    var cr = L.sportsCloseRect();
    touch.press(centerX(cr), centerY(cr), env);
    assert(ev.holding === false, '按在关闭键上不应蓄力');
    assert(touch.release(env) === false, '没蓄力时松手不吞点击');
    return '蓄力 77% 完美 · 跳过动画 · 关闭键不误蓄';
});

test('触摸：三项打完后自动结算发奖，总成绩页可「再来一场 / 返回鱼塘」', function () {
    var env = setup();
    var r = fillRoster(env);
    var s = env.state;
    var c0 = s.coins.fish;
    touch.openSports(env);
    session.sports.pick = { race: r.a.id, jump: r.b.id, grapple: r.c.id };

    var sr = L.sportsStartBtnRect();
    touch.tap(centerX(sr), centerY(sr), env);
    assert(session.sports.phase === 'race', '应进入竞速');
    var me = session.sports.meet;
    var rev = me.events.race;

    /* 竞速：边点边推进，直到结束 */
    var n = 0;
    while (!rev.over && n < 1000) { touch.tap(195, 420, env); touch.step(env, 0.05); n += 1; }
    assert(rev.over, '竞速应结束');
    assert(rev.playerRank === 1, '满速连点应拿第 1');
    /* 结果停留 → 自动切到单项结算 */
    for (var w = 0; w < 40 && session.sports.phase === 'race'; w++) touch.step(env, 0.05);
    assert(session.sports.phase === 'eventEnd' && session.sports.idx === 0, '竞速后应到第 1 项成绩卡');

    var eb = L.sportsEventEndBtnRect();
    touch.tap(centerX(eb), centerY(eb), env);
    assert(session.sports.phase === 'jump' && session.sports.idx === 1, '下一项应进跳高');

    /* 跳高：两跳都用「按住 0.7s 松手」拿完美 */
    var jev = me.events.jump;
    for (var a = 0; a < 2; a++) {
        touch.press(195, 420, env);
        for (var c = 0; c < 7; c++) touch.step(env, 0.1);
        touch.release(env);
        for (var f = 0; f < 40 && jev.flying; f++) touch.step(env, 0.05);
    }
    assert(jev.attemptsLeft === 0, '两跳应全部用完');
    for (var w2 = 0; w2 < 40 && session.sports.phase === 'jump'; w2++) touch.step(env, 0.05);
    assert(jev.over && session.sports.phase === 'eventEnd' && session.sports.idx === 1, '跳高后应到第 2 项成绩卡');

    touch.tap(centerX(eb), centerY(eb), env);
    assert(session.sports.phase === 'grapple' && session.sports.idx === 2, '下一项应进搏斗');

    /* 搏斗：连续点击推进（半决赛 → 按钮 → 决赛） */
    var gev = me.events.grapple;
    var guard = 0;
    while (!gev.over && guard < 1200) {
        touch.tap(195, 420, env);
        touch.step(env, 0.04);
        guard += 1;
    }
    assert(gev.over && gev.playerRank === 1, '连续点击应夺冠，实际第 ' + gev.playerRank + ' 名');
    for (var w3 = 0; w3 < 40 && session.sports.phase === 'grapple'; w3++) touch.step(env, 0.05);
    assert(session.sports.phase === 'eventEnd' && session.sports.idx === 2, '搏斗后应到第 3 项成绩卡');

    /* 三项打完：点「查看总成绩」触发结算 */
    touch.tap(centerX(eb), centerY(eb), env);
    assert(session.sports.phase === 'meetEnd', '应进总成绩页，实际 ' + session.sports.phase);
    assert(me.settled === true, '应已结算');
    /* 跳跃名次受 NPC 随机系数影响，按实际积分核对发奖 */
    var score = sports.meetScore(me);
    var tier = sports.rewardTier(score);
    assert(score >= 9 && score <= 12, '竞速/搏斗都拿第 1，总分应 9~12，实际 ' + score);
    assert(me.reward.key === tier.key && me.score === score, 'meet 上应记结算结果');
    assert(s.coins.fish === c0 + tier.coins, '应发 ' + tier.key + ' 奖励 ' + tier.coins + '，实际 +' + (s.coins.fish - c0));
    assert(s.bag.bait === 3 + tier.bait && s.bag.oyster === tier.oyster, '鱼饵/珍珠贝奖励不对');
    assert(s.sports.total === 1 && s.sports.best === score && s.sports.medals[tier.key] === 1, 'sports 统计应更新');
    assert(sports.attemptsLeft(s, Date.now()) === 4, '今日剩 4 次');

    /* 再来一场：回报名页并保留阵容，再开再扣一次 */
    var b0 = L.sportsMeetEndBtnRect(0);
    touch.tap(centerX(b0), centerY(b0), env);
    assert(session.sports.phase === 'lineup' && session.sports.meet === null, '应回报名页');
    assert(session.sports.pick.race === r.a.id && session.sports.pick.jump === r.b.id, '上次阵容应保留');
    touch.tap(centerX(sr), centerY(sr), env);
    assert(session.sports.phase === 'race' && sports.attemptsLeft(s, Date.now()) === 3, '再开一场应扣到剩 3 次');

    /* 中途关掉浮层 */
    var cr = L.sportsCloseRect();
    touch.tap(centerX(cr), centerY(cr), env);
    assert(session.sports === null, '点关闭键应关掉浮层');
    return '三项打完 ' + score + ' 分' + tier.name + ' +' + tier.coins + ' · 再来一场 · 关闭 OK';
});

test('触摸：切鱼互换 / 点已选中的鱼换下 / 次数用完不能开始', function () {
    var env = setup();
    var r = fillRoster(env);
    caughtFish(env.state, 'jade');
    touch.openSports(env);
    var sp = session.sports;

    /* 当前项目是第 0 项（竞速）：点第 1 格（gold_fish）指派 */
    var evId = sports.eventIds()[sp.eventIdx];
    var list = sports.candidates(env.state);
    var idxA = -1;
    var i;
    for (i = 0; i < list.length; i++) if (list[i].id === r.a.id) idxA = i;
    var cell = L.sportsPickCellRect(idxA % L.SP_PER_PAGE);
    touch.tap(centerX(cell), centerY(cell), env);
    assert(sp.pick[evId] === r.a.id, '点鱼格应指派到当前项目');

    /* 切到跳高项目，把同一条鱼点过去：两项应互换（竞速项目变空） */
    var ec = L.sportsEventCardRect(1);
    touch.tap(centerX(ec), centerY(ec), env);
    assert(sp.eventIdx === 1, '点项目卡应切到跳高');
    touch.tap(centerX(cell), centerY(cell), env);
    assert(sp.pick.jump === r.a.id && sp.pick.race === '', '同一条鱼换项目应与当前项目互换');

    /* 再点一次同一条：换下 */
    touch.tap(centerX(cell), centerY(cell), env);
    assert(sp.pick.jump === '', '再点已选中的鱼应换下');

    /* 次数用完：点开始不扣次数、不开赛 */
    env.state.sports.count = sports.DAILY_LIMIT;
    sp.pick = { race: r.a.id, jump: r.b.id, grapple: r.c.id };
    var sr = L.sportsStartBtnRect();
    touch.tap(centerX(sr), centerY(sr), env);
    assert(sp.phase === 'lineup', '次数用完不该开赛');
    assert(env.state.sports.count === sports.DAILY_LIMIT, '次数不应超过上限');
    return '指派 / 互换 / 换下 / 次数用完 都对';
});

/* ---------------- 汇总 ---------------- */
console.log('');
console.log('小鱼运动会专项测试（0.30.0）');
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
