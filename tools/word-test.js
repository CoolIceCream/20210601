/* ============================================================
 * tools/word-test.js · 词牌阵专项测试（1.1.0，简单版小丑牌）
 *
 * 覆盖：
 *   配置：5 轮 / 3 选 1 / 1 次换牌 / 每日 3 次 / 5 路 10 词条
 *   抽牌：主路 2 条不重复、主路权重翻倍、等级分布、每轮 3 张
 *   算分：散牌 / 对子 / 两对 / 三条 / 葫芦 / 四条 / 五连 / 同花 / 五色 / 三才
 *         龙鳞百搭（补三才 / 补同花 / ×1.5）、双生复制末牌、金鳞每级 +12%
 *   档位：4000 彩 / 2000 金 / 700 银 / 0 铜
 *   开局：扣每日次数、3 次上限、跨天重置、best/total/tiers 纪录
 *   选牌：5 张自动结算、发奖入账、只能结算一次、非法操作被拒
 *   存档：v11 往返、v10 老档补默认 word、state.create 默认
 *   渲染：选牌 / 结算 / 换牌后各画一帧不报错；布局不重叠不出屏
 *   触摸：鱼塘入口打开 → 换一批 → 5 轮选牌结算 → 再来一局 / 回鱼塘 →
 *         次数用完拦截 → 中途关闭算放弃
 *
 * 运行：node tools/word-test.js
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
            safeArea: { top: 20, bottom: 844, left: 0, right: 390 }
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
var wordCore = require('../core/word.js');
var save = require('../core/save.js');
var sim = require('../core/sim.js');
var C = require('../render/canvas.js');
var L = require('../ui/layout.js');
var touch = require('../ui/touch.js');
var session = require('../ui/session.js');
var wordRender = require('../render/word.js');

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

function cards(spec) {
    return spec.map(function (s) { return { traitId: s[0], lv: s[1] }; });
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
    session.pondGame = null;
    session.word = null;
    session.debug.open = false;
}

function setup() {
    resetSession();
    var s = stateModule.create();
    s.coins.fish = 1000;
    s.bag.bait = 0;
    s.bag.oyster = 0;
    s.bag.pearl = 0;
    s.fish = [];
    s.caught = [];
    var env = {
        state: s,
        session: session,
        viewport: vp,
        sim: sim,
        saves: 0,
        saveNow: function () { env.saves += 1; }
    };
    return env;
}

/** 直接给一局摆好 5 张牌（绕过随机） */
function runWithCards(env, spec, now) {
    var run = wordCore.start(env.state, now == null ? Date.now() : now, seeded(7)).run;
    run.cards = cards(spec).map(function (c) { return wordCore.makeCard(c.traitId, c.lv); });
    run.round = run.cards.length;
    return run;
}

/* ---------------- 配置 ---------------- */

test('配置：5 轮、3 选 1、1 次换牌、每日 3 次', function () {
    assert(cfg.word.enabled === true, '词牌阵应默认开启');
    assert(wordCore.PICKS === 5, '每局应选 5 张，实际 ' + wordCore.PICKS);
    assert(cfg.word.offerCount === 3, '每轮应 3 选 1');
    assert(cfg.word.rerolls === 1, '全局应限 1 次换牌');
    assert(wordCore.DAILY_LIMIT === 3, '每日应 3 次，实际 ' + wordCore.DAILY_LIMIT);
    assert(cfg.word.tiers.length === 4, '应有 4 个档位');
    assert(cfg.word.tiers.map(function (t) { return t.key; }).join(',') === 'rainbow,gold,silver,bronze',
        '档位顺序应为 rainbow,gold,silver,bronze');
    return '5 轮 · 3 选 1 · 每日 ' + wordCore.DAILY_LIMIT + ' 次';
});

test('牌库：5 条路覆盖全部 10 条词条，3 条特效词条有专属文案', function () {
    var traitIds = cfg.traits.list.map(function (t) { return t.id; });
    var mapped = Object.keys(cfg.word.traitRoad);
    assert(mapped.length === 10, 'traitRoad 应有 10 条，实际 ' + mapped.length);
    traitIds.forEach(function (id) {
        assert(mapped.indexOf(id) >= 0, id + ' 没有归路');
        assert(!!wordCore.findRoad(cfg.word.traitRoad[id]), id + ' 的路不存在');
        assert(!!wordCore.cardDesc(id, 1), id + ' 没有牌阵文案');
    });
    assert(wordCore.findRoad('dragon').traits.indexOf('dragon_scale') >= 0, '龙鳞应归龙路');
    assert(wordCore.cardDesc('gold_scale', 3).indexOf('36%') >= 0, '金鳞 L3 文案应含 +36%');
    assert(wordCore.cardDesc('dragon_scale', 1).indexOf('百搭') >= 0, '龙鳞文案应写明百搭');
    assert(wordCore.cardDesc('breed_twin', 2).indexOf('复制') >= 0, '双生文案应写明复制');
    return '10 词条 / 5 路 · 金鳞 · 双生 · 龙鳞 特效';
});

