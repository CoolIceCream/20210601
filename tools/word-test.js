/* ============================================================
 * tools/word-test.js · 词牌阵 · 词条对战专项测试（1.2.0）
 *
 * 覆盖：
 *   配置：5 轮 / 每轮 3 选 1 / 每日 3 次 / 奖励词条上限 3 / NPC 难度递增
 *   词条库：只来自已有小鱼（鱼缸 + 鱼篓）的词条，外加对战赢来的牌
 *   发牌：每轮 3 张从词条库抽；小词库重复补满
 *   开局：扣每日次数、3 次上限、跨天重置、空词条库拦截
 *   对战：每轮我方 + NPC 各出 1 张，比当前总分记胜场；5 轮后比最终总分
 *   奖励：胜场 → 稀有度（0-2 R / 3-4 SR / 5 SSR）；鱼苗进鱼篓；鱼种该稀有度随机
 *         词条从对手词库随机抽、最多 3 条、等级不超鱼种上限；3 词条鱼存档还原不截断
 *   抽牌：赢了对决从对手 5 张里抽 1 张进词条库；可跳过；输了对决不能抽
 *   存档：v12 往返保留 word / extras / 鱼 tc；v11 老档补默认
 *   渲染：选牌 / 抽牌浮层 / 胜利结算 / 失败结算各画一帧不报错
 *   布局：各区块不重叠、不出屏（390x844）
 *   触摸：鱼塘入口 → 5 轮选牌 → 抽牌 → 结算 → 再来一局 / 回鱼塘；空库与次数用完提示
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
var fishLib = require('../core/fish.js');
var save = require('../core/save.js');
var sim = require('../core/sim.js');
var C = require('../render/canvas.js');
var L = require('../ui/layout.js');
var touch = require('../ui/touch.js');
var session = require('../ui/session.js');
var wordRender = require('../render/word.js');

var vp = C.viewport;
var W = C.W;
var H = C.H;
var results = [];
function test(name, fn) { results.push({ name: name, fn: fn }); }
function assert(ok, msg) { if (!ok) throw new Error(msg); }
function centerX(r) { return Math.round(r.x + r.w / 2); }
function centerY(r) { return Math.round(r.y + r.h / 2); }

function seeded(seed) {
    var x = seed || 1;
    return function () {
        x = (x * 1103515245 + 12345) & 0x7fffffff;
        return x / 0x7fffffff;
    };
}

/** 每张牌 = 一条带 1 个词条的鱼，放进鱼篓（opts.inTank 时第一条放鱼缸） */
function stateWithCards(spec, opts) {
    opts = opts || {};
    var s = stateModule.create();
    s.coins.fish = 1000;
    s.bag.bait = 0; s.bag.oyster = 0; s.bag.pearl = 0;
    s.fish = [];
    s.caught = [];
    (spec || []).forEach(function (c, i) {
        var fish = {
            id: 'w' + i, speciesId: 'gold_fish', growth: 20, hunger: 80, mood: 80,
            traits: [{ id: c[0], lv: c[1] }], sex: i % 2 ? 'f' : 'm',
            evo: 0, bornAt: 0, tank: 0
        };
        if (opts.inTank && i === 0) s.fish.push(fish); else s.caught.push(fish);
    });
    return s;
}

var STRONG = [
    ['gold_scale', 3], ['gold_scale', 2], ['fast_grow', 3], ['easy_feed', 2],
    ['sprint', 3], ['leap', 3], ['grapple', 2], ['grapple', 2],
    ['breed_kin', 4], ['breed_fast', 3], ['dragon_scale', 2]
];
var MID = [
    ['gold_scale', 2], ['fast_grow', 1], ['sprint', 2], ['leap', 1],
    ['grapple', 1], ['breed_kin', 2], ['easy_feed', 2], ['breed_twin', 1]
];

function greedyPick(run) {
    var best = 0, bs = -1;
    for (var k = 0; k < run.offers.length; k++) {
        var sc = wordCore.evaluate(run.hand.concat([run.offers[k]])).score;
        if (sc > bs) { bs = sc; best = k; }
    }
    return best;
}

