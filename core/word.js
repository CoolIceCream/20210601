/* ============================================================
 * core/word.js · 词牌阵 · 词条对战（1.2.0）
 *
 * 纯逻辑、不碰 canvas / wx：
 *   词库（来自已有小鱼的词条 + 对战赢来的牌）→ 开局 → 每轮从词库里 3 选 1
 *   → NPC 同步出 1 张 → 比当前牌阵总分 → 5 轮后比最终总分
 *   → 赢了从对手 5 张牌里抽 1 张收入词库
 *   → 按胜场发 1 条鱼苗（稀有度看胜场，鱼种随机，词条从对手词库随机抽，最多 3 条）
 *
 * 算分沿用 1.1.0：
 *   得分 =（100 + Σ等级 × 20）× 牌型倍率 × 金鳞 × 龙鳞 × 三才
 *   龙鳞百搭、双生复制末牌、神行+扶摇+拔山 = 三才 ×1.5。
 *
 * 对手扩展：run.npcHand 是每轮对手出的牌；现在由 npcChoose 按难度曲线生成，
 * 以后接真人匹配时，把真人 5 轮出的牌按顺序写进 run.npcHand 即可复用整套结算。
 * ============================================================ */

var cfg = require('../config/index.js');
var shop = require('./shop.js');
var fishLib = require('./fish.js');
var codex = require('./codex.js');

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

function shuffle(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(rnd(rng) * (i + 1));
        var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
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
        wins: 0,
        fries: { R: 0, SR: 0, SSR: 0 },
        extras: []
    };
}