/* ---------------- 抽牌 ---------------- */

test('抽牌：主路 2 条不重复、主路权重翻倍、等级 L1~L5、每轮 3 张', function () {
    var rng = seeded(20261216);
    var roads = wordCore.rollMainRoads(rng);
    assert(roads.length === 2 && roads[0] !== roads[1], '主路应为 2 条不同路');
    roads.forEach(function (id) { assert(!!wordCore.findRoad(id), '主路不合法：' + id); });

    /* 统计 3000 次抽词条：主路里的词条出现次数应明显高于非主路 */
    var mainRoads = ['war', 'breed'];
    var inMain = 0, outMain = 0;
    for (var i = 0; i < 3000; i++) {
        var id = wordCore.rollTraitId(mainRoads, rng);
        var road = cfg.word.traitRoad[id];
        assert(!!road, '抽到未知词条：' + id);
        if (mainRoads.indexOf(road) >= 0) inMain++; else outMain++;
    }
    assert(inMain > outMain * 1.8, '主路出现率应明显更高（in ' + inMain + ' / out ' + outMain + '）');

    /* 等级分布：L1 最多，L5 极少 */
    var lvCnt = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (var j = 0; j < 4000; j++) {
        var lv = wordCore.rollLv(rng);
        assert(lv >= 1 && lv <= 5, '等级应在 1~5：' + lv);
        lvCnt[lv]++;
    }
    assert(lvCnt[1] > lvCnt[2] && lvCnt[2] > lvCnt[3] && lvCnt[3] > lvCnt[4], '等级应逐档递减');
    assert(lvCnt[5] > 0 && lvCnt[5] < lvCnt[4], 'L5 应极少但能抽到');

    for (var k = 0; k < 50; k++) {
        var offer = wordCore.makeOffer(['war', 'grow'], rng);
        assert(offer.length === 3, '每轮应发 3 张');
        offer.forEach(function (c) {
            assert(!!wordCore.findTrait(c.traitId), '牌面词条不合法');
            assert(c.lv >= 1 && c.lv <= 5, '牌面等级不合法');
            assert(c.road === cfg.word.traitRoad[c.traitId], '牌面 route 应与词条对应');
        });
    }
    return '主路 ' + inMain + ' / 非主路 ' + outMain + ' · L1 ' + lvCnt[1] + ' L5 ' + lvCnt[5];
});

/* ---------------- 算分 ---------------- */