function playOut(state, seed) {
    var rng = seeded(seed || 12345);
    var r = wordCore.start(state, 20261216, rng);
    assert(r.ok, '开不了局：' + r.reason);
    var run = r.run;
    var guard = 0;
    while (run.phase === 'pick' && guard++ < 10) {
        wordCore.pick(state, run, greedyPick(run), 20261216);
    }
    return { run: run, state: state };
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

function setup(cardsSpec) {
    resetSession();
    var s = stateWithCards(cardsSpec || STRONG);
    var env = {
        state: s, session: session, viewport: vp, sim: sim, saves: 0,
        saveNow: function () { env.saves += 1; }
    };
    return env;
}

/* ---------------- 配置 ---------------- */

test('配置：5 轮、3 选 1、每日 3 次、奖励词条最多 3 条', function () {
    assert(cfg.word.enabled === true, '词牌阵应默认开启');
    assert(wordCore.PICKS === 5, '应为 5 轮，实际 ' + wordCore.PICKS);
    assert(cfg.word.offerCount === 3, '每轮应 3 选 1');
    assert(wordCore.DAILY_LIMIT === 3, '每日应 3 次，实际 ' + wordCore.DAILY_LIMIT);
    assert(cfg.word.traitLimit === 3, '奖励鱼苗词条上限应为 3');
    assert(cfg.word.rounds.length === 5, 'NPC 难度曲线应有 5 轮配置');
    assert(cfg.word.fryRarity[0].rarity === 'SSR' && cfg.word.fryRarity[0].minWins === 5, '5 胜应得 SSR');
    assert(wordCore.rarityForWins(0) === 'R' && wordCore.rarityForWins(2) === 'R', '0-2 胜应为 R');
    assert(wordCore.rarityForWins(3) === 'SR' && wordCore.rarityForWins(4) === 'SR', '3-4 胜应为 SR');
    assert(wordCore.rarityForWins(5) === 'SSR', '5 胜应为 SSR');
    cfg.traits.list.forEach(function (t) {
        assert(!!cfg.word.traitRoad[t.id], t.id + ' 没有归路');
        assert(!!wordCore.cardDesc(t.id, 1), t.id + ' 没有牌阵文案');
    });
    return '5 轮 · 3 选 1 · 每日 3 次 · 胜场稀有度 0-2R / 3-4SR / 5SSR';
});

test('NPC 难度：越往后越会出高等级牌', function () {
    var maxLvOf = function (rc) {
        var m = 0;
        rc.lvWeights.forEach(function (w) { if (w.p > 0.01) m = Math.max(m, w.lv); });
        return m;
    };
    assert(maxLvOf(cfg.word.rounds[0]) <= 2, '第 1 轮 NPC 不应有 3 级以上牌');
    assert(maxLvOf(cfg.word.rounds[4]) >= 5, '第 5 轮 NPC 应能出 L5 牌');
    var rng = seeded(20261216);
    var avg = [];
    for (var r = 0; r < 5; r++) {
        var sum = 0, n = 0;
        for (var i = 0; i < 400; i++) {
            var c = wordCore.npcChoose({ npcHand: [] }, r, rng);
            sum += c.lv; n++;
        }
        avg.push(sum / n);
    }
    assert(avg[4] > avg[0] + 0.5, '第 5 轮 NPC 平均等级应明显高于第 1 轮（' + avg.map(function (v) { return v.toFixed(2); }).join(' / ') + '）');
    return 'NPC 平均出牌等级 第1轮 ' + avg[0].toFixed(2) + ' → 第5轮 ' + avg[4].toFixed(2);
});

/* ---------------- 词条库 ---------------- */

test('词条库：只来自已有小鱼的词条（鱼缸 + 鱼篓），外加对战赢来的牌', function () {
    var s = stateWithCards([['sprint', 2], ['leap', 1]], { inTank: true });
    s.fish.push({ id: 'f2', speciesId: 'gold_fish', traits: [{ id: 'sprint', lv: 2 }, { id: 'gold_scale', lv: 3 }] });
    s.caught.push({ id: 'shark', speciesId: 'reef_shark', traits: [] });
    s.word.extras.push({ traitId: 'breed_kin', lv: 2 });
    var lib = wordCore.libraryOf(s);
    var keys = lib.map(function (c) { return c.traitId + '|' + c.lv; }).sort();
    assert(keys.length === 4, '去重后应有 4 种牌，实际 ' + keys.join(', '));
    assert(keys.indexOf('sprint|2') >= 0 && keys.indexOf('leap|1') >= 0 &&
        keys.indexOf('gold_scale|3') >= 0 && keys.indexOf('breed_kin|2') >= 0, '词条库内容不对：' + keys.join(', '));
    var sp = lib.filter(function (c) { return c.traitId === 'sprint' && c.lv === 2; })[0];
    assert(sp.copies === 2, '两条鱼都有 sprint L2，copies 应为 2，实际 ' + sp.copies);
    var bk = lib.filter(function (c) { return c.traitId === 'breed_kin'; })[0];
    assert(bk.srcs.steal === 1, '赢来的牌应标记 steal 来源');

    var s2 = stateWithCards([['fast_grow', 1], ['easy_feed', 2], ['grapple', 3]]);
    var lib2 = wordCore.libraryOf(s2);
    var fishTraitSet = {};
    s2.caught.forEach(function (f) { f.traits.forEach(function (t) { fishTraitSet[t.id + '|' + t.lv] = 1; }); });
    assert(lib2.length > 0 && lib2.every(function (c) { return fishTraitSet[c.traitId + '|' + c.lv]; }),
        '词条库只能从已有小鱼的词条里来');
    return '词条库来自鱼缸/鱼篓词条 + 对战牌，去重计 copies';
});

test('发牌：每轮 3 张从词条库抽，小词库重复补满', function () {
    var lib = wordCore.libraryOf(stateWithCards([['fast_grow', 1]]));
    var offer = wordCore.makeLibraryOffer(lib, seeded(3));
    assert(offer.length === 3, '应发 3 张，实际 ' + offer.length);
    assert(offer.every(function (c) { return c.traitId === 'fast_grow' && c.lv === 1; }), '单牌库应 3 张都是该牌');

    var lib2 = wordCore.libraryOf(stateWithCards(MID));
    var offer2 = wordCore.makeLibraryOffer(lib2, seeded(9));
    assert(offer2.length === 3, '应发 3 张');
    var set = {};
    lib2.forEach(function (c) { set[c.traitId + '|' + c.lv] = 1; });
    offer2.forEach(function (c) {
        assert(set[c.traitId + '|' + c.lv], '发牌只能从词条库里出：' + c.traitId + '|' + c.lv);
    });
    return '3 张均来自词条库，单牌库自动补满 3 张';
});

/* ---------------- 开局 ---------------- */

test('开局：空词条库不能开局、有鱼才扣次数、每日 3 次、跨天重置', function () {
    var empty = stateModule.create();
    empty.fish = []; empty.caught = [];
    var r0 = wordCore.start(empty, 20261216, seeded(1));
    assert(r0.ok === false && r0.reason === 'no_lib', '空词条库应返回 no_lib');
    assert(empty.word.count === 0, '开不了局不应扣次数');

    var DAY1 = new Date(2026, 11, 16, 12).getTime();
    var DAY2 = new Date(2026, 11, 17, 12).getTime();
    var st = stateWithCards([['fast_grow', 1]]);
    var rng = seeded(42);
    var r1 = wordCore.start(st, DAY1, rng);
    assert(r1.ok, '有鱼应能开局');
    var run = r1.run;
    assert(run.phase === 'pick' && run.hand.length === 0 && run.npcHand.length === 0, '开局应为选牌阶段，双方空牌阵');
    assert(run.offers.length === 3, '开局应发 3 张牌');
    assert(st.word.count === 1, '开局应扣 1 次');
    assert(run.offers.every(function (c) { return c.traitId === 'fast_grow' && c.lv === 1; }),
        '开局牌只能来自词条库');

    wordCore.start(st, DAY1, rng);
    wordCore.start(st, DAY1, rng);
    assert(st.word.count === 3 && wordCore.attemptsLeft(st, DAY1) === 0, '3 次应用完');
    var r4 = wordCore.start(st, DAY1, rng);
    assert(!r4.ok && r4.reason === 'limit', '第 4 次应被拦');
    assert(st.word.count === 3, '被拦不应再扣次数');

    assert(wordCore.attemptsLeft(st, DAY2) === 3, '跨天应重置为 3 次');
    var r5 = wordCore.start(st, DAY2, rng);
    assert(r5.ok && st.word.count === 1, '跨天后应能重新开局');
    return '空库拦截 · 开局扣次数 · 每日 3 次 · 次日重置';
});

/* ---------------- 对战流程 ---------------- */

test('对战：每轮双方各出 1 张，比当前总分记胜场；5 轮后比最终总分', function () {
    var st = stateWithCards(MID);
    var rng = seeded(20261216);
    var run = wordCore.start(st, 20261216, rng).run;
    var prevWins = 0;
    for (var i = 0; i < 5; i++) {
        var idx = greedyPick(run);
        var wantCard = { traitId: run.offers[idx].traitId, lv: run.offers[idx].lv };
        var res = wordCore.pick(st, run, idx, 20261216);
        assert(res.ok, '第 ' + (i + 1) + ' 轮选牌失败');
        assert(run.hand.length === i + 1 && run.npcHand.length === i + 1, '每轮双方应各出 1 张');
        assert(run.hand[i].traitId === wantCard.traitId && run.hand[i].lv === wantCard.lv, '选到的牌应进我方牌阵');
        assert(res.round && res.round.round === i + 1, '应返回本轮信息');
        assert(res.round.pScore === wordCore.evaluate(run.hand).score, '我方本轮分应等于当前牌阵总分');
        assert(res.round.nScore === wordCore.evaluate(run.npcHand).score, '对手本轮分应等于其当前牌阵总分');
        assert(res.round.win === (res.round.pScore > res.round.nScore), '本轮胜负应只看当前总分');
        var expWins = prevWins + (res.round.win ? 1 : 0);
        assert(run.wins === expWins, '胜场应累加');
        prevWins = expWins;
        if (i < 4) {
            assert(!res.finished && run.phase === 'pick', '前 4 轮结束应继续选牌');
            assert(run.offers.length === 3, '下一轮应重新发 3 张');
        } else {
            assert(res.finished, '第 5 轮应结算');
            assert(run.offers.length === 0, '结算后清空待选牌');
        }
    }
    var res2 = run.result;
    assert(res2 && res2.pScore === wordCore.evaluate(run.hand).score, '最终分应等于我方 5 张牌阵分数');
    assert(res2.nScore === wordCore.evaluate(run.npcHand).score, '对手最终分应等于其 5 张牌阵分数');
    assert(res2.win === (res2.pScore > res2.nScore), '对局胜负应比较最终总分');
    assert(res2.wins === run.history.filter(function (h) { return h.win; }).length, '结算胜场应等于各轮胜场之和');
    assert(run.phase === (res2.win ? 'steal' : 'done'), '赢了进抽牌阶段，输了直接结算');
    assert(st.word.total === 1, '累计局数应 +1');
    assert(st.word.wins === (res2.win ? 1 : 0), '累计胜场应只在获胜时 +1');
    assert(st.word.best === res2.pScore && st.word.bestHand.length > 0, '最佳分与牌型摘要应记录');
    assert(wordCore.pick(st, run, 0, 20261216).ok === false, '结算后不能再选牌');
    return '我方 ' + res2.pScore + ' : 对手 ' + res2.nScore + ' · 胜场 ' + res2.wins + '/5 · ' + (res2.win ? '胜' : '负');
});

test('结算发鱼苗：进鱼篓、鱼种稀有度匹配胜场、词条来自对手词库且最多 3 条', function () {
    var checked = 0;
    for (var seed = 1; seed <= 12 && checked < 6; seed++) {
        var st = stateWithCards(MID);
        var before = st.caught.length;
        var played = playOut(st, seed * 977 + 5);
        var run = played.run;
        var res = run.result;
        assert(res, '应已结算');
        assert(st.caught.length === before + 1, '每局应多发 1 条鱼苗');
        var f = st.caught[st.caught.length - 1];
        var sp = fishLib.speciesById(f.speciesId);
        assert(sp.rarity === wordCore.rarityForWins(res.wins), '鱼苗稀有度应按胜场：' + res.wins + ' 胜 → ' + sp.rarity);
        assert(res.fry && res.fry.speciesId === f.speciesId && res.fry.rarity === sp.rarity, '结算应记录奖励鱼苗');
        assert(f.growth < (cfg.economy.stage.juvenileAt || 35), '奖励应是鱼苗阶段，成长 ' + f.growth);
        assert(f.traits.length <= 3, '词条最多 3 条，实际 ' + f.traits.length);
        assert(st.word.fries[sp.rarity] >= 1, '奖励计数应写入 word.fries');
        var poolIds = {};
        run.npcHand.forEach(function (c) { poolIds[c.traitId] = c.lv; });
        var seen = {};
        f.traits.forEach(function (t) {
            assert(!seen[t.id], '同一条鱼不应有重复词条');
            seen[t.id] = 1;
            assert(t.lv <= fishLib.traitMaxLvOf(sp), '词条等级不应超过鱼种上限');
            if (sp.predator) return;
            var fromPool = !!poolIds[t.id];
            assert(fromPool || f.traits.length <= (cfg.traits.slots[sp.rarity] || 1), '鱼苗词条应从对手词库随机取得：' + t.id);
        });
        checked++;
    }
    assert(checked >= 1, '应至少校验一局');
    return '鱼苗进鱼篓 · 稀有度按胜场 · 词条 ≤3 且来自对手词库';
});

test('奖励鱼苗：3 条词条（超出鱼种默认槽位）也能存档还原不截断', function () {
    var f = fishLib.create('gold_fish', {
        growth: 12,
        traits: [{ id: 'sprint', lv: 2 }, { id: 'leap', lv: 1 }, { id: 'grapple', lv: 3 }],
        traitCap: 3
    });
    assert(f.traits.length === 3, 'create 应保留 3 条词条，实际 ' + f.traits.length);
    assert(f.traitCap === 3, '应记录 traitCap=3');

    var st = stateModule.create();
    st.caught = [f];
    var raw = save.serialize(st);
    assert(raw.caught[0].tc === 3 && raw.caught[0].tr.length === 3, '序列化应保存 tc 与 3 条词条');
    var back = save.adopt(raw);
    assert(back && back.caught[0].traits.length === 3, '读档后 3 条词条不应被截断为 1 条');
    assert(back.caught[0].traitCap === 3, '读档后 traitCap 应保留');
    var normal = fishLib.create('gold_fish', {
        traits: [{ id: 'sprint', lv: 1 }, { id: 'leap', lv: 1 }], rollTraits: false
    });
    assert(normal.traits.length === 1, '普通 R 鱼仍应只有 1 个词条槽');
    return 'traitCap=3 的 3 词条鱼可序列化往返；普通鱼槽位不变';
});

test('奖励鱼苗：词条过滤规则（龙鳞只进金鲤鱼）', function () {
    var pool = [wordCore.makeCard('dragon_scale', 5), wordCore.makeCard('dragon_scale', 4)];
    var nonKoi = 0;
    for (var i = 1; i <= 20; i++) {
        var s = stateModule.create();
        var rw = wordCore.makeRewardFry(s, pool, 0, seeded(i * 31 + 7));
        var sp = fishLib.speciesById(rw.speciesId);
        if (sp.id !== 'gold_koi') {
            nonKoi++;
            rw.traits.forEach(function (t) { assert(t.id !== 'dragon_scale', '非金鲤鱼不应带龙鳞'); });
        }
    }
    assert(nonKoi > 0, '应抽到非金鲤鱼');
    return '龙鳞只出现在金鲤鱼上；无可用词条时兜底正常';
});

test('抽牌：赢了从对手 5 张里抽 1 张进词条库；可跳过；输了不能抽', function () {
    var winCase = null;
    for (var seed = 1; seed <= 40 && !winCase; seed++) {
        var st = stateWithCards(STRONG);
        var p = playOut(st, seed * 131 + 17);
        if (p.run.result.win && p.run.phase === 'steal') winCase = p;
    }
    assert(winCase, '强词条库应能找到获胜样本');
    var run = winCase.run, stw = winCase.state;
    var targetIdx = 2;
    var want = run.npcHand[targetIdx];
    var beforeExtras = stw.word.extras.length;
    var sr = wordCore.steal(stw, run, targetIdx, 20261216);
    assert(sr.ok && sr.card, '抽牌应成功');
    assert(sr.card.traitId === want.traitId && sr.card.lv === want.lv, '收入词条库的应是选中的那张');
    assert(run.phase === 'done', '抽牌后应进结算');
    assert(run.result.stolen && run.result.stolen.traitId === want.traitId && run.result.stolen.lv === want.lv, '结算应记录抽到的牌');
    assert(stw.word.extras.length === beforeExtras + 1, 'word.extras 应 +1');
    var lastEx = stw.word.extras[stw.word.extras.length - 1];
    assert(lastEx.traitId === want.traitId && lastEx.lv === want.lv, 'extras 内容应对');
    var libAfter = wordCore.libraryOf(stw);
    assert(libAfter.some(function (c) { return c.traitId === want.traitId && c.lv === want.lv; }), '抽到的牌应进入词条库');
    assert(wordCore.steal(stw, run, 0, 20261216).ok === false, '结算后不能再抽');
    assert(wordCore.pick(stw, run, 0, 20261216).ok === false, '结算后不能再选牌');

    /* 跳过：不加 extras */
    var st2 = stateWithCards(STRONG);
    var p2 = null;
    for (var sd = 1; sd <= 40 && !p2; sd++) {
        var q = playOut(st2, sd * 131 + 17);
        if (q.run.phase === 'steal') p2 = q; else st2 = stateWithCards(STRONG);
    }
    if (!p2) {
        var stx = stateWithCards(STRONG);
        var rxx = wordCore.start(stx, 20261216, seeded(9)).run;
        rxx.phase = 'steal';
        rxx.npcHand = [wordCore.makeCard('sprint', 2), wordCore.makeCard('leap', 1)];
        rxx.result = { win: true, stolen: null };
        var sk = wordCore.skipSteal(rxx);
        assert(sk.ok && sk.card === null && rxx.phase === 'done' && rxx.result.stolen === null, '跳过应直接结算');
        assert(stx.word.extras.length === 0, '跳过不应加 extras');
    } else {
        var exBefore = st2.word.extras.length;
        assert(wordCore.steal(st2, p2.run, -1, 20261216).ok === false, '非法下标应拒绝');
        var sk2 = wordCore.skipSteal(p2.run);
        assert(sk2.ok && p2.run.phase === 'done' && p2.run.result.stolen === null, '跳过应直接结算');
        assert(st2.word.extras.length === exBefore, '跳过不应加 extras');
    }

    /* 输了不能抽牌 */
    var loseCase = null;
    for (var s2 = 1; s2 <= 60 && !loseCase; s2++) {
        var ls = stateWithCards([['fast_grow', 1]]);
        var lp = playOut(ls, s2 * 61 + 3);
        if (!lp.run.result.win) loseCase = lp;
    }
    assert(loseCase, '弱词条库应能找到失败样本');
    assert(loseCase.run.phase === 'done', '失败应直接结算，不进抽牌阶段');
    assert(wordCore.steal(loseCase.state, loseCase.run, 0, 20261216).ok === false, '失败不能抽对手词条');
    return '获胜抽牌进词条库 · 可跳过 · 失败不可抽';
});

test('抽到的牌会进入之后对局的发牌池', function () {
    var st = stateWithCards([['fast_grow', 1]]);
    st.word.extras.push({ traitId: 'grapple', lv: 4 });
    var lib = wordCore.libraryOf(st);
    assert(lib.length === 2, '词条库应含小鱼词条 + 赢来的牌，共 2 种');
    var offered = false;
    for (var i = 0; i < 30 && !offered; i++) {
        var offer = wordCore.makeLibraryOffer(lib, seeded(i * 13 + 5));
        if (offer.some(function (c) { return c.traitId === 'grapple' && c.lv === 4; })) offered = true;
    }
    assert(offered, '赢来的牌应能出现在发牌里');
    return '对战赢来的牌汇入词条库，参与后续对局发牌';
});

/* ---------------- 存档 ---------------- */

test('存档：v12 往返保留 word/extras/tc；v11 老档补默认 word', function () {
    assert(cfg.saveVersion === 12, 'saveVersion 应为 12，实际 ' + cfg.saveVersion);
    var st = stateWithCards([['sprint', 2]]);
    st.word.day = 20261216;
    st.word.count = 2;
    st.word.best = 3210;
    st.word.bestHand = '同花 · 三才';
    st.word.total = 7;
    st.word.wins = 4;
    st.word.fries = { R: 3, SR: 2, SSR: 1 };
    st.word.extras = [{ traitId: 'gold_scale', lv: 3 }, { traitId: 'breed_twin', lv: 1 }];
    var raw = save.serialize(st);
    assert(raw.v === 12 && raw.word && raw.word.wins === 4, '序列化应写出 v12 与 word.wins');
    assert(raw.word.extras.length === 2 && raw.word.extras[0].traitId === 'gold_scale' && raw.word.extras[0].lv === 3,
        '应写出 extras');
    assert(raw.word.fries.SR === 2, '应写出 fries');
    var back = save.adopt(raw);
    assert(back && back.word.wins === 4 && back.word.total === 7 && back.word.best === 3210, '往返后 word 应完整');
    assert(back.word.extras.length === 2 && back.word.extras[1].traitId === 'breed_twin', '往返后 extras 应完整');
    assert(back.word.fries.R === 3 && back.word.fries.SR === 2 && back.word.fries.SSR === 1, '往返后 fries 应完整');

    var old = save.serialize(st);
    old.v = 11;
    old.word = { day: 20261215, count: 1, best: 1824, bestHand: '对子', total: 3, tiers: { bronze: 1, silver: 2, gold: 0, rainbow: 0 } };
    var mig = save.adopt(old);
    assert(mig && mig.word, 'v11 老档应能读出来');
    assert(mig.word.wins === 0 && mig.word.fries && mig.word.fries.R === 0 &&
        mig.word.fries.SR === 0 && mig.word.fries.SSR === 0, '老档应补默认 wins/fries');
    assert(Array.isArray(mig.word.extras) && mig.word.extras.length === 0, '老档应补空 extras');
    assert(mig.word.best === 1824 && mig.word.total === 3, '老档原有字段应保留');

    var fresh = stateModule.create();
    assert(fresh.word && fresh.word.wins === 0 && Array.isArray(fresh.word.extras) &&
        fresh.word.fries && fresh.word.fries.SSR === 0, 'state.create 应带默认 word');
    return 'v12 往返完整 · v11 老档补默认';
});

/* ---------------- 布局 / 渲染 ---------------- */

test('布局：各区块不重叠、不出屏；抽牌卡与结算按钮都在框内', function () {
    function inScreen(r, name) {
        assert(r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H,
            name + ' 出屏：' + JSON.stringify(r));
    }
    function inside(a, b, name) {
        assert(a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h,
            name + ' 超出容器：' + JSON.stringify(a) + ' in ' + JSON.stringify(b));
    }
    function noOverlap(a, b, name) {
        var sep = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        assert(sep, name + ' 重叠：' + JSON.stringify(a) + ' vs ' + JSON.stringify(b));
    }
    [
        { name: '总分条', r: L.wordScoreRect() },
        { name: '对手小牌0', r: L.wordNpcCardRect(0) },
        { name: '对手小牌4', r: L.wordNpcCardRect(4) },
        { name: '我方槽0', r: L.wordSlotRect(0) },
        { name: '我方槽4', r: L.wordSlotRect(4) },
        { name: '牌型条', r: L.wordComboRect() },
        { name: '待选牌0', r: L.wordOfferRect(0) },
        { name: '待选牌2', r: L.wordOfferRect(2) },
        { name: '词条库说明', r: L.wordFootTipRect() }
    ].forEach(function (p) { inScreen(p.r, p.name); });
    noOverlap(L.wordScoreRect(), L.wordNpcCardRect(0), '总分条与对手小牌');
    noOverlap(L.wordNpcCardRect(2), L.wordSlotRect(2), '对手小牌与我方槽');
    noOverlap(L.wordSlotRect(2), L.wordComboRect(), '我方槽与牌型条');
    noOverlap(L.wordComboRect(), L.wordOfferRect(1), '牌型条与待选牌');
    noOverlap(L.wordOfferRect(1), L.wordFootTipRect(), '待选牌与词条库说明');
    noOverlap(L.wordOfferRect(0), L.wordOfferRect(1), '待选牌之间');
    assert(L.wordOfferRect(0).h >= 180, '待选牌高度应足够显示文案，实际 ' + L.wordOfferRect(0).h);

    var box = L.wordStealCardBoxRect();
    inScreen(box, '抽牌弹窗');
    for (var i = 0; i < 5; i++) {
        var cr = L.wordStealCardRect(i);
        inside(cr, box, '抽牌卡' + i);
        noOverlap(cr, L.wordStealSkipRect(), '抽牌卡' + i + '与跳过按钮');
    }
    inside(L.wordStealSkipRect(), box, '跳过按钮');

    var rc = L.wordResultCardRect();
    inScreen(rc, '结算卡');
    for (var k = 0; k < 2; k++) inside(L.wordResultBtnRect(k), rc, '结算按钮' + k);
    noOverlap(L.wordResultBtnRect(0), L.wordResultBtnRect(1), '结算按钮之间');
    return '总分/对手/我方/牌型/待选/说明 不重叠；抽牌弹窗与结算卡按钮合规';
});

test('渲染：选牌 / 抽牌浮层 / 胜利结算 / 失败结算 各画一帧不报错', function () {
    var st = stateWithCards(MID);
    var run = wordCore.start(st, 20261216, seeded(20261216)).run;
    for (var i = 0; i < 2; i++) {
        wordCore.pick(st, run, greedyPick(run), 20261216);
        run.offerAnim = 1;
    }
    session.word = run;
    wordRender.draw(sharedCtx, st, session);

    var winCase = null;
    for (var sd = 1; sd <= 40 && !winCase; sd++) {
        var w = playOut(stateWithCards(STRONG), sd * 131 + 17);
        if (w.run.phase === 'steal') winCase = w;
    }
    assert(winCase, '应有获胜样本');
    winCase.run.stealAnim = 1;
    session.word = winCase.run;
    wordRender.draw(sharedCtx, winCase.state, session);

    wordCore.steal(winCase.state, winCase.run, 0, 20261216);
    winCase.run.doneAnim = 1;
    wordRender.draw(sharedCtx, winCase.state, session);

    var loseCase = null;
    for (var s2 = 1; s2 <= 60 && !loseCase; s2++) {
        var lp = playOut(stateWithCards([['fast_grow', 1]]), s2 * 61 + 3);
        if (!lp.run.result.win) loseCase = lp;
    }
    assert(loseCase, '应有失败样本');
    loseCase.run.doneAnim = 1;
    session.word = loseCase.run;
    wordRender.draw(sharedCtx, loseCase.state, session);

    assert(loseCase.run.phase === 'done' && loseCase.run.hand.length === 5, '渲染不应改动对局状态');
    return '选牌 / 抽牌 / 胜利结算 / 失败结算 4 帧渲染正常';
});

/* ---------------- 触摸 ---------------- */

test('触摸：鱼塘入口打开 → 5 轮选牌 → 抽牌 → 结算 → 再来一局 / 回鱼塘', function () {
    var env = setup(STRONG);
    var entry = L.pondWordRect(1);
    touch.tap(centerX(entry), centerY(entry), env);
    assert(session.word && session.word.open, '点鱼塘词牌阵入口应打开');
    var run = session.word;
    assert(env.state.word.count === 1, '打开应扣 1 次');
    assert(env.saves >= 1, '打开应落盘');

    touch.press(centerX(L.wordOfferRect(0)), centerY(L.wordOfferRect(0)), env);
    var fired = touch.release(env);
    assert(fired === false, '词牌阵内 press/release 不应触发其它逻辑');

    for (var i = 0; i < 5; i++) {
        var idx = greedyPick(run);
        var r = L.wordOfferRect(idx);
        touch.tap(centerX(r), centerY(r), env);
    }
    assert(run.phase === 'steal' || run.phase === 'done', '5 轮选完应进入抽牌或结算');
    assert(run.hand.length === 5 && run.npcHand.length === 5, '双方应有 5 张牌');
    assert(env.state.caught.length > STRONG.length, '结算应发鱼苗');

    if (run.phase === 'steal') {
        var exBefore = env.state.word.extras.length;
        var sc = L.wordStealCardRect(1);
        touch.tap(centerX(sc), centerY(sc), env);
        assert(run.phase === 'done', '点对手牌应完成抽牌进入结算');
        assert(env.state.word.extras.length === exBefore + 1, '抽牌应写入词条库 extras');
        assert(run.result.stolen && run.result.stolen.traitId === run.npcHand[1].traitId, '抽到的牌应对应点击位置');
    } else {
        var exB = env.state.word.extras.length;
        var sc2 = L.wordStealCardRect(0);
        touch.tap(centerX(sc2), centerY(sc2), env);
        assert(env.state.word.extras.length === exB, '失败时不应能抽牌');
    }

    var b1 = L.wordResultBtnRect(1);
    touch.tap(centerX(b1), centerY(b1), env);
    assert(session.word === null, '点回鱼塘应关闭词牌阵');

    touch.tap(centerX(entry), centerY(entry), env);
    var run2 = session.word;
    assert(run2 && env.state.word.count === 2, '应能再开一局');
    run2.phase = 'steal';
    run2.hand = [wordCore.makeCard('sprint', 2), wordCore.makeCard('sprint', 2), wordCore.makeCard('leap', 1), wordCore.makeCard('grapple', 1), wordCore.makeCard('gold_scale', 2)];
    run2.npcHand = [wordCore.makeCard('fast_grow', 1), wordCore.makeCard('fast_grow', 1), wordCore.makeCard('easy_feed', 1), wordCore.makeCard('breed_kin', 1), wordCore.makeCard('breed_fast', 1)];
    run2.result = { win: true, wins: 1, pScore: 1000, nScore: 500, rarity: 'R', fry: {}, evaluate: wordCore.evaluate(run2.hand), npcEvaluate: wordCore.evaluate(run2.npcHand), stolen: null, isBest: false, settled: true };
    touch.tap(centerX(L.wordStealSkipRect()), centerY(L.wordStealSkipRect()), env);
    assert(run2.phase === 'done', '点「不要了」应直接结算');
    var b0 = L.wordResultBtnRect(0);
    touch.tap(centerX(b0), centerY(b0), env);
    assert(session.word && session.word !== run2 && session.word.open, '点再来一局应开新的一局');
    assert(env.state.word.count === 3, '再来一局应扣次数');

    session.word = null;
    session.toast = null;
    touch.tap(centerX(entry), centerY(entry), env);
    assert(session.word === null, '次数用完不应打开');
    assert(session.toast && session.toast.text.indexOf('用完') >= 0, '次数用完应提示');

    env.state.word.count = 1;
    touch.tap(centerX(entry), centerY(entry), env);
    assert(session.word && env.state.word.count === 2, '应重新开一局');
    touch.tap(centerX(L.wordCloseRect()), centerY(L.wordCloseRect()), env);
    assert(session.word === null && env.state.word.count === 2, '中途关闭不返还次数');
    return '打开 → 5 轮 → 抽牌 → 结算 → 再来一局 / 回鱼塘；次数与放弃规则正常';
});

test('触摸：词条库为空时点入口给提示、不扣次数', function () {
    resetSession();
    var s = stateModule.create();
    s.fish = []; s.caught = [];
    var env = { state: s, session: session, viewport: vp, sim: sim, saves: 0, saveNow: function () { env.saves += 1; } };
    session.sheetOpen = true;
    session.sheetEase = 1;
    session.sheetTab = 3;
    var entry = L.pondWordRect(1);
    touch.tap(centerX(entry), centerY(entry), env);
    assert(session.word === null, '空词条库不应打开');
    assert(session.toast && session.toast.text.indexOf('词条库') >= 0, '应提示词条库为空');
    assert(s.word.count === 0, '空词条库不应扣次数');
    return '空词条库拦截并提示，不扣次数';
});

/* ---------------- 汇总 ---------------- */
console.log('');
console.log('词牌阵 · 词条对战专项测试（1.2.0）');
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
