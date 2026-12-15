/* ============================================================
 * core/pondgame.js · 抛竿钓鱼（0.32.0，参考百鬼夜行撒豆玩法）
 *
 * 规则：
 *   1. 鱼饵 ≥ minBait(20) 才能进入玩法（canEnter）
 *   2. 进入后限时 duration 秒、最多抛 castsPerRun 竿；用剩的鱼饵留在背包
 *   3. 鱼在塘里从右往左游（速度 / 位置随机）；每次点水面抛竿扣 1 个鱼饵
 *   4. 竿子 hookTime 秒后落水：落点 hitRadius 内最近的鱼算「命中」
 *        - 没碰到鱼：空竿（鱼饵照扣）
 *        - 命中：按稀有度掷上钩概率（R 28% / SR 12% / SSR 4%）
 *            - 没中：脱钩，鱼受惊加速游走
 *            - 中了：必给鱼苗（鱼塘不产珍珠贝，珍珠贝只能从小鱼运动会拿）
 *   5. 鱼苗成长 ∈ fryGrowth，保证落在「鱼苗」阶段（< juvenileAt）
 *   6. 抛完 20 竿 / 时间到 / 鱼篓满 → 结束（phase='done'），出结算卡
 *
 * 这里不碰 canvas：area 由调用方传入（ui/layout.js 的池塘矩形），
 * 鱼的坐标就是屏幕坐标，渲染层直接按坐标画。
 * ============================================================ */

var cfg = require('../config/index.js');
var pond = require('./pond.js');
var fishLib = require('./fish.js');
var codex = require('./codex.js');

function G() { return cfg.pond.game || {}; }

function rand(a, b) { return a + Math.random() * (b - a); }

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

/* 鱼饵够不够 / 鱼篓满没满 / 有没有鱼可钓 */
function canEnter(state) {
    var g = G();
    var need = g.minBait || 20;
    var bait = pond.baitOf(state);
    var pool = pond.poolOf(state);
    if (!pool.length) return { ok: false, reason: 'no_pool', need: need, bait: bait };
    if (bait < need) return { ok: false, reason: 'low_bait', need: need, bait: bait };
    if (pond.isBagFull(state)) return { ok: false, reason: 'bag_full', need: need, bait: bait };
    return { ok: true, need: need, bait: bait };
}

/**
 * 开始一场抛竿钓鱼。
 * area = { x, y, w, h } 池塘在屏幕上的矩形。
 * 返回 { ok:true, game } 或 { ok:false, reason, need, bait }
 */
function start(state, area) {
    var chk = canEnter(state);
    if (!chk.ok) return chk;
    var g = G();
    var a = area || { x: 0, y: 0, w: 360, h: 360 };
    var game = {
        open: true,
        phase: 'play',
        area: { x: a.x, y: a.y, w: a.w, h: a.h },
        t: 0,
        duration: g.duration || 30,
        castsLeft: g.castsPerRun || 20,
        casts: 0,
        baitStart: chk.bait,
        fish: [],
        shots: [],
        caught: [],
        hits: 0,
        misses: 0,
        escapes: 0,
        nextUid: 1,
        spawnIn: 0.2,
        castCd: 0,
        ended: '',
        endT: 0,
        last: null
    };
    /* 一进场先放两条鱼，别让水面空着等 Random */
    spawnFish(state, game);
    game.spawnIn = rand(0.35, 0.7);
    return { ok: true, game: game };
}

function pickWeighted(pool) {
    var total = 0;
    var i;
    for (i = 0; i < pool.length; i++) total += pool[i].drawWeight || 1;
    if (total <= 0) return pool[0] || null;
    var r = Math.random() * total;
    var acc = 0;
    for (i = 0; i < pool.length; i++) {
        acc += pool[i].drawWeight || 1;
        if (r <= acc) return pool[i];
    }
    return pool[pool.length - 1];
}