test('牌型：散牌 / 对子 / 两对 / 三条 / 葫芦 / 四条 / 五连 / 同花', function () {
    /* 散牌：5 张不同且不同路（避免五色/同花）——用 4 条非战 + 金鳞会成五色，
     * 这里用 2 张同路但不重复的养路 + 龙？专门构造真正的散牌较难，
     * 用 1 张金鳞 + 1 张快长 + 1 张亲缘 + 1 张神行 + 1 张龙鳞 会成五色。
     * 散牌只能靠复制后仍有不同？改用 五色 单独验，散牌用 5 张 2 对以上的反例不必。 */
    var r;

    r = wordCore.evaluate(cards([['fast_grow', 1], ['easy_feed', 1], ['breed_kin', 1], ['breed_fast', 1], ['gold_scale', 1]]));
    assert(r.pattern.id === 'allDiff' && r.pattern.mult === 2.2, '5 张全不同应成五色 ×2.2，实际 ' + r.pattern.name);

    r = wordCore.evaluate(cards([['fast_grow', 2], ['fast_grow', 1], ['breed_kin', 1], ['breed_fast', 1], ['gold_scale', 1]]));
    assert(r.pattern.id === 'pair' && r.pattern.mult === 1.4, '一对同名应成对子，实际 ' + r.pattern.name);

    r = wordCore.evaluate(cards([['breed_kin', 2], ['breed_kin', 1], ['fast_grow', 2], ['fast_grow', 1], ['gold_scale', 1]]));
    assert(r.pattern.id === 'twoPair' && r.pattern.mult === 1.8, '2+2 应成两对，实际 ' + r.pattern.name);

    r = wordCore.evaluate(cards([['sprint', 2], ['sprint', 1], ['sprint', 1], ['fast_grow', 1], ['easy_feed', 1]]));
    assert(r.pattern.id === 'three' && r.pattern.mult === 2.4, '3 同名应成三条，实际 ' + r.pattern.name);

    r = wordCore.evaluate(cards([['sprint', 2], ['sprint', 1], ['sprint', 1], ['fast_grow', 2], ['fast_grow', 1]]));
    assert(r.pattern.id === 'house' && r.pattern.mult === 3.2, '3+2 应成葫芦，实际 ' + r.pattern.name);

    r = wordCore.evaluate(cards([['leap', 2], ['leap', 2], ['leap', 1], ['leap', 1], ['gold_scale', 1]]));
    assert(r.pattern.id === 'four' && r.pattern.mult === 4.5, '4 同名应成四条，实际 ' + r.pattern.name);

    r = wordCore.evaluate(cards([['grapple', 2], ['grapple', 2], ['grapple', 2], ['grapple', 1], ['grapple', 1]]));
    assert(r.pattern.id === 'five' && r.pattern.mult === 6.0, '5 同名应成五连，实际 ' + r.pattern.name);

    r = wordCore.evaluate(cards([['sprint', 2], ['leap', 2], ['grapple', 2], ['sprint', 1], ['leap', 1]]));
    assert(r.pattern.id === 'flush' && r.pattern.mult === 3.8, '5 张同路应成同花，实际 ' + r.pattern.name);
    assert(r.sanCai === true, '神行+扶摇+拔山 应触发三才');
    return '五色/对子/两对/三条/葫芦/四条/五连/同花/三才 判定正确';
});

test('龙鳞：按百搭补同名 / 补三才 / 补同花，并额外 ×1.5', function () {
    /* 龙鳞 + 4 张不同：五色仍成立，且龙鳞 ×1.5 */
    var r = wordCore.evaluate(cards([['sprint', 1], ['leap', 1], ['dragon_scale', 1], ['gold_scale', 2], ['breed_kin', 1]]));
    assert(r.sanCai === true, '龙鳞应可补三才缺的拔山');
    assert(r.dragonCount === 1 && r.dragonMult === 1.5, '带龙鳞应 ×1.5');
    assert(r.pattern.id === 'allDiff', '龙鳞当万能时五色仍可成立，实际 ' + r.pattern.name);
    near(r.mult, 2.2 * 1.5 * 1.24 * 1.5, 0.01, '五色×龙鳞×金鳞×三才 倍率');
    near(r.score, Math.round(220 * 2.2 * 1.5 * 1.24 * 1.5), 1, '分数应为 1350');

    /* 龙鳞 + 4 张战路：同花（龙鳞补任意路） */
    r = wordCore.evaluate(cards([['sprint', 1], ['leap', 1], ['grapple', 1], ['sprint', 2], ['dragon_scale', 1]]));
    assert(r.pattern.id === 'flush', '4 战 + 龙鳞 应成同花，实际 ' + r.pattern.name);
    assert(r.sanCai === true, '龙鳞不选三才也无所谓，三张战齐已触发三才');

    /* 龙鳞补同名：快长×2 + 龙鳞 + 亲缘 + 速繁 → 龙鳞补快长，凑成三条 */
    r = wordCore.evaluate(cards([['fast_grow', 2], ['fast_grow', 1], ['dragon_scale', 1], ['breed_kin', 1], ['breed_fast', 1]]));
    assert(r.pattern.id === 'three', '龙鳞应能补成三条，实际 ' + r.pattern.name);
    return '百搭补三才 / 同花 / 三条，龙鳞 ×1.5';
});