function ensureDay(state, now) {
    if (!state.word || typeof state.word !== 'object') state.word = defaultWord();
    var w = state.word;
    if (!w.fries || typeof w.fries !== 'object') w.fries = { R: 0, SR: 0, SSR: 0 };
    if (!w.fries.R) w.fries.R = 0;
    if (!w.fries.SR) w.fries.SR = 0;
    if (!w.fries.SSR) w.fries.SSR = 0;
    if (!Array.isArray(w.extras)) w.extras = [];
    if (typeof w.bestHand !== 'string') w.bestHand = '';
    if (typeof w.wins !== 'number') w.wins = 0;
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

/* ---------------- 词条库（来自已有的小鱼 + 对战赢来的牌）---------------- */

function makeCard(traitId, lv) {
    var road = roadOf(traitId);
    return {
        traitId: traitId,
        lv: clamp(Math.round(lv || 1), 1, 5),
        road: road ? road.id : ''
    };
}

/**
 * 词条库：把玩家已有的鱼（鱼缸里的 + 鱼篓里的）身上的词条各变成一张词条牌，
 * 再加上对战赢来、存进 state.word.extras 的牌。
 * 返回去重后的列表（同词条同等级只列一张，copies 记录拥有几条）。
 */
function libraryOf(state) {
    var map = {};
    var out = [];

    function add(id, lv, src) {
        if (!findTrait(id)) return;
        lv = clamp(Math.round(lv || 1), 1, 5);
        var key = id + '|' + lv;
        if (!map[key]) {
            var c = makeCard(id, lv);
            c.copies = 0;
            c.srcs = {};
            map[key] = c;
            out.push(c);
        }
        map[key].copies += 1;
        map[key].srcs[src] = 1;
    }

    function addFish(f) {
        if (!f || !f.traits || !f.traits.length) return;
        for (var i = 0; i < f.traits.length; i++) {
            var t = f.traits[i];
            add(t.id || t.traitId, fishLib.traitLvOf(t), 'fish');
        }
    }

    var list = state.fish || [];
    for (var i = 0; i < list.length; i++) addFish(list[i]);
    var caught = state.caught || [];
    for (var j = 0; j < caught.length; j++) addFish(caught[j]);

    var w = state.word || {};
    var extras = Array.isArray(w.extras) ? w.extras : [];
    for (var k = 0; k < extras.length; k++) {
        var ex = extras[k];
        if (!ex) continue;
        add(ex.traitId || ex.id, ex.lv, 'steal');
    }
    return out;
}

/** 从词条库里抽 3 张可选牌（不够 3 张就重复补满） */
function makeLibraryOffer(lib, rng) {
    var n = W.offerCount || 3;
    if (!lib || !lib.length) return [];
    var pool = shuffle(lib.slice(), rng);
    var offer = [];
    for (var i = 0; i < n; i++) {
        var src = pool[i % pool.length];
        offer.push(makeCard(src.traitId, src.lv));
    }
    return offer;
}

/* ---------------- 牌型 / 算分 ---------------- */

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

/** 评估一组已选词条牌 → 完整算分明细 */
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

/* ---------------- NPC 出牌 ---------------- */

function rollLvFrom(weights, rng) {
    var list = weights && weights.length ? weights : [{ lv: 1, p: 1 }];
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

function npcRoadWeight(roadId) {
    if (roadId === 'dragon') return W.npcDragonWeight != null ? W.npcDragonWeight : 0.12;
    return (W.roadWeight && W.roadWeight[roadId] != null) ? W.roadWeight[roadId] : 1;
}

function rollNpcTraitId(rng) {
    var roads = (W.roads || []).filter(function (r) { return r.traits && r.traits.length; });
    if (!roads.length) return 'gold_scale';
    var road = weightedPick(roads, function (r) { return npcRoadWeight(r.id); }, rng);
    var traits = road.traits;
    return traits[Math.min(traits.length - 1, Math.floor(rnd(rng) * traits.length))];
}

function roundCfg(roundIdx) {
    var list = W.rounds || [];
    if (!list.length) return { tag: '', lvWeights: [{ lv: 1, p: 1 }] };
    return list[Math.min(roundIdx, list.length - 1)];
}

/** NPC 每轮发 3 张候选牌，挑一张让「自己当前牌阵得分」最高的 */
function npcChoose(run, roundIdx, rng) {
    var rc = roundCfg(roundIdx);
    var n = W.offerCount || 3;
    var offers = [];
    for (var i = 0; i < n; i++) {
        offers.push(makeCard(rollNpcTraitId(rng), rollLvFrom(rc.lvWeights, rng)));
    }
    if (n >= 3 && offers[0].traitId === offers[1].traitId && offers[1].traitId === offers[2].traitId) {
        offers[1] = makeCard(rollNpcTraitId(rng), rollLvFrom(rc.lvWeights, rng));
    }
    var best = offers[0];
    var bestScore = -1;
    for (var k = 0; k < offers.length; k++) {
        var sc = evaluate(run.npcHand.concat([offers[k]])).score;
        if (sc > bestScore) {
            bestScore = sc;
            best = offers[k];
        }
    }
    return makeCard(best.traitId, best.lv);
}

/* ---------------- 奖励鱼苗 ---------------- */

function rarityForWins(wins) {
    var tiers = W.fryRarity || [];
    for (var i = 0; i < tiers.length; i++) {
        if ((wins || 0) >= (tiers[i].minWins || 0)) return tiers[i].rarity;
    }
    return 'R';
}

/**
 * 发一条奖励鱼苗：
 *   - 稀有度由胜场决定（0-2 R / 3-4 SR / 5 SSR）
 *   - 鱼种在该稀有度里随机（走商店同一套 rollInRarity）
 *   - 词条从对手出的词库（npcPool）随机抽，最多 traitLimit(3) 条
 *     （只抽该鱼种允许的词条，等级限制在鱼种上限内）
 */
function makeRewardFry(state, npcPool, wins, rng) {
    var rarity = rarityForWins(wins);
    var sp = shop.rollInRarity(rarity, rng);
    var T = cfg.traits || {};
    var maxLv = (T.maxLv && T.maxLv[sp.rarity]) || 3;
    var slots = (T.slots && T.slots[sp.rarity]) || 1;
    var limit = W.traitLimit || 3;

    var traits = [];
    if (!sp.predator) {
        var pool = shuffle((npcPool || []).slice(), rng);
        var seen = {};
        for (var i = 0; i < pool.length && traits.length < limit; i++) {
            var c = pool[i];
            var def = findTrait(c.traitId);
            if (!def || seen[c.traitId]) continue;
            if (def.only && def.only.indexOf(sp.id) < 0) continue;
            seen[c.traitId] = 1;
            traits.push({ id: c.traitId, lv: clamp(Math.round(c.lv || 1), 1, maxLv) });
        }
        if (!traits.length) traits = fishLib.rollTraits(sp) || [];
    }

    var gcfg = (cfg.pond && cfg.pond.game && cfg.pond.game.fryGrowth) || { min: 4, max: 32 };
    var growth = Math.round(gcfg.min + rnd(rng) * (gcfg.max - gcfg.min));
    var cap = traits.length > slots ? Math.min(limit, traits.length) : 0;
    var f = fishLib.create(sp.id, { growth: growth, traits: traits, traitCap: cap });

    if (!state.caught) state.caught = [];
    state.caught.push(f);
    codex.mark(state, sp.id);

    return {
        fishId: f.id,
        speciesId: sp.id,
        name: sp.name,
        rarity: sp.rarity,
        growth: f.growth,
        traits: f.traits.map(function (t) { return { id: t.id, lv: t.lv }; })
    };
}

/* ---------------- 一局 ---------------- */

/**
 * 开局：扣一次今日次数，抽第一轮 3 张词条牌（来自自己的词条库）。
 * 返回 { ok:true, run } 或 { ok:false, reason:'limit'|'no_lib' }
 */
function start(state, now, rng) {
    var w = ensureDay(state, now);
    if ((w.count || 0) >= (W.dailyLimit || 0)) return { ok: false, reason: 'limit' };
    var lib = libraryOf(state);
    if (!lib.length) return { ok: false, reason: 'no_lib' };
    w.count = (w.count || 0) + 1;

    var r = rng || Math.random;
    var run = {
        open: true,
        phase: 'pick',
        round: 0,
        hand: [],
        npcHand: [],
        wins: 0,
        history: [],
        lastRound: null,
        offers: makeLibraryOffer(lib, r),
        libCount: lib.length,
        npc: { name: W.npcName || '牌桌老龟', mode: 'npc' },
        result: null,
        offerAnim: 0,
        doneAnim: 0,
        stealAnim: 0,
        stealIdx: -1,
        t: 0,
        rng: r
    };
    return { ok: true, run: run };
}

/**
 * 选一张牌：加入牌阵 → NPC 出这轮的第 5 张牌 → 比当前总分记胜场 → 下一轮 / 结算。
 * 返回 { ok, card, round, finished, result } 或 { ok:false, reason }
 */
function pick(state, run, idx, now) {
    if (!run || !run.open) return { ok: false, reason: 'closed' };
    if (run.phase !== 'pick') return { ok: false, reason: 'phase' };
    if (idx == null || idx < 0 || idx >= run.offers.length) return { ok: false, reason: 'range' };

    var r = run.rng || Math.random;
    var card = makeCard(run.offers[idx].traitId, run.offers[idx].lv);
    run.hand.push(card);
    run.offerAnim = 0;

    var roundIdx = run.hand.length - 1;
    var npcCard = npcChoose(run, roundIdx, r);
    run.npcHand.push(npcCard);

    var evP = evaluate(run.hand);
    var evN = evaluate(run.npcHand);
    var winRound = evP.score > evN.score;
    if (winRound) run.wins = (run.wins || 0) + 1;

    var roundInfo = {
        round: roundIdx + 1,
        pCard: card,
        nCard: npcCard,
        pScore: evP.score,
        nScore: evN.score,
        pPattern: evP.pattern.name,
        nPattern: evN.pattern.name,
        win: winRound
    };
    run.history.push(roundInfo);
    run.lastRound = roundInfo;
    run.round = run.hand.length;

    if (run.hand.length >= (W.picks || 5)) {
        run.offers = [];
        run.result = finish(state, run, now, r);
        if (run.result.win) {
            run.phase = 'steal';
            run.stealAnim = 0;
        } else {
            run.phase = 'done';
            run.doneAnim = 0;
        }
        return { ok: true, card: card, round: roundInfo, finished: true, result: run.result };
    }

    var lib = libraryOf(state);
    run.libCount = lib.length;
    run.offers = makeLibraryOffer(lib, r);
    return { ok: true, card: card, round: roundInfo, finished: false, result: null };
}

/** 结算：比最终分、发鱼苗、写 state.word 纪录（只能结一次） */
function finish(state, run, now, rng) {
    if (run.result) return run.result;
    var evP = evaluate(run.hand);
    var evN = evaluate(run.npcHand);
    var win = evP.score > evN.score;
    var wins = run.wins || 0;
    var rarity = rarityForWins(wins);
    var w = ensureDay(state, now);

    var reward = makeRewardFry(state, run.npcHand, wins, rng || run.rng || Math.random);

    w.total = (w.total || 0) + 1;
    if (win) w.wins = (w.wins || 0) + 1;
    w.fries[rarity] = (w.fries[rarity] || 0) + 1;

    var isBest = evP.score > (w.best || 0);
    if (isBest) {
        w.best = evP.score;
        var bits = [evP.pattern.name];
        if (evP.sanCai) bits.push('三才');
        if (evP.goldLv > 0) bits.push('金鳞');
        if (evP.dragonCount > 0) bits.push('化龙');
        if (evP.twinCopies > 0) bits.push('双生');
        w.bestHand = bits.join(' · ');
    }

    return {
        evaluate: evP,
        npcEvaluate: evN,
        pScore: evP.score,
        nScore: evN.score,
        win: win,
        wins: wins,
        roundsTotal: run.hand.length,
        rarity: rarity,
        fry: reward,
        isBest: isBest,
        stolen: null,
        settled: true
    };
}

/** 胜利后从对手 5 张牌里选 1 张收入词条库；idx 传 null 表示不要 */
function steal(state, run, idx, now) {
    if (!run || run.phase !== 'steal') return { ok: false, reason: 'phase' };
    if (idx == null) {
        run.phase = 'done';
        run.doneAnim = 0;
        return { ok: true, card: null };
    }
    if (idx < 0 || idx >= run.npcHand.length) return { ok: false, reason: 'range' };
    var card = makeCard(run.npcHand[idx].traitId, run.npcHand[idx].lv);
    var w = ensureDay(state, now);
    w.extras.push({ traitId: card.traitId, lv: card.lv });
    run.stealIdx = idx;
    if (run.result) run.result.stolen = card;
    run.phase = 'done';
    run.doneAnim = 0;
    return { ok: true, card: card };
}

function skipSteal(run) {
    return steal(null, run, null, Date.now());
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

    makeCard: makeCard,
    libraryOf: libraryOf,
    makeLibraryOffer: makeLibraryOffer,
    rollLvFrom: rollLvFrom,
    npcChoose: npcChoose,
    roundCfg: roundCfg,

    evaluate: evaluate,
    rarityForWins: rarityForWins,
    makeRewardFry: makeRewardFry,
    resultTitle: resultTitle,

    start: start,
    pick: pick,
    finish: finish,
    steal: steal,
    skipSteal: skipSteal,

    /* 测试 / 调试用常量出口 */
    DAILY_LIMIT: W.dailyLimit,
    PICKS: W.picks
};