/* 放一条鱼进场：从池塘右边游进来，y 在池内随机一条泳道 */
function spawnFish(state, game) {
    var g = G();
    var pool = pond.poolOf(state);
    if (!pool.length) return null;
    var sp = pickWeighted(pool);
    if (!sp) return null;
    var a = game.area;
    var sg = g.swimGrowth || [62, 92];
    var growth = rand(sg[0], sg[1]);
    var spd = g.speed || [28, 66];
    var f = {
        uid: game.nextUid++,
        speciesId: sp.id,
        name: sp.name,
        rarity: sp.rarity,
        growth: growth,
        x: a.x + a.w + 34 + rand(0, 18),
        baseY: a.y + rand(0.18, 0.80) * a.h,
        y: 0,
        dir: -1,
        speed: rand(spd[0], spd[1]),
        bob: Math.random() * Math.PI * 2,
        state: 'swim',
        stateT: 0
    };
    f.y = f.baseY;
    game.fish.push(f);
    return f;
}

/* 当前可命中的鱼（正在游、没脱钩没被钓走） */
function targetable(f) {
    return f && f.state === 'swim';
}

/**
 * 抛一竿：扣 1 个鱼饵、记一次抛竿，竿子 hookTime 秒后落水判定。
 * 返回 { ok:true, shot } 或 { ok:false, reason }。
 */
function cast(state, game, x, y) {
    if (!game || !game.open) return { ok: false, reason: 'closed' };
    if (game.phase !== 'play') return { ok: false, reason: 'over' };
    var g = G();
    if (game.t >= game.duration) return { ok: false, reason: 'over' };
    if (game.castCd > 0) return { ok: false, reason: 'cooldown' };
    if (game.castsLeft <= 0) return { ok: false, reason: 'no_casts' };
    if (pond.baitOf(state) < ((cfg.pond.bait && cfg.pond.bait.perCatch) || 1)) {
        return { ok: false, reason: 'no_bait' };
    }
    var a = game.area;
    if (x < a.x || x > a.x + a.w || y < a.y || y > a.y + a.h) {
        return { ok: false, reason: 'outside' };
    }

    state.bag.bait = pond.baitOf(state) - ((cfg.pond.bait && cfg.pond.bait.perCatch) || 1);
    game.casts += 1;
    game.castsLeft -= 1;
    game.castCd = g.castCooldown || 0.12;

    var shot = { x: x, y: y, t: 0, dur: g.hookTime || 0.3, done: false, age: 0, result: null };
    game.shots.push(shot);
    return { ok: true, shot: shot };
}

function rollFryGrowth() {
    var fg = G().fryGrowth || { min: 4, max: 32 };
    /* 略偏向小的鱼苗：^1.35 让大部分落在区间下半段 */
    return fg.min + (fg.max - fg.min) * Math.pow(Math.random(), 1.35);
}

function finish(game, reason) {
    if (!game || game.phase === 'done') return;
    game.phase = 'done';
    game.ended = reason || 'casts';
    game.endT = 0;
    /* 还有没落水的竿子：直接算空竿收尾，不能再结算出鱼 */
    for (var i = 0; i < game.shots.length; i++) {
        var s = game.shots[i];
        if (!s.done) {
            s.done = true;
            s.result = { kind: 'miss' };
        }
    }
}

/* 竿子落水：判定命中 → 上钩概率 → 产出发奖 */
function resolveShot(state, game, shot) {
    shot.done = true;
    var g = G();
    var best = null;
    var bestD = 0;
    for (var i = 0; i < game.fish.length; i++) {
        var f = game.fish[i];
        if (!targetable(f)) continue;
        var dx = f.x - shot.x;
        var dy = f.y - shot.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d <= (g.hitRadius || 40) && (!best || d < bestD)) {
            best = f;
            bestD = d;
        }
    }

    /* 空竿：没碰到任何鱼 */
    if (!best) {
        game.misses += 1;
        shot.result = { kind: 'miss' };
        game.last = { kind: 'miss', text: '空竿…', t: 1.0 };
        return;
    }

    game.hits += 1;

    /* 鱼篓满：鱼上不了钩，直接收场 */
    if (pond.isBagFull(state)) {
        shot.result = { kind: 'bag_full' };
        game.last = { kind: 'miss', text: '鱼篓满了！', t: 1.4 };
        finish(game, 'bag');
        return;
    }

    /* 上钩概率按稀有度（参考百鬼夜行） */
    var rates = g.captureRate || {};
    var rate = rates[best.rarity];
    if (rate == null) rate = rates.R != null ? rates.R : 0.28;
    if (Math.random() >= rate) {
        best.state = 'flee';
        best.stateT = g.fleeTime || 1.1;
        game.escapes += 1;
        shot.result = { kind: 'escape', name: best.name };
        game.last = { kind: 'escape', text: best.name + ' 脱钩了…', t: 1.1 };
        return;
    }

    /* 上钩只给鱼苗：成长落在 fryGrowth，一定还是鱼苗阶段。
     * 珍珠贝不从这里出（只能通过小鱼运动会奖励获得）。 */
    var growth = rollFryGrowth();
    var f = fishLib.create(best.speciesId, { growth: growth, rollTraits: true });
    state.caught.push(f);
    codex.mark(state, best.speciesId);   /* 钓到就算图鉴收录过 */
    best.state = 'caught';
    best.stateT = 0.5;
    shot.result = {
        kind: 'fish',
        speciesId: best.speciesId,
        name: best.name,
        rarity: best.rarity,
        growth: growth,
        fishId: f.id
    };
    game.caught.push({
        kind: 'fish',
        speciesId: best.speciesId,
        name: best.name,
        rarity: best.rarity,
        growth: growth
    });
    game.last = { kind: 'fish', text: '钓到 ' + best.name + '鱼苗 · ' + Math.round(growth) + '%', t: 1.5 };
}