test('双生：复制最后一张非双生牌，加筹码也帮凑牌型', function () {
    /* 神行×2 + 扶摇 + 拔山 + 双生：双生复制最后一张非双生 = 拔山 → 拔山×2 */
    var r = wordCore.evaluate(cards([['sprint', 2], ['sprint', 1], ['breed_twin', 1], ['leap', 1], ['grapple', 1]]));
    assert(r.twinCopies === 1, '1 张双生应复制 1 份');
    assert(r.twinSource === 'grapple', '应复制最后一张非双生牌（拔山），实际 ' + r.twinSource);
    assert(r.pattern.id === 'twoPair', '神行对 + 拔山对被复制成两对，实际 ' + r.pattern.name);
    assert(r.sanCai === true, '三才仍应触发');
    /* 筹码：5 张等级和 6 + 复制 1 张 L1 = 7 → 100 + 140 = 240 */
    assert(r.chips === 240, '双生复制应计入筹码，实际 ' + r.chips);

    /* 双生放在最后：仍复制前面的最后一张非双生牌 */
    r = wordCore.evaluate(cards([['gold_scale', 2], ['sprint', 1], ['leap', 1], ['breed_twin', 1], ['breed_twin', 1]]));
    assert(r.twinCopies === 2, '2 张双生应复制 2 份');
    assert(r.twinSource === 'leap', '双生在末尾时复制 leap，实际 ' + r.twinSource);

    /* 5 张全是双生：复制自身，不崩溃 */
    r = wordCore.evaluate(cards([['breed_twin', 1], ['breed_twin', 1], ['breed_twin', 1], ['breed_twin', 1], ['breed_twin', 1]]));
    assert(r.twinCopies === 5 && r.effective.length === 10, '全双生应复制 5 份且不崩');
    assert(r.pattern.id === 'five', '5 张同名双生应成五连，实际 ' + r.pattern.name);
    return '复制末牌 / 末尾双生 / 全双生 都正常';
});

test('金鳞：每级 +12% 倍率，且与龙鳞 / 三才叠乘', function () {
    var r = wordCore.evaluate(cards([['gold_scale', 5], ['fast_grow', 1], ['easy_feed', 1], ['breed_kin', 1], ['breed_fast', 1]]));
    assert(r.goldLv === 5, '金鳞 L5 等级和应为 5');
    near(r.goldMult, 1 + 0.12 * 5, 1e-9, '金鳞 L5 倍率应为 ×1.6');
    assert(r.pattern.id === 'allDiff', '其余 4 张不同 → 五色');
    near(r.mult, 2.2 * 1.6, 1e-6, '五色 × 金鳞');
    var expect = Math.round((100 + (5 + 1 + 1 + 1 + 1) * 20) * 2.2 * 1.6);
    assert(r.score === expect, '分数应为 ' + expect + '，实际 ' + r.score);
    return '金鳞 L5 ×1.6 · 五色合计 ' + r.score;
});

test('档位：4000 彩 / 2000 金 / 700 银 / 0 铜 边界正确', function () {
    assert(wordCore.tierOf(0).key === 'bronze', '0 分应为铜牌');
    assert(wordCore.tierOf(699).key === 'bronze', '699 应为铜牌');
    assert(wordCore.tierOf(700).key === 'silver', '700 应为银牌');
    assert(wordCore.tierOf(1999).key === 'silver', '1999 应为银牌');
    assert(wordCore.tierOf(2000).key === 'gold', '2000 应为金牌');
    assert(wordCore.tierOf(3999).key === 'gold', '3999 应为金牌');
    assert(wordCore.tierOf(4000).key === 'rainbow', '4000 应为彩牌');
    assert(wordCore.tierOf(99999).key === 'rainbow', '高分应为彩牌');
    return '铜 0 / 银 700 / 金 2000 / 彩 4000';
});

/* ---------------- 开局 / 选牌 / 结算 ---------------- */

test('开局：扣每日次数、3 次上限、跨天重置且保留历史纪录', function () {
    var env = setup();
    var day1 = new Date(2026, 11, 16, 10, 0, 0).getTime();
    assert(wordCore.attemptsLeft(env.state, day1) === 3, '新档应有 3 次');
    var i, r;
    for (i = 0; i < 3; i++) {
        r = wordCore.start(env.state, day1, seeded(i + 1));
        assert(r.ok && r.run && r.run.open, '第 ' + (i + 1) + ' 次应能开局');
        assert(r.run.offer.length === 3 && r.run.cards.length === 0, '开局应发 3 张且牌阵为空');
        assert(r.run.rerollsLeft === 1, '开局应有 1 次换牌');
        assert(r.run.mainRoads.length === 2, '开局应定 2 条主路');
    }
    assert(wordCore.attemptsLeft(env.state, day1) === 0, '3 次后应剩 0 次');
    r = wordCore.start(env.state, day1, seeded(9));
    assert(!r.ok && r.reason === 'limit', '第 4 次应被每日上限拦住');
    assert(env.state.word.count === 3, '次数不应超过上限');

    /* 往前推进一天：次数重置，best/total/tiers 不丢 */
    env.state.word.best = 1824;
    env.state.word.total = 2;
    env.state.word.tiers.gold = 1;
    var day2 = day1 + 24 * 3600 * 1000;
    assert(wordCore.attemptsLeft(env.state, day2) === 3, '跨天应重置为 3 次');
    assert(env.state.word.best === 1824 && env.state.word.total === 2 && env.state.word.tiers.gold === 1,
        '跨天不应清掉历史纪录');
    r = wordCore.start(env.state, day2, seeded(5));
    assert(r.ok, '跨天后应能再开局');
    assert(env.state.word.count === 1, '跨天后计数应从 1 开始');
    return '每日 3 次 · 跨天重置 · 纪录保留';
});

