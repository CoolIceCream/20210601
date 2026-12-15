/* ============================================================
 * core/sports.js · 小鱼运动会（0.30.0）
 *
 * 纯逻辑、不碰 canvas / wx：运动属性、NPC 生成、三项比赛、
 * 积分与奖励、每日次数。界面层只负责画和把触摸转成下面这些函数调用。
 *
 * 三项比赛，每项 4 支队伍（玩家 1 条 + 3 条 NPC）：
 *   race     游泳竞速：4 条同场，连点攒 surge 提速
 *   jump     鲤跃龙门：每队 2 次取最高；玩家按住蓄力、松手起跳
 *   grapple  搏斗：4 队单败淘汰（半决赛 → 决赛 / 季军赛），连点拔河
 *
 * 名次积分 4/3/2/1，三项总积分 3~12 决定奖牌与奖励。
 * ============================================================ */

var cfg = require('../config/index.js');
var fishLib = require('./fish.js');
var wallet = require('./wallet.js');

var S = cfg.sports;

/* ---------------- 小工具 ---------------- */

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function rnd(rng) {
    return (rng || Math.random)();
}

function between(rng, lo, hi) {
    return lo + (hi - lo) * rnd(rng);
}

function eventIds() {
    return S.events.map(function (e) { return e.id; });
}

function eventCfg(id) {
    for (var i = 0; i < S.events.length; i++) {
        if (S.events[i].id === id) return S.events[i];
    }
    return null;
}

function eventIndex(id) {
    for (var i = 0; i < S.events.length; i++) {
        if (S.events[i].id === id) return i;
    }
    return -1;
}

function pointsFor(rank) {
    var arr = S.points || [4, 3, 2, 1];
    var i = Math.max(0, Math.min(arr.length - 1, (rank || 1) - 1));
    return arr[i] || 0;
}

/* ---------------- 日期 / 每日次数 ---------------- */

