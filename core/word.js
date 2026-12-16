/* ============================================================
 * core/word.js · 词牌阵（1.1.0，简单版小丑牌）
 *
 * 纯逻辑、不碰 canvas / wx：
 *   每日次数 → 开局（定主路 / 发 3 张）→ 选牌 / 换一批 → 5 张选满结算
 *   算分 =（基础筹码 + Σ等级 × 20）× 牌型倍率 × 金鳞 × 龙鳞 × 三才
 *
 * 规则细节：
 *   - 龙鳞 dragon_scale 是百搭：可补同名张数、补同花的路、补三才缺的那个词条；
 *   - 双生 breed_twin：每有 1 张，结算时把「最后一张非双生牌」多复制 1 份；
 *   - 金鳞：每级让最终倍率 +12%；每张龙鳞额外 ×1.5；
 *   - 三才：神行 + 扶摇 + 拔山 各至少 1 张 → 额外 ×1.5（龙鳞可补缺）。
 * ============================================================ */

var cfg = require('../config/index.js');
var wallet = require('./wallet.js');

var W = cfg.word;

/* ---------------- 小工具 ---------------- */

function rnd(rng) {
    return (rng || Math.random)();
}

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function findTrait(id) {
    var list = (cfg.traits && cfg.traits.list) || [];
    for (var i = 0; i < list.length; i++) {
        if (list[i].id === id) return list[i];
    }
    return null;
}

function findRoad(id) {
    var list = W.roads || [];
    for (var i = 0; i < list.length; i++) {
        if (list[i].id === id) return list[i];
    }
    return null;
}

function roadOf(traitId) {
    return findRoad(W.traitRoad[traitId] || '');
}

function traitName(traitId) {
    var t = findTrait(traitId);
    return t ? t.name : traitId;
}

function lvLabel(lv) {
    var arr = (cfg.traits && cfg.traits.lvLabel) || ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];
    return arr[clamp(Math.round(lv || 1), 1, arr.length - 1)] || String(lv);
}

/** 牌面效果文案（词牌阵语境，不是鱼缸里的主游戏效果） */
function cardDesc(traitId, lv) {
    var tpl = (W.traitWordDesc && W.traitWordDesc[traitId]) || '';
    var g = Math.round((W.goldPerLv || 0) * (lv || 1) * 100);
    var chip = (lv || 1) * (W.levelChip || 20);
    return String(tpl)
        .replace(/\{g\}/g, String(g))
        .replace(/\{chip\}/g, String(chip));
}

function weightedPick(items, weightOf, rng) {
    var total = 0;
    var ws = [];
    for (var i = 0; i < items.length; i++) {
        var w = Math.max(0, weightOf(items[i], i));
        ws.push(w);
        total += w;
    }
    if (total <= 0) return items[Math.floor(rnd(rng) * items.length) % items.length];
    var roll = rnd(rng) * total;
    for (var k = 0; k < items.length; k++) {
        roll -= ws[k];
        if (roll < 0) return items[k];
    }
    return items[items.length - 1];
}

/* ---------------- 日期 / 每日次数 ---------------- */