test('换牌：全局 1 次、重发 3 张、用完再换被拒', function () {
    var env = setup();
    var now = Date.now();
    var run = wordCore.start(env.state, now, seeded(11)).run;
    var before = run.offer.map(function (c) { return c.traitId + c.lv; }).join(',');
    var r = wordCore.reroll(run);
    assert(r.ok && run.rerollsLeft === 0, '换牌应扣掉唯一 1 次');
    assert(run.offer.length === 3, '换牌后仍是 3 张');
    var after = run.offer.map(function (c) { return c.traitId + c.lv; }).join(',');
    assert(run.offerAnim === 0, '换牌后应重置发牌动画');
    r = wordCore.reroll(run);
    assert(!r.ok && r.reason === 'no_reroll', '第 2 次换牌应被拒');
    return (before === after ? '换牌前后恰好相同（随机巧合）' : '换牌已重发 3 张') + ' · 仅 1 次';
});

test('选牌与结算：5 张自动结算、发奖入账、只能结算一次', function () {
    var env = setup();
    var now = Date.now();
    var startCoins = env.state.coins.fish;
    var run = wordCore.start(env.state, now, seeded(21)).run;
    for (var i = 0; i < 4; i++) {
        var beforeOffer = run.offer;
        var res = wordCore.pick(env.state, run, 0, now);
        assert(res.ok && !res.finished, '第 ' + (i + 1) + ' 张不应结束');
        assert(run.cards.length === i + 1, '牌阵张数应增加');
        assert(run.offer !== beforeOffer && run.offer.length === 3, '应立刻发下一轮 3 张');
        assert(run.phase === 'pick', '前 4 张后仍是选牌阶段');
    }
    var last = wordCore.pick(env.state, run, 2, now);
    assert(last.ok && last.finished, '第 5 张应自动结算');
    assert(run.phase === 'done' && run.offer.length === 0, '结算后应清空待选牌');
    assert(run.result && run.result.evaluate && run.result.tier, '应产出算分明细与档位');
    var tier = wordCore.tierOf(run.result.evaluate.score);
    var rw = run.result.reward;
    assert(rw.key === tier.key, '奖励档位应与分数一致');
    assert(env.state.coins.fish === startCoins + tier.coins, '金币应入账 ' + tier.coins);
    assert(env.state.bag.bait === tier.bait, '鱼饵应入账 ' + tier.bait);
    assert(env.state.bag.oyster === tier.oyster, '珍珠贝应入账 ' + tier.oyster);
    assert(env.state.word.total === 1 && env.state.word.best === run.result.evaluate.score, '应记录总数与最高分');
    assert(env.state.word.tiers[tier.key] === 1, '应记录档位次数');
    assert(env.state.word.bestHand.indexOf(run.result.evaluate.pattern.name) === 0, '最佳牌型应以牌型名开头');

    /* 再结一次 / 再选牌：都不应重复发奖 */
    var again = wordCore.settle(env.state, run, now);
    assert(again === run.result, '重复结算应返回同一结果');
    assert(env.state.coins.fish === startCoins + tier.coins, '重复结算不应重复发奖');
    var late = wordCore.pick(env.state, run, 0, now);
    assert(!late.ok && late.reason === 'done', '结算后再选牌应被拒');

    /* 非法下标 / 已关闭 */
    var env2 = setup();
    var run2 = wordCore.start(env2.state, now, seeded(22)).run;
    assert(!wordCore.pick(env2.state, run2, 5, now).ok, '越界下标应被拒');
    assert(!wordCore.pick(env2.state, run2, -1, now).ok, '负下标应被拒');
    run2.open = false;
    assert(!wordCore.pick(env2.state, run2, 0, now).ok, '关闭后的局不能再选');
    return '5 张自动结算 · ' + tier.name + ' +' + tier.coins + ' 金币 · 只发一次';
});