function dayKey(now) {
    var d = new Date(now == null ? Date.now() : now);
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function defaultSports() {
    return {
        day: 0, count: 0, best: 0, total: 0,
        medals: { gold: 0, silver: 0, bronze: 0 }
    };
}

function ensureDay(state, now) {
    if (!state.sports || typeof state.sports !== 'object') state.sports = defaultSports();
    var sp = state.sports;
    if (!sp.medals) sp.medals = { gold: 0, silver: 0, bronze: 0 };
    var k = dayKey(now);
    if (sp.day !== k) {
        sp.day = k;
        sp.count = 0;
    }
    return sp;
}

function attemptsLeft(state, now) {
    var sp = ensureDay(state, now);
    return Math.max(0, (S.dailyLimit || 0) - (sp.count || 0));
}

function consumeAttempt(state, now) {
    var sp = ensureDay(state, now);
    if ((sp.count || 0) >= (S.dailyLimit || 0)) return false;
    sp.count = (sp.count || 0) + 1;
    return true;
}

/* ---------------- 运动属性 ---------------- */

/** 物种擅长本项目时的加成（1.15 或 1） */
function fitOf(f, eventId) {
    if (!f) return 1;
    var sp = fishLib.speciesById(f.speciesId);
    return sp.sport === eventId ? 1 + S.fitBonus : 1;
}

/** 对应词条加成（百分点） */
function traitPctOf(f, eventId) {
    var ev = eventCfg(eventId);
    if (!ev) return 0;
    return fishLib.traitEffect(f, ev.trait);
}

/**
 * 一条鱼在某个项目的运动能力（约 60~180）：
 *   100 × 稀有度 × 成长(70%~100%) × 物种擅长 × 进化 × (1 + 对应词条%)
 */
function powerOf(f, eventId) {
    if (!f) return 0;
    var sp = fishLib.speciesById(f.speciesId);
    var g = clamp((f.growth || 0) / 100, 0, 1);
    var k = (S.rarityMul && S.rarityMul[sp.rarity]) || 1;
    var gk = S.growthFloor + (1 - S.growthFloor) * g;
    var evo = 1 + fishLib.evoOf(f) * S.evoBonus;
    var pct = traitPctOf(f, eventId);
    return 100 * k * gk * fitOf(f, eventId) * evo * (1 + pct / 100);
}

/** 仓库里可报名的鱼（返回运动面板用的列表项） */
function candidates(state) {
    var out = [];
    var list = state.caught || [];
    for (var i = 0; i < list.length; i++) {
        var f = list[i];
        var sp = fishLib.speciesById(f.speciesId);
        var powers = {};
        for (var k = 0; k < S.events.length; k++) {
            powers[S.events[k].id] = powerOf(f, S.events[k].id);
        }
        var bestEv = S.events[0].id;
        var bestP = 0;
        for (var j = 0; j < S.events.length; j++) {
            if (powers[S.events[j].id] > bestP) {
                bestP = powers[S.events[j].id];
                bestEv = S.events[j].id;
            }
        }
        out.push({
            fish: f,
            id: f.id,
            species: sp,
            name: sp.name,
            growth: Math.round(f.growth || 0),
            rarity: sp.rarity,
            powers: powers,
            bestEvent: bestEv
        });
    }
    return out;
}

function findCaught(state, fishId) {
    var list = state.caught || [];
    for (var i = 0; i < list.length; i++) {
        if (list[i].id === fishId) return list[i];
    }
    return null;
}

/**
 * 自动推荐阵容：在仓库里给三项各挑一条不同的鱼，使三项战力之和最大。
 * 每条鱼只取它在各项目里最强的 3 个候选，再穷举组合（最多 9 选 3），
 * 仓库鱼多时也不会卡。
 */
function autoPick(state) {
    var list = candidates(state);
    var ids = eventIds();
    if (list.length < 3) return null;

    /* 每个项目取该项战力最高的前 4 条（按索引去重） */
    var top = {};
    for (var e = 0; e < ids.length; e++) {
        var evId = ids[e];
        var sorted = list.slice().sort(function (a, b) {
            return b.powers[evId] - a.powers[evId];
        });
        top[evId] = sorted.slice(0, 4);
    }

    var best = null;
    var bestScore = -1;
    function consider(a, b, c) {
        if (!a || !b || !c) return;
        if (a.id === b.id || a.id === c.id || b.id === c.id) return;
        var s = a.powers[ids[0]] + b.powers[ids[1]] + c.powers[ids[2]];
        if (s > bestScore) {
            bestScore = s;
            best = {};
            best[ids[0]] = a.id;
            best[ids[1]] = b.id;
            best[ids[2]] = c.id;
        }
    }
    var A = top[ids[0]], B = top[ids[1]], C = top[ids[2]];
    for (var i = 0; i < A.length; i++) {
        for (var j = 0; j < B.length; j++) {
            for (var k = 0; k < C.length; k++) {
                consider(A[i], B[j], C[k]);
            }
        }
    }
    return best;
}

/** 阵容校验：三项都选了鱼、都在仓库里、且三条互不重复 */
function validateLineup(state, pick) {
    pick = pick || {};
    var ids = eventIds();
    var used = {};
    for (var i = 0; i < ids.length; i++) {
        var fid = pick[ids[i]];
        if (!fid) return { ok: false, reason: 'empty', event: ids[i] };
        if (used[fid]) return { ok: false, reason: 'dup', event: ids[i] };
        var f = findCaught(state, fid);
        if (!f) return { ok: false, reason: 'gone', event: ids[i] };
        used[fid] = 1;
    }
    return { ok: true };
}

/* ---------------- NPC 与比赛创建 ---------------- */

function pickNpcSpecies(rng, eventId) {
    var list = cfg.species.filter(function (sp) { return !sp.predator; });
    /* 40% 概率挑一条擅长本项目的鱼，让对手看起来更合理 */
    if (rnd(rng) < 0.40) {
        var fit = list.filter(function (sp) { return sp.sport === eventId; });
        if (fit.length) return fit[Math.floor(rnd(rng) * fit.length) % fit.length];
    }
    return list[Math.floor(rnd(rng) * list.length) % list.length];
}

function makeNpcEntrant(eventId, power, team, rng) {
    var sp = pickNpcSpecies(rng, eventId);
    return {
        id: 'npc_' + team + '_' + Math.floor(rnd(rng) * 1e6),
        isPlayer: false,
        name: sp.name,
        speciesId: sp.id,
        growth: Math.round(between(rng, 35, 100)),
        power: power,
        team: team
    };
}

function makePlayerEntrant(f, eventId) {
    var sp = fishLib.speciesById(f.speciesId);
    return {
        id: 'me',
        isPlayer: true,
        name: sp.name,
        speciesId: sp.id,
        growth: Math.round(f.growth || 0),
        evo: fishLib.evoOf(f),
        power: powerOf(f, eventId),
        team: '我的鱼',
        entryId: f.id
    };
}

function makeEntrants(state, eventId, pick, rng) {
    var f = findCaught(state, pick[eventId]);
    if (!f) return null;
    var player = makePlayerEntrant(f, eventId);
    var range = (S.npc.factors && S.npc.factors[eventId]) || [0.86, 1.10];
    var teams = (S.npc.teams || ['浪花队', '泡泡队', '珊瑚队']).slice();
    /* 洗牌取前 3 个队名 */
    for (var i = teams.length - 1; i > 0; i--) {
        var j = Math.floor(rnd(rng) * (i + 1));
        var t = teams[i]; teams[i] = teams[j]; teams[j] = t;
    }
    var others = [];
    for (var k = 0; k < 3; k++) {
        var fac = between(rng, range[0], range[1]);
        others.push(makeNpcEntrant(eventId, player.power * fac, teams[k], rng));
    }
    return { player: player, others: others };
}

/* ---------------- 游泳竞速 ---------------- */

function buildRace(ent, rng) {
    var list = [ent.player].concat(ent.others);
    var entrants = [];
    for (var i = 0; i < list.length; i++) {
        var e = list[i];
        entrants.push({
            id: e.id,
            isPlayer: e.isPlayer,
            name: e.name,
            team: e.isPlayer ? '我的鱼' : e.team,
            speciesId: e.speciesId,
            growth: e.growth,
            evo: e.evo || 0,
            power: e.power,
            dist: 0,
            speed: 0,
            aiBoost: e.isPlayer ? 0 : between(rng, S.race.aiMin, S.race.aiMax),
            aiPhase: rnd(rng) * 6.2832,
            finishT: 0,
            rank: 0
        });
    }
    return {
        id: 'race', type: 'race',
        over: false, t: 0, surge: 0, track: S.race.track,
        entrants: entrants, order: [], playerRank: 0,
        taps: 0
    };
}

function raceTap(ev) {
    if (!ev || ev.over) return false;
    ev.taps = (ev.taps || 0) + 1;
    ev.surge = Math.min(S.race.surgeMax, ev.surge + S.race.tapGain);
    return true;
}

function finishRace(ev) {
    if (ev.over) return;
    var rest = ev.entrants.filter(function (e) { return !e.rank; });
    rest.sort(function (a, b) {
        return (b.dist - a.dist) || (b.power - a.power);
    });
    for (var i = 0; i < rest.length; i++) {
        rest[i].rank = ev.order.length + 1;
        ev.order.push(rest[i].id);
    }
    for (var k = 0; k < ev.entrants.length; k++) {
        if (ev.entrants[k].isPlayer) ev.playerRank = ev.entrants[k].rank;
    }
    ev.over = true;
}

function raceStep(ev, dt) {
    if (!ev || ev.over) return;
    dt = clamp(dt, 0, 0.1);
    ev.t += dt;
    ev.surge = Math.max(0, ev.surge - S.race.surgeDecay * dt);

    var R = S.race;
    var finishers = [];
    for (var i = 0; i < ev.entrants.length; i++) {
        var e = ev.entrants[i];
        if (e.rank) continue;
        var base = e.power * R.baseSpeed;
        var mul;
        if (e.isPlayer) {
            mul = 1 + Math.min(ev.surge, R.surgeMax) * R.surgeMul;
        } else {
            mul = 1 + e.aiBoost + 0.035 * Math.sin(ev.t * 2.1 + e.aiPhase);
            if (mul < 0.6) mul = 0.6;
        }
        e.speed = base * mul;
        e.dist += e.speed * dt;
        if (e.dist >= R.track) {
            e.dist = R.track;
            finishers.push(e);
        }
    }
    /* 同一帧里冲线的按距离 / 战力排序 */
    if (finishers.length) {
        finishers.sort(function (a, b) { return (b.power - a.power) || (b.dist - a.dist); });
        for (var f = 0; f < finishers.length; f++) {
            if (finishers[f].rank) continue;
            finishers[f].finishT = ev.t;
            finishers[f].rank = ev.order.length + 1;
            ev.order.push(finishers[f].id);
        }
    }
    var allDone = true;
    for (var j = 0; j < ev.entrants.length; j++) {
        if (!ev.entrants[j].rank) { allDone = false; break; }
    }
    if (allDone || ev.t >= R.timeLimit) finishRace(ev);
}

/* ---------------- 鲤跃龙门 ---------------- */

function jumpCoef(charge) {
    var J = S.jump;
    var c = clamp(charge, 0, J.chargeMax);
    if (c <= J.perfectMin) {
        return J.lowCoef + (1 - J.lowCoef) * (c / J.perfectMin);
    }
    if (c <= J.perfectMax) {
        return 1 + J.perfectBoost * (1 - Math.abs(c - J.center) / (J.perfectMax - J.center));
    }
    return 1 - (1 - J.highCoef) * ((c - J.perfectMax) / (J.chargeMax - J.perfectMax));
}

function chargeVerdict(charge) {
    var J = S.jump;
    var c = clamp(charge, 0, J.chargeMax);
    if (c < J.perfectMin) return '不足';
    if (c > J.perfectMax) return '过载';
    if (Math.abs(c - J.center) <= 3.5) return '完美';
    return '不错';
}

function npcJumpVerdict(coef) {
    if (coef >= 1.09) return '完美';
    if (coef >= 0.96) return '不错';
    if (coef >= 0.86) return '一般';
    return '失手';
}

function buildJump(ent, rng) {
    var J = S.jump;
    var list = [ent.player].concat(ent.others);
    var entrants = [];
    for (var i = 0; i < list.length; i++) {
        var e = list[i];
        var o = {
            id: e.id, isPlayer: e.isPlayer, name: e.name,
            team: e.isPlayer ? '我的鱼' : e.team,
            speciesId: e.speciesId, growth: e.growth, evo: e.evo || 0, power: e.power,
            attempts: [], best: 0, bestCoef: 0
        };
        if (!e.isPlayer) {
            for (var k = 0; k < J.attempts; k++) {
                var coef = between(rng, J.npcMin, J.npcMax);
                var h = e.power * coef;
                o.attempts.push({ coef: coef, height: h, verdict: npcJumpVerdict(coef) });
                if (h > o.best) { o.best = h; o.bestCoef = coef; }
            }
        }
        entrants.push(o);
    }
    return {
        id: 'jump', type: 'jump',
        over: false, t: 0,
        entrants: entrants,
        player: entrants[0],
        holding: false,
        charge: 0,
        flying: null,
        flyT: 0,
        attemptsLeft: J.attempts,
        lastCharge: 0,
        lastVerdict: '',
        lastHeight: 0,
        playerRank: 0,
        rng: rng || Math.random
    };
}

function jumpPress(ev) {
    if (!ev || ev.over || ev.flying || ev.holding || ev.attemptsLeft <= 0) return false;
    ev.holding = true;
    ev.charge = 0;
    return true;
}

function jumpRelease(ev, rng) {
    if (!ev || ev.over || !ev.holding || ev.flying) return null;
    ev.holding = false;
    var J = S.jump;
    var c = clamp(ev.charge, 0, J.chargeMax);
    var coef = jumpCoef(c);
    var verdict = chargeVerdict(c);
    var jitter = 1 + (rnd(rng || ev.rng) * 2 - 1) * J.jitter;
    var height = ev.player.power * coef * jitter;
    ev.player.attempts.push({ coef: coef, height: height, verdict: verdict, charge: c });
    if (height > ev.player.best) {
        ev.player.best = height;
        ev.player.bestCoef = coef;
    }
    ev.attemptsLeft -= 1;
    ev.lastCharge = c;
    ev.lastVerdict = verdict;
    ev.lastHeight = height;
    ev.flying = { coef: coef, height: height, verdict: verdict, charge: c };
    ev.flyT = 0;
    return { height: height, coef: coef, verdict: verdict, charge: c, attempt: ev.player.attempts.length };
}

function finishJump(ev) {
    var list = ev.entrants.slice().sort(function (a, b) {
        return (b.best - a.best) || (b.power - a.power);
    });
    for (var i = 0; i < list.length; i++) {
        list[i].rank = i + 1;
        if (list[i].isPlayer) ev.playerRank = i + 1;
    }
    ev.over = true;
}

function jumpStep(ev, dt) {
    if (!ev || ev.over) return;
    dt = clamp(dt, 0, 0.1);
    ev.t += dt;
    if (ev.flying) {
        ev.flyT += dt;
        if (ev.flyT >= S.jump.animSeconds) {
            ev.flying = null;
            if (ev.attemptsLeft > 0) {
                ev.charge = 0;
            } else {
                finishJump(ev);
            }
        }
        return;
    }
    if (ev.holding) {
        ev.charge = Math.min(S.jump.chargeMax, ev.charge + S.jump.chargeSpeed * dt);
        if (ev.charge >= S.jump.chargeMax) jumpRelease(ev);
    }
}

/* ---------------- 搏斗（4 队单败淘汰） ---------------- */

function npcMatch(aId, bId, entrants, rng) {
    var A = S.grapple;
    var a = entrants[aId], b = entrants[bId];
    var sa = a.power * between(rng, A.aiMin, A.aiMax);
    var sb = b.power * between(rng, A.aiMin, A.aiMax);
    var winner = sa >= sb ? aId : bId;
    var loser = winner === aId ? bId : aId;
    return { a: aId, b: bId, winner: winner, loser: loser, scoreA: sa, scoreB: sb };
}

function buildGrapple(ent, rng) {
    var list = [ent.player].concat(ent.others);
    var entrants = {};
    for (var i = 0; i < list.length; i++) {
        var e = list[i];
        entrants[e.id] = {
            id: e.id, isPlayer: e.isPlayer, name: e.name,
            team: e.isPlayer ? '我的鱼' : e.team,
            speciesId: e.speciesId, growth: e.growth, evo: e.evo || 0, power: e.power
        };
    }
    var ids = list.map(function (e) { return e.id; });
    var playerId = ids[0];
    var sf2 = npcMatch(ids[2], ids[3], entrants, rng);
    var ev = {
        id: 'grapple', type: 'grapple',
        over: false, t: 0, rope: 0,
        entrants: entrants,
        slots: ids,
        playerId: playerId,
        round: 'semi',                 /* semi → final / third → done */
        opponentId: ids[1],
        phase: 'fight',                /* fight / roundEnd */
        liveOver: false,
        roundWon: false,
        playerRank: 0,
        bracket: {
            sf1: { a: ids[0], b: ids[1], winner: null, loser: null, live: true },
            sf2: { a: sf2.a, b: sf2.b, winner: sf2.winner, loser: sf2.loser, live: false },
            final: { a: null, b: null, winner: null, loser: null, played: false },
            third: { a: null, b: null, winner: null, loser: null, played: false }
        },
        championId: null,
        runnerUpId: null,
        thirdId: null,
        fourthId: null,
        taps: 0,
        rng: rng || Math.random
    };
    return ev;
}

function grappleTap(ev) {
    if (!ev || ev.over || ev.phase !== 'fight') return false;
    ev.taps = (ev.taps || 0) + 1;
    ev.rope = Math.min(S.grapple.ropeLimit, ev.rope + S.grapple.tapPush);
    /* 推到 +1 立刻判定胜：不能等 grappleStep 再扣一次对手拉力，
     * 否则对手每帧都往回拉，绳子永远追不上上限、只能靠时间到判胜 */
    if (ev.rope >= S.grapple.ropeLimit) finishRound(ev);
    return true;
}

function finishRound(ev) {
    var G = S.grapple;
    var me = ev.entrants[ev.playerId];
    var opp = ev.entrants[ev.opponentId];
    var won;
    if (ev.rope >= G.ropeLimit) won = true;
    else if (ev.rope <= -G.ropeLimit) won = false;
    else if (ev.t >= G.timeLimit) {
        won = ev.rope > 0 || (ev.rope === 0 && me.power >= opp.power);
    } else {
        won = false;
    }
    ev.liveOver = true;
    ev.roundWon = won;
    ev.phase = 'roundEnd';
    var B = ev.bracket;

    if (ev.round === 'semi') {
        B.sf1.winner = won ? me.id : opp.id;
        B.sf1.loser = won ? opp.id : me.id;
        B.sf1.live = false;
        /* 注意：round 先保持 'semi' 不切走 —— 这时还在 roundEnd 等待玩家点
         * 「进入决赛 / 进入季军赛」，界面靠 round 判断该显示哪句文案；
         * 下一轮的对阵先排进 bracket，等 grappleBeginNext 再真正换场。 */
        if (won) {
            B.final.a = me.id;
            B.final.b = B.sf2.winner;
        } else {
            B.third.a = me.id;
            B.third.b = B.sf2.loser;
        }
        return;
    }

    if (ev.round === 'final') {
        B.final.played = true;
        B.final.winner = won ? me.id : opp.id;
        B.final.loser = won ? opp.id : me.id;
        ev.championId = B.final.winner;
        ev.runnerUpId = B.final.loser;
        /* 季军赛由两条半决赛败者自动打 */
        var third = npcMatch(B.sf1.loser, B.sf2.loser, ev.entrants, ev.rng);
        B.third.a = third.a; B.third.b = third.b;
        B.third.winner = third.winner; B.third.loser = third.loser; B.third.played = true;
        ev.thirdId = third.winner;
        ev.fourthId = third.loser;
        ev.playerRank = won ? 1 : 2;
        ev.over = true;
        ev.phase = 'done';
        return;
    }

    if (ev.round === 'third') {
        B.third.played = true;
        B.third.winner = won ? me.id : opp.id;
        B.third.loser = won ? opp.id : me.id;
        ev.thirdId = B.third.winner;
        ev.fourthId = B.third.loser;
        var fin = npcMatch(B.sf1.winner, B.sf2.winner, ev.entrants, ev.rng);
        B.final.a = fin.a; B.final.b = fin.b;
        B.final.winner = fin.winner; B.final.loser = fin.loser; B.final.played = true;
        ev.championId = fin.winner;
        ev.runnerUpId = fin.loser;
        ev.playerRank = won ? 3 : 4;
        ev.over = true;
        ev.phase = 'done';
    }
}

function grappleStep(ev, dt) {
    if (!ev || ev.over || ev.phase !== 'fight') return;
    dt = clamp(dt, 0, 0.1);
    ev.t += dt;
    var G = S.grapple;
    var me = ev.entrants[ev.playerId];
    var opp = ev.entrants[ev.opponentId];
    var ratio = opp.power / Math.max(1, me.power);
    /* 对手的拉力带一点节奏起伏，方便玩家找机会反推 */
    var surge = 1 + 0.22 * Math.sin(ev.t * 1.9 + 0.7);
    var pull = G.npcPull * ratio * surge;
    ev.pull = pull;
    ev.rope = clamp(ev.rope - pull * dt, -G.ropeLimit, G.ropeLimit);
    if (ev.rope >= G.ropeLimit || ev.rope <= -G.ropeLimit || ev.t >= G.timeLimit) {
        finishRound(ev);
    }
}

/** 半决赛结束后的「进入决赛 / 进入季军赛」按钮 */
function grappleBeginNext(ev) {
    if (!ev || ev.over || ev.phase !== 'roundEnd') return false;
    var B = ev.bracket;
    if (ev.round === 'semi') {
        if (ev.roundWon) {
            ev.round = 'final';
            ev.opponentId = B.sf2.winner;
        } else {
            ev.round = 'third';
            ev.opponentId = B.sf2.loser;
        }
    }
    ev.phase = 'fight';
    ev.liveOver = false;
    ev.rope = 0;
    ev.t = 0;
    return true;
}

/* ---------------- 整场运动会 ---------------- */

function buildEvent(eventId, ent, rng) {
    if (eventId === 'race') return buildRace(ent, rng);
    if (eventId === 'jump') return buildJump(ent, rng);
    if (eventId === 'grapple') return buildGrapple(ent, rng);
    return null;
}

/**
 * 创建一场运动会：
 *   assignment = { race: fishId, jump: fishId, grapple: fishId }
 * 返回 { ok:true, meet } 或 { ok:false, reason }
 */
function createMeet(state, assignment, rng) {
    var v = validateLineup(state, assignment || {});
    if (!v.ok) return { ok: false, reason: v.reason, event: v.event };

    var r = rng || Math.random;
    var ids = eventIds();
    var meet = {
        ok: true,
        assignment: assignment,
        order: ids,
        idx: 0,
        events: {},
        ranks: {},
        settled: false,
        score: 0,
        reward: null,
        rng: r
    };
    for (var i = 0; i < ids.length; i++) {
        var evId = ids[i];
        var ent = makeEntrants(state, evId, assignment, r);
        meet.events[evId] = buildEvent(evId, ent, r);
    }
    return { ok: true, meet: meet };
}

function eventAt(meet, idx) {
    if (!meet) return null;
    var id = meet.order[idx == null ? meet.idx || 0 : idx];
    return id ? meet.events[id] : null;
}

function allOver(meet) {
    if (!meet) return false;
    for (var i = 0; i < meet.order.length; i++) {
        if (!meet.events[meet.order[i]].over) return false;
    }
    return true;
}

function meetScore(meet) {
    var total = 0;
    for (var i = 0; i < meet.order.length; i++) {
        var ev = meet.events[meet.order[i]];
        total += pointsFor(ev.playerRank || 4);
    }
    return total;
}

function rewardTier(score) {
    var R = S.rewards || {};
    var g = R.gold || { minScore: 10 };
    var s = R.silver || { minScore: 7 };
    var b = R.bronze || {};
    var key, t;
    if (score >= (g.minScore == null ? 10 : g.minScore)) {
        key = 'gold'; t = g;
    } else if (score >= (s.minScore == null ? 7 : s.minScore)) {
        key = 'silver'; t = s;
    } else {
        key = 'bronze'; t = b;
    }
    return {
        key: key,
        name: t.name || key,
        coins: t.coins || 0,
        bait: t.bait || 0,
        oyster: t.oyster || 0,
        minScore: t.minScore || 0
    };
}

/**
 * 结算：加分、发奖、写 state.sports。只能结一次。
 * 返回 { score, tier, reward } 或 null
 */
function settle(state, meet, now) {
    if (!meet || meet.settled || !allOver(meet)) return null;
    var score = meetScore(meet);
    var tier = rewardTier(score);
    var coins = tier.coins || 0;
    var bait = tier.bait || 0;
    var oyster = tier.oyster || 0;

    wallet.add(state, 'fish', coins, 'sports:' + tier.key);
    if (!state.bag) state.bag = { bait: 0, oyster: 0, pearl: 0 };
    state.bag.bait = (state.bag.bait || 0) + bait;
    state.bag.oyster = (state.bag.oyster || 0) + oyster;

    var sp = ensureDay(state, now);
    sp.total = (sp.total || 0) + 1;
    sp.best = Math.max(sp.best || 0, score);
    sp.medals = sp.medals || { gold: 0, silver: 0, bronze: 0 };
    sp.medals[tier.key] = (sp.medals[tier.key] || 0) + 1;

    meet.settled = true;
    meet.score = score;
    meet.reward = {
        key: tier.key, name: tier.name || tier.key,
        coins: coins, bait: bait, oyster: oyster
    };
    return { score: score, tier: tier, reward: meet.reward };
}

/** 名次文案 */
function rankName(rank) {
    return ['', '第 1 名', '第 2 名', '第 3 名', '第 4 名'][rank] || ('第 ' + rank + ' 名');
}

/** 每项结束后的名次列表（按名次排好，给结算卡用） */
function rankingOf(ev) {
    var out = [];
    if (!ev) return out;
    if (ev.type === 'race') {
        var list = ev.entrants.slice().sort(function (a, b) { return a.rank - b.rank; });
        for (var i = 0; i < list.length; i++) {
            out.push({ id: list[i].id, isPlayer: list[i].isPlayer, name: list[i].name, team: list[i].team, rank: list[i].rank, value: '' });
        }
    } else if (ev.type === 'jump') {
        var jl = ev.entrants.slice().sort(function (a, b) { return (b.best - a.best) || (b.power - a.power); });
        for (var j = 0; j < jl.length; j++) {
            out.push({ id: jl[j].id, isPlayer: jl[j].isPlayer, name: jl[j].name, team: jl[j].team, rank: j + 1, value: jl[j].best ? jl[j].best.toFixed(1) : '-' });
        }
    } else if (ev.type === 'grapple') {
        var order = [];
        if (ev.championId) order.push([ev.championId, 1]);
        if (ev.runnerUpId) order.push([ev.runnerUpId, 2]);
        if (ev.thirdId) order.push([ev.thirdId, 3]);
        if (ev.fourthId) order.push([ev.fourthId, 4]);
        order.sort(function (a, b) { return a[1] - b[1]; });
        for (var k = 0; k < order.length; k++) {
            var e = ev.entrants[order[k][0]];
            out.push({ id: e.id, isPlayer: e.isPlayer, name: e.name, team: e.team, rank: order[k][1], value: '' });
        }
    }
    return out;
}

module.exports = {
    eventIds: eventIds,
    eventCfg: eventCfg,
    eventIndex: eventIndex,
    pointsFor: pointsFor,
    rankName: rankName,

    dayKey: dayKey,
    ensureDay: ensureDay,
    attemptsLeft: attemptsLeft,
    consumeAttempt: consumeAttempt,

    fitOf: fitOf,
    traitPctOf: traitPctOf,
    powerOf: powerOf,
    candidates: candidates,
    findCaught: findCaught,
    autoPick: autoPick,
    validateLineup: validateLineup,

    createMeet: createMeet,
    eventAt: eventAt,
    allOver: allOver,
    meetScore: meetScore,
    rewardTier: rewardTier,
    settle: settle,
    rankingOf: rankingOf,

    /* 竞速 */
    raceTap: raceTap,
    raceStep: raceStep,
    /* 跳高 */
    jumpCoef: jumpCoef,
    chargeVerdict: chargeVerdict,
    jumpPress: jumpPress,
    jumpRelease: jumpRelease,
    jumpStep: jumpStep,
    /* 搏斗 */
    grappleTap: grappleTap,
    grappleStep: grappleStep,
    grappleBeginNext: grappleBeginNext,

    /* 测试/调试用的常量出口 */
    MAX_TEAMS: S.maxTeams,
    DAILY_LIMIT: S.dailyLimit
};