/**
 * 每帧推进：鱼群游动 / 出现 / 受惊、竿子落水、时间与次数结算。
 * dt 单位秒；测试可传 0.1 快速推进。
 */
function step(state, game, dt) {
    if (!game || !game.open) return;
    dt = clamp(dt || 0, 0, 0.25);
    if (game.phase === 'done') {
        game.endT = (game.endT || 0) + dt;
        return;
    }
    var g = G();
    game.t += dt;
    if (game.castCd > 0) game.castCd = Math.max(0, game.castCd - dt);
    if (game.last) {
        game.last.t -= dt;
        if (game.last.t <= 0) game.last = null;
    }

    /* 鱼群出现 */
    game.spawnIn -= dt;
    if (game.spawnIn <= 0) {
        var alive = 0;
        for (var i = 0; i < game.fish.length; i++) {
            if (game.fish[i].state !== 'caught') alive += 1;
        }
        if (alive < (g.maxAlive || 6)) spawnFish(state, game);
        var si = g.spawnInterval || [0.5, 1.0];
        game.spawnIn = rand(si[0], si[1]);
    }

    /* 鱼游动 + 受惊 / 被钓走 */
    var a = game.area;
    var keep = [];
    for (var k = 0; k < game.fish.length; k++) {
        var f = game.fish[k];
        if (f.state === 'caught') {
            f.stateT -= dt;
            f.y = f.baseY - Math.max(0, 0.5 - f.stateT) * 80;
            if (f.stateT <= 0) continue;   /* 钓上来的鱼跳出水面后消失 */
            keep.push(f);
            continue;
        }
        var mul = f.state === 'flee' ? 2.4 : 1;
        f.x += f.dir * f.speed * mul * dt;
        f.y = f.baseY + Math.sin(game.t * 2.2 + f.bob) * 4;
        if (f.state === 'flee') {
            f.stateT -= dt;
            if (f.stateT <= 0) f.state = 'swim';
        }
        if (f.x < a.x - 42 || f.x > a.x + a.w + 42) continue;   /* 游出池塘 */
        keep.push(f);
    }
    game.fish = keep;

    /* 竿子落水判定 + 旧飘字清理 */
    var shotsKeep = [];
    for (var s = 0; s < game.shots.length; s++) {
        var sh = game.shots[s];
        if (!sh.done) {
            sh.t += dt;
            if (sh.t >= sh.dur) {
                sh.t = sh.dur;
                resolveShot(state, game, sh);
            }
        } else {
            sh.age += dt;
            if (sh.age > 1.1) continue;
        }
        shotsKeep.push(sh);
    }
    game.shots = shotsKeep;

    /* 收场：没有在飞的竿子后，按次数 / 时间结束 */
    var pending = false;
    for (var p = 0; p < game.shots.length; p++) {
        if (!game.shots[p].done) { pending = true; break; }
    }
    if (!pending) {
        if (game.castsLeft <= 0) finish(game, 'casts');
        else if (game.t >= game.duration) finish(game, 'time');
    }
}

module.exports = {
    canEnter: canEnter,
    start: start,
    spawnFish: spawnFish,
    cast: cast,
    step: step,
    finish: finish,
    resolveShot: resolveShot
};