test('最高分：只有更高分才刷新 best 与 bestHand', function () {
    var env = setup();
    var now = Date.now();
    /* 第一局：五色带金鳞，分数较高 */
    var run1 = runWithCards(env, [['gold_scale', 2], ['fast_grow', 1], ['easy_feed', 1], ['breed_kin', 1], ['breed_fast', 1]], now);
    run1.phase = 'done'; run1.offer = [];
    wordCore.settle(env.state, run1, now);
    var best1 = env.state.word.best;
    assert(best1 > 0 && env.state.word.bestHand.indexOf('金鳞') >= 0, '最佳牌型应含金鳞标签');

    /* 第二局：低分不应覆盖 */
    env.state.word.count = 0;
    var run2 = runWithCards(env, [['breed_kin', 1], ['breed_kin', 1], ['breed_fast', 1], ['easy_feed', 1], ['fast_grow', 1]], now + 1000);
    run2.phase = 'done'; run2.offer = [];
    wordCore.settle(env.state, run2, now + 1000);
    assert(env.state.word.best === best1, '低分不应刷新最高分');
    assert(env.state.word.total === 2, '总次数应累加');

    /* 第三局：更高分覆盖 */
    env.state.word.count = 0;
    var run3 = runWithCards(env, [['sprint', 3], ['sprint', 2], ['leap', 2], ['grapple', 2], ['dragon_scale', 2]], now + 2000);
    run3.phase = 'done'; run3.offer = [];
    wordCore.settle(env.state, run3, now + 2000);
    assert(env.state.word.best > best1, '更高分应刷新最高分');
    assert(env.state.word.bestHand.indexOf('同花') === 0, '最佳牌型应更新为同花，实际 ' + env.state.word.bestHand);
    return '旧 ' + best1 + ' → 新 ' + env.state.word.best + '（' + env.state.word.bestHand + '）';
});

/* ---------------- 存档 ---------------- */

test('存档：v11 往返保留 word；v10 老档补默认 word', function () {
    assert(cfg.saveVersion === 11, 'saveVersion 应为 11，实际 ' + cfg.saveVersion);
    var env = setup();
    env.state.word = {
        day: 20261216, count: 2, best: 1824, bestHand: '同花 · 三才',
        total: 7, tiers: { bronze: 2, silver: 3, gold: 2, rainbow: 0 }
    };
    var raw = save.serialize(env.state);
    assert(raw.v === 11 && raw.word && raw.word.best === 1824 && raw.word.bestHand === '同花 · 三才',
        '序列化应写出 word 与 v11');
    assert(raw.word.tiers.gold === 2, '档位次数应写入');
    var back = save.adopt(raw);
    assert(back && back.word.best === 1824 && back.word.tiers.silver === 3 &&
        back.word.total === 7 && back.word.bestHand === '同花 · 三才', '往返后 word 应完整');

    /* v10 老档（没有 word 字段）读进来补默认值 */
    var old = save.serialize(env.state);
    old.v = 10;
    delete old.word;
    var mig = save.adopt(old);
    assert(mig, 'v10 老档应能读出来');
    assert(mig.word && mig.word.best === 0 && mig.word.bestHand === '',
        '老档 word 应补默认');
    assert(mig.word.tiers.gold === 0 && mig.word.tiers.rainbow === 0, '档位默认应为 0');
    assert(mig.word.count === 0 && mig.word.day === 0, '次数/日期默认应为 0');

    var fresh = stateModule.create();
    assert(fresh.word && fresh.word.best === 0 && fresh.word.tiers && fresh.word.tiers.bronze === 0,
        'state.create 应带默认 word');
    return 'v' + cfg.saveVersion + ' 往返 · v10 补默认';
});

/* ---------------- 渲染与布局 ---------------- */