function dayKey(now) {
    var d = new Date(now == null ? Date.now() : now);
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function defaultWord() {
    return {
        day: 0,
        count: 0,
        best: 0,
        bestHand: '',
        total: 0,
        tiers: { bronze: 0, silver: 0, gold: 0, rainbow: 0 }
    };
}

function ensureDay(state, now) {
    if (!state.word || typeof state.word !== 'object') state.word = defaultWord();
    var w = state.word;
    if (!w.tiers) w.tiers = { bronze: 0, silver: 0, gold: 0, rainbow: 0 };
    if (typeof w.bestHand !== 'string') w.bestHand = '';
    var k = dayKey(now);
    if (w.day !== k) {
        w.day = k;
        w.count = 0;
    }
    return w;
}

function attemptsLeft(state, now) {
    var w = ensureDay(state, now);
    return Math.max(0, (W.dailyLimit || 0) - (w.count || 0));
}

/* ---------------- 抽牌 ---------------- */

/** 每局随机 2 条主路（按 roadWeight 抽，去重） */
function rollMainRoads(rng) {
    var pool = (W.roads || []).slice();
    var want = Math.min(W.mainRoads || 2, pool.length);
    var picked = [];
    while (picked.length < want && pool.length) {
        var pick = weightedPick(pool, function (r) {
            return (W.roadWeight && W.roadWeight[r.id] != null) ? W.roadWeight[r.id] : 1;
        }, rng);
        picked.push(pick.id);
        pool = pool.filter(function (r) { return r.id !== pick.id; });
    }
    return picked;
}

/** 按 lvWeights 抽一个等级 L1~L5 */
function rollLv(rng) {
    var list = W.lvWeights || [{ lv: 1, p: 1 }];
    var total = 0;
    for (var i = 0; i < list.length; i++) total += Math.max(0, list[i].p);
    if (total <= 0) return 1;
    var roll = rnd(rng) * total;
    for (var k = 0; k < list.length; k++) {
        roll -= Math.max(0, list[k].p);
        if (roll < 0) return clamp(list[k].lv, 1, 5);
    }
    return 1;
}

function roadWeightAt(roadId, mainRoads) {
    var base = (W.roadWeight && W.roadWeight[roadId] != null) ? W.roadWeight[roadId] : 1;
    return (mainRoads && mainRoads.indexOf(roadId) >= 0) ? base * (W.mainWeight || 2) : base;
}

/** 抽一个词条 id：先按路权重抽路，再在路内等概率抽词条 */
function rollTraitId(mainRoads, rng) {
    var roads = (W.roads || []).filter(function (r) { return r.traits && r.traits.length; });
    if (!roads.length) return 'gold_scale';
    var road = weightedPick(roads, function (r) { return roadWeightAt(r.id, mainRoads); }, rng);
    var traits = road.traits;
    return traits[Math.min(traits.length - 1, Math.floor(rnd(rng) * traits.length))];
}

function makeCard(traitId, lv) {
    var road = roadOf(traitId);
    return {
        traitId: traitId,
        lv: clamp(Math.round(lv || 1), 1, 5),
        road: road ? road.id : ''
    };
}

/** 发一轮牌：3 张（词条 + 等级）；连出 3 张同名时重摇一次，减少无意义选项 */
function makeOffer(mainRoads, rng) {
    var n = W.offerCount || 3;
    var offer = [];
    for (var i = 0; i < n; i++) {
        offer.push(makeCard(rollTraitId(mainRoads, rng), rollLv(rng)));
    }
    if (n >= 3 && offer[0].traitId === offer[1].traitId && offer[1].traitId === offer[2].traitId) {
        offer[1] = makeCard(rollTraitId(mainRoads, rng), rollLv(rng));
    }
    return offer;
}

/* ---------------- 算分 ---------------- */

function countOf(cards) {
    var counts = {};
    var dragon = 0;
    var roads = {};
    var all = {};
    for (var i = 0; i < cards.length; i++) {
        var id = cards[i].traitId;
        all[id] = (all[id] || 0) + 1;
        if (id === 'dragon_scale') {
            dragon++;
            continue;
        }
        counts[id] = (counts[id] || 0) + 1;
        var road = W.traitRoad[id] || '';
        if (road) roads[road] = (roads[road] || 0) + 1;
    }
    return { counts: counts, dragon: dragon, roads: roads, all: all };
}

/**
 * 判定牌型。cards 为已计入双生复制的「有效牌」。
 * 龙鳞按百搭处理：可以补同名张数 / 补同花的路 / 补三才。
 * 多个牌型同时满足时，按 W.patterns 的先后（倍率从高到低）取第一个。
 */
function detectPattern(cards, info) {
    info = info || countOf(cards);
    var counts = info.counts;
    var ids = Object.keys(counts);
    var dragon = info.dragon;
    var n = cards.length;
    var maxC = 0;
    for (var i = 0; i < ids.length; i++) maxC = Math.max(maxC, counts[ids[i]]);
    /* 全是龙鳞时，龙鳞自己也能凑同名 */
    var maxSame = ids.length ? maxC + dragon : dragon;

    var hasHouse = false;
    var hasTwoPair = false;
    for (var a = 0; a < ids.length; a++) {
        for (var b = a + 1; b < ids.length; b++) {
            var needTwo = Math.max(0, 2 - counts[ids[a]]) + Math.max(0, 2 - counts[ids[b]]);
            if (needTwo <= dragon) hasTwoPair = true;
        }
    }
    for (var x = 0; x < ids.length; x++) {
        for (var y = 0; y < ids.length; y++) {
            if (x === y) continue;
            var needHouse = Math.max(0, 3 - counts[ids[x]]) + Math.max(0, 2 - counts[ids[y]]);
            if (needHouse <= dragon) hasHouse = true;
        }
    }

    var roadIds = Object.keys(info.roads);
    var hasFlush = n >= 5 && roadIds.length <= 1 && (roadIds.length === 1 || dragon > 0);
    /* 全是龙鳞时不算同花（会先命中五连） */

    var allIds = Object.keys(info.all);
    var hasAllDiff = allIds.length === n && n >= 5;

    var hit = {
        five: maxSame >= 5,
        four: maxSame >= 4,
        flush: hasFlush,
        house: hasHouse,
        three: maxSame >= 3,
        allDiff: hasAllDiff,
        twoPair: hasTwoPair,
        pair: maxSame >= 2,
        high: true
    };

    for (var p = 0; p < W.patterns.length; p++) {
        var pat = W.patterns[p];
        if (hit[pat.id]) return pat;
    }
    return W.patterns[W.patterns.length - 1];
}

/**
 * 评估一组已选词条牌 → 完整算分明细。
 * 返回 { cards, effective, twinCopies, counts, dragonCount, pattern, baseChip,
 *        levelChips, chips, goldLv, goldMult, dragonMult, sanCai, sanCaiMult,
 *        mult, score, tags }
 */
function evaluate(picked) {
    var cards = (picked || []).map(function (c) {
        return makeCard(c.traitId, c.lv);
    });

    /* 双生：每张双生把最后一张非双生牌多复制 1 份 */
    var twinCount = 0;
    for (var i = 0; i < cards.length; i++) {
        if (cards[i].traitId === 'breed_twin') twinCount++;
    }
    var effective = cards.slice();
    var twinSource = null;
    if (twinCount > 0 && cards.length > 0) {
        for (var j = cards.length - 1; j >= 0; j--) {
            if (cards[j].traitId !== 'breed_twin') { twinSource = cards[j]; break; }
        }
        if (!twinSource) twinSource = cards[cards.length - 1];
        for (var k = 0; k < twinCount; k++) {
            effective.push(makeCard(twinSource.traitId, twinSource.lv));
        }
    }

    var baseChip = W.baseChip || 100;
    var levelChips = 0;
    var goldLv = 0;
    var dragonCount = 0;
    for (var e = 0; e < effective.length; e++) {
        levelChips += effective[e].lv * (W.levelChip || 20);
        if (effective[e].traitId === 'gold_scale') goldLv += effective[e].lv;
        if (effective[e].traitId === 'dragon_scale') dragonCount++;
    }
    var chips = baseChip + levelChips;

    var info = countOf(effective);
    var pattern = detectPattern(effective, info);

    /* 三才：神行 / 扶摇 / 拔山 各 ≥1，缺的可以用龙鳞补 */
    var san = (W.sanCai && W.sanCai.traits) || [];
    var missing = 0;
    for (var s = 0; s < san.length; s++) {
        if (!info.counts[san[s]]) missing++;
    }
    var sanCai = san.length > 0 && missing <= dragonCount;

    var goldMult = 1 + (W.goldPerLv || 0) * goldLv;
    var dragonMult = dragonCount > 0 ? (W.dragonMult || 1.5) : 1;
    var sanCaiMult = sanCai ? ((W.sanCai && W.sanCai.mult) || 1.5) : 1;
    var mult = pattern.mult * goldMult * dragonMult * sanCaiMult;
    var score = Math.max(1, Math.round(chips * mult));

    var tags = [];
    if (sanCai) tags.push('三才');
    if (dragonCount > 0) tags.push('化龙');
    if (goldLv > 0) tags.push('金鳞');
    if (twinCount > 0) tags.push('双生');

    return {
        cards: cards,
        effective: effective,
        twinCopies: twinCount,
        twinSource: twinSource ? twinSource.traitId : '',
        counts: info.counts,
        dragonCount: dragonCount,
        pattern: { id: pattern.id, name: pattern.name, mult: pattern.mult },
        baseChip: baseChip,
        levelChips: levelChips,
        chips: chips,
        goldLv: goldLv,
        goldMult: goldMult,
        dragonMult: dragonMult,
        sanCai: sanCai,
        sanCaiMult: sanCaiMult,
        mult: mult,
        score: score,
        tags: tags
    };
}

/** 分数 → 档位（取第一个达标的，tiers 按高到低排） */
function tierOf(score) {
    var tiers = W.tiers || [];
    for (var i = 0; i < tiers.length; i++) {
        if (score >= (tiers[i].minScore || 0)) return tiers[i];
    }
    return tiers[tiers.length - 1] || {
        key: 'bronze', name: '铜牌', minScore: 0, coins: 0, bait: 0, oyster: 0
    };
}

/* ---------------- 一局 ---------------- */

/**
 * 开局：扣一次今日次数，抽主路，发第一轮 3 张牌。
 * 返回 { ok:true, run } 或 { ok:false, reason:'limit' }
 */
function start(state, now, rng) {
    var w = ensureDay(state, now);
    if ((w.count || 0) >= (W.dailyLimit || 0)) return { ok: false, reason: 'limit' };
    w.count = (w.count || 0) + 1;

    var r = rng || Math.random;
    var mainRoads = rollMainRoads(r);
    var run = {
        open: true,
        phase: 'pick',
        round: 0,
        cards: [],
        offer: makeOffer(mainRoads, r),
        rerollsLeft: W.rerolls || 0,
        mainRoads: mainRoads,
        result: null,
        offerAnim: 0,
        doneAnim: 0,
        t: 0,
        rng: r
    };
    return { ok: true, run: run };
}

/**
 * 选一张牌收入牌阵：round+1，发下一轮；选满 5 张自动结算。
 * 返回 { ok, card, finished, result } 或 { ok:false, reason }
 */
function pick(state, run, idx, now) {
    if (!run || !run.open) return { ok: false, reason: 'closed' };
    if (run.phase !== 'pick') return { ok: false, reason: 'done' };
    if (idx == null || idx < 0 || idx >= run.offer.length) return { ok: false, reason: 'range' };

    var card = makeCard(run.offer[idx].traitId, run.offer[idx].lv);
    run.cards.push(card);
    run.round = run.cards.length;
    run.offerAnim = 0;

    if (run.round >= (W.picks || 5)) {
        run.phase = 'done';
        run.offer = [];
        run.doneAnim = 0;
        run.result = settle(state, run, now);
        return { ok: true, card: card, finished: true, result: run.result };
    }
    run.offer = makeOffer(run.mainRoads, run.rng || Math.random);
    return { ok: true, card: card, finished: false, result: null };
}

/** 换一批：用一次全局限额，重发 3 张 */
function reroll(run) {
    if (!run || !run.open || run.phase !== 'pick') return { ok: false, reason: 'phase' };
    if ((run.rerollsLeft || 0) <= 0) return { ok: false, reason: 'no_reroll' };
    run.rerollsLeft -= 1;
    run.offer = makeOffer(run.mainRoads, run.rng || Math.random);
    run.offerAnim = 0;
    return { ok: true, offer: run.offer };
}

/**
 * 结算：算分 → 定档 → 发奖 → 写 state.word 最佳纪录。
 * 只能结一次（run.result 已有就直接返回）。
 */
function settle(state, run, now) {
    if (run.result) return run.result;

    var ev = evaluate(run.cards);
    var tier = tierOf(ev.score);
    var coins = tier.coins || 0;
    var bait = tier.bait || 0;
    var oyster = tier.oyster || 0;

    wallet.add(state, 'fish', coins, 'word:' + tier.key);
    if (!state.bag) state.bag = { bait: 0, oyster: 0, pearl: 0 };
    state.bag.bait = (state.bag.bait || 0) + bait;
    state.bag.oyster = (state.bag.oyster || 0) + oyster;

    var w = ensureDay(state, now);
    w.total = (w.total || 0) + 1;
    var isBest = ev.score > (w.best || 0);
    if (isBest) {
        w.best = ev.score;
        var bits = [ev.pattern.name];
        if (ev.sanCai) bits.push('三才');
        if (ev.goldLv > 0) bits.push('金鳞');
        if (ev.dragonCount > 0) bits.push('化龙');
        if (ev.twinCopies > 0) bits.push('双生');
        w.bestHand = bits.join(' · ');
    }
    w.tiers = w.tiers || { bronze: 0, silver: 0, gold: 0, rainbow: 0 };
    w.tiers[tier.key] = (w.tiers[tier.key] || 0) + 1;

    var out = {
        evaluate: ev,
        tier: {
            key: tier.key, name: tier.name, minScore: tier.minScore || 0,
            coins: coins, bait: bait, oyster: oyster
        },
        reward: { key: tier.key, name: tier.name, coins: coins, bait: bait, oyster: oyster },
        isBest: isBest,
        settled: true
    };
    run.result = out;
    return out;
}

/** 结果给分享/Toast用的一行小标题 */
function resultTitle(result) {
    if (!result || !result.evaluate) return '';
    var ev = result.evaluate;
    var s = ev.pattern.name + ' ×' + ev.pattern.mult;
    if (ev.sanCai) s += ' · 三才 ×' + ev.sanCaiMult;
    if (ev.goldLv > 0) s += ' · 金鳞 +' + Math.round((ev.goldMult - 1) * 100) + '%';
    if (ev.dragonCount > 0) s += ' · 化龙 ×' + ev.dragonMult;
    return s;
}

module.exports = {
    dayKey: dayKey,
    defaultWord: defaultWord,
    ensureDay: ensureDay,
    attemptsLeft: attemptsLeft,

    findTrait: findTrait,
    findRoad: findRoad,
    roadOf: roadOf,
    traitName: traitName,
    lvLabel: lvLabel,
    cardDesc: cardDesc,

    rollMainRoads: rollMainRoads,
    rollLv: rollLv,
    rollTraitId: rollTraitId,
    makeOffer: makeOffer,
    makeCard: makeCard,

    evaluate: evaluate,
    tierOf: tierOf,
    resultTitle: resultTitle,

    start: start,
    pick: pick,
    reroll: reroll,
    settle: settle,

    /* 测试 / 调试用常量出口 */
    DAILY_LIMIT: W.dailyLimit,
    PICKS: W.picks
};