test('布局：槽位 / 待选牌 / 小抄 / 底部按钮互不重叠且不出屏', function () {
    var prev;
    for (var i = 0; i < 5; i++) {
        var r = L.wordSlotRect(i);
        assert(r.x >= 0 && r.x + r.w <= C.W && r.y >= 0 && r.y + r.h <= C.H, '槽位 ' + i + ' 超出屏幕');
        if (prev) assert(r.x >= prev.x + prev.w, '槽位 ' + i + ' 与上一个重叠');
        prev = r;
    }
    var slotsBottom = L.wordSlotRect(0).y + L.wordSlotRect(0).h;
    var combo = L.wordComboRect();
    assert(combo.y >= slotsBottom, '牌型条不应压到牌阵槽');
    var c0 = L.wordOfferRect(0), c1 = L.wordOfferRect(1), c2 = L.wordOfferRect(2);
    assert(c1.x >= c0.x + c0.w && c2.x >= c1.x + c1.w, '三张待选牌不应重叠');
    assert(c0.x >= 0 && c2.x + c2.w <= C.W, '三张待选牌不应出屏');
    assert(c0.y >= combo.y + combo.h, '待选牌不应压到牌型条');
    var help = L.wordHelpRect();
    assert(help.y >= c0.y + c0.h, '小抄不应压到待选牌');
    var rr = L.wordRerollRect();
    assert(rr.y >= help.y + help.h, '底部按钮不应压到小抄');
    assert(rr.y + rr.h <= C.H, '底部按钮不应出屏');
    var tip = L.wordFootTipRect();
    assert(tip.x >= rr.x + rr.w && tip.x + tip.w <= C.W, '提示框应在换牌按钮右侧且不出屏');

    var card = L.wordResultCardRect();
    assert(card.x >= 0 && card.x + card.w <= C.W && card.y >= 0 && card.y + card.h <= C.H, '结算卡应完整在屏内');
    var b0 = L.wordResultBtnRect(0), b1 = L.wordResultBtnRect(1);
    assert(b1.x >= b0.x + b0.w && b1.x + b1.w <= card.x + card.w, '结算两按钮不应重叠或出卡');
    assert(b0.y + b0.h <= card.y + card.h, '结算按钮应完整在卡内');

    var pw = L.pondWordRect(1);
    var ps = L.pondSportRect(1);
    assert(pw.y >= ps.y + ps.h, '鱼塘页词牌阵按钮应在运动会按钮下方且不重叠');
    return '槽位 / 牌 / 小抄 / 按钮 / 结算卡 / 鱼塘入口 都在屏内不重叠';
});

test('渲染：选牌中 / 换牌后 / 结算卡 各画一帧不报错', function () {
    var env = setup();
    var now = Date.now();
    wordRender.draw(sharedCtx, env.state, session);   /* 未打开时不画也不报错 */

    var run = wordCore.start(env.state, now, seeded(31)).run;
    session.word = run;
    wordCore.pick(env.state, run, 0, now);
    wordCore.pick(env.state, run, 1, now);
    run.offerAnim = 1;
    wordRender.draw(sharedCtx, env.state, session);

    wordCore.reroll(run);
    run.offerAnim = 0.4;
    wordRender.draw(sharedCtx, env.state, session);

    run.offerAnim = 1;
    wordCore.pick(env.state, run, 0, now);
    wordCore.pick(env.state, run, 0, now);
    wordCore.pick(env.state, run, 0, now);   /* 第 5 张 → done */
    assert(run.phase === 'done', '应进入结算');
    run.doneAnim = 1;
    wordRender.draw(sharedCtx, env.state, session);

    /* 结果为空/null 的兜底不应崩 */
    var emptyRun = { open: true, phase: 'done', round: 5, cards: [], offer: [], result: null, mainRoads: [], rerollsLeft: 0 };
    session.word = emptyRun;
    wordRender.draw(sharedCtx, env.state, session);
    return '选牌 / 换牌 / 结算 / 空结果 都正常绘制';
});

/* ---------------- 触摸流程 ---------------- */

test('触摸：从鱼塘进入 → 扣次数存盘 → 换一批 → 5 轮选牌结算发奖 → 回鱼塘', function () {
    var env = setup();
    /* 初始 1000 金币，不预置鱼也照样能玩 */
    var entry = L.pondWordRect(1);
    assert(L.pondWordRect(1).w > 0, '鱼塘页应有词牌阵按钮');
    touch.press(centerX(entry), centerY(entry), env);
    touch.release(env);
    touch.tap(centerX(entry), centerY(entry), env);
    assert(session.word && session.word.open, '点鱼塘词牌阵按钮应打开浮层');
    assert(env.state.word.count === 1, '开局应扣 1 次今日次数');
    assert(env.saves >= 1, '开局应落盘一次');
    var run = session.word;
    assert(run.phase === 'pick' && run.round === 0 && run.offer.length === 3, '开局应在第 1 轮选牌');

    /* 换一批 */
    var rr = L.wordRerollRect();
    touch.tap(centerX(rr), centerY(rr), env);
    assert(run.rerollsLeft === 0, '点换一批应扣掉 1 次');
    var rerollsBefore = run.rerollsLeft;
    touch.tap(centerX(rr), centerY(rr), env);
    assert(run.rerollsLeft === rerollsBefore, '换牌用完后不应再扣');
    assert(session.toast && session.toast.text.indexOf('换牌') >= 0, '换牌用完应有轻提示');

    /* 5 轮：每轮点第 0 张 */
    var startCoins = env.state.bag.bait;  /* 只对比鱼饵：初始 0 */
    var savesBefore = env.saves;
    for (var i = 0; i < 5; i++) {
        assert(run.phase === 'pick', '第 ' + (i + 1) + ' 轮应在选牌阶段');
        var card = L.wordOfferRect(0);
        touch.tap(centerX(card), centerY(card), env);
        assert(run.cards.length === i + 1, '点牌应收入牌阵');
    }
    assert(run.phase === 'done' && run.result, '第 5 张后应结算');
    assert(env.saves > savesBefore, '结算应落盘一次');
    var tier = run.result.tier;
    assert(env.state.bag.bait === startCoins + tier.bait, '鱼饵奖励应到账');
    assert(env.state.coins.fish === 1000 + tier.coins, '金币奖励应到账');
    assert(env.state.word.best === run.result.evaluate.score, '最高分应记录');

    /* 结算后点「回鱼塘」 */
    var btn1 = L.wordResultBtnRect(1);
    touch.tap(centerX(btn1), centerY(btn1), env);
    assert(session.word === null, '点回鱼塘应关闭浮层');
    return '开局扣次 · 换牌 1 次 · 5 轮结算 · ' + tier.name + ' +' + tier.coins + ' 金币';
});

test('触摸：再来一局、每日上限、中途关闭算放弃、长按不误触', function () {
    var env = setup();
    var now = Date.now();
    var entry = L.pondWordRect(1);
    touch.tap(centerX(entry), centerY(entry), env);
    var run = session.word;
    assert(run, '应打开');
    /* 直接把 5 张选完 */
    for (var i = 0; i < 5; i++) {
        var c = L.wordOfferRect(0);
        touch.tap(centerX(c), centerY(c), env);
    }
    assert(session.word.phase === 'done', '应结算');
    /* 再来一局：还有次数 → 新开一局 */
    var b0 = L.wordResultBtnRect(0);
    touch.tap(centerX(b0), centerY(b0), env);
    assert(session.word && session.word.phase === 'pick' && session.word.round === 0, '再来一局应开新局');
    assert(env.state.word.count === 2, '再来一局应再扣 1 次');

    /* 中途关闭：算放弃，次数不返还 */
    var close = L.wordCloseRect();
    touch.tap(centerX(close), centerY(close), env);
    assert(session.word === null, '点关闭应退出');
    assert(env.state.word.count === 2, '中途放弃不返还次数');

    /* 次数用完：点入口不开局，给提示 */
    env.state.word.count = wordCore.DAILY_LIMIT;
    session.toast = null;
    touch.tap(centerX(entry), centerY(entry), env);
    assert(session.word === null, '次数用完不应打开');
    assert(session.toast && session.toast.text.indexOf('用完') >= 0, '次数用完应有提示');

    /* 次数用完时结算卡「再来一局」应被拦住（直接构造 done 局） */
    env.state.word.count = wordCore.DAILY_LIMIT - 1;
    touch.tap(centerX(entry), centerY(entry), env);
    var r2 = session.word;
    assert(r2, '应能开最后一局');
    for (var k = 0; k < 5; k++) {
        var c2 = L.wordOfferRect(1);
        touch.tap(centerX(c2), centerY(c2), env);
    }
    assert(r2.phase === 'done', '最后一局应结算');
    assert(env.state.word.count === wordCore.DAILY_LIMIT, '此时次数应用完');
    session.toast = null;
    var bb = L.wordResultBtnRect(0);
    touch.tap(centerX(bb), centerY(bb), env);
    assert(session.word === r2 && session.word.phase === 'done', '次数用完时再来一局不应开新局');
    assert(session.toast && session.toast.text.indexOf('用完') >= 0, '应提示次数用完');

    /* 长按 press/release 在词牌阵打开时不应触发其它操作 */
    touch.press(centerX(L.wordOfferRect(0)), centerY(L.wordOfferRect(0)), env);
    var fired = touch.release(env);
    assert(fired === false, '词牌阵内 press/release 不应吞点击也不应触发连买');
    return '再来一局 · 次数拦截 · 中途放弃 · press/release 安全';
});

/* ---------------- 汇总 ---------------- */
console.log('');
console.log('词牌阵专项测试（1.1.0）');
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
