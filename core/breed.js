/* ============================================================
 * core/breed.js · 繁育（0.25.0 简化版）
 *
 * 一句话规则：**雌方定种，雄方供词条，每个槽独立继承。**
 *   · 子代鱼种 = 雌鱼鱼种，性别 50/50
 *   · 词条按槽继承：母 40% / 父 40% / 全新 20%
 *   · 继承后等级会动：+1（25%，同种 33%，「亲缘」再加）、−1（8%）
 *
 * 0.25.0 起不再有鱼苗 / 孵化栏 / 培育缸：
 *   配一次种 → 鱼苗**直接进鱼篓**（state.caught，仓库「鱼」页）
 *   双生要鱼篓有 2 个空位，只有 1 个空位时只出 1 条。
 *
 * 亲本门槛（全部满足才可繁育）：
 *   · 成鱼（成长 100）、非捕食者
 *   · 不饥饿：饱食度 > economy.production.starveBelow（饥饿的鱼停止产出、也停止繁育）
 *   · 不在疲劳中（配一次种后双亲疲劳，倒计时结束自动恢复）
 *   · 鱼篓至少有 1 个空位
 *
 * 成本：
 *   · 金币按「雌方稀有度」（SSR 雌 + R 雄能出 SSR 鱼苗，不能便宜）
 *   · 鱼饵 ×3；雌鱼饱食度 −40（掉到饥饿线以下就会停产，得喂回来）
 *
 * 纯逻辑：不碰 canvas、不碰 wx，时间一律从 platform.now() 拿。
 * ============================================================ */

var cfg = require('../config/index.js');
var platform = require('../platform.js');
var fishLib = require('./fish.js');
var wallet = require('./wallet.js');
var codex = require('./codex.js');

var B = cfg.breed;

function nowMs() {
    return platform.now();
}

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

/** 鱼篓还能装几条：繁育出的鱼苗直接落这里，跟钓到的鱼同一个容器 */
function bagRoom(state) {
    var cap = (cfg.economy && cfg.economy.bagCap) || 20;
    var n = (state.caught || []).length;
    return Math.max(0, (n > cap ? n : cap) - n);
}

/* ---------------- 亲本 ---------------- */

/** 主缸 + 鱼篓里能当亲本的鱼（成鱼、非捕食者；是否可繁育看 eligible） */
function findFish(state, id) {
    if (!id) return null;
    var i;
    var list = state.fish || [];
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    var bag = state.caught || [];
    for (i = 0; i < bag.length; i++) if (bag[i].id === id) return bag[i];
    return null;
}

function zoneOf(state, id) {
    var i;
    for (i = 0; i < (state.fish || []).length; i++) if (state.fish[i].id === id) return 'tank';
    for (i = 0; i < (state.caught || []).length; i++) if (state.caught[i].id === id) return 'bag';
    return '';
}

function breedableOf(f) {
    if (!f) return false;
    if (fishLib.speciesById(f.speciesId).predator) return false;
    return (f.growth || 0) >= (B.minGrowth || 100);
}

/** 疲劳剩余秒数（0 = 可繁育） */
function fatigueLeft(f, now) {
    var until = (f && f.breedAt) ? f.breedAt : 0;
    var t = now == null ? nowMs() : now;
    return Math.max(0, Math.ceil((until - t) / 1000));
}

/**
 * 繁育页「可繁殖的鱼」列表：主缸 + 鱼篓里的全部成鱼（非捕食者），
 * 每条带上状态，渲染层直接照着画：eligible 才可选，其余暗色显示原因。
 */
function candidatesOf(state) {
    var out = [];
    var i;
    function push(f, zone) {
        if (!f) return;
        if (fishLib.speciesById(f.speciesId).predator) return;
        if (!breedableOf(f)) return;
        var fatigue = fatigueLeft(f);
        var hungry = fishLib.isHungry(f);
        out.push({
            fish: f,
            zone: zone,
            fatigue: fatigue,
            hungry: hungry,
            eligible: fatigue <= 0 && !hungry
        });
    }
    var tanks = state.fish || [];
    for (i = 0; i < tanks.length; i++) push(tanks[i], 'tank');
    var bag = state.caught || [];
    for (i = 0; i < bag.length; i++) push(bag[i], 'bag');
    return out;
}

/** 只列现在真的能繁育的鱼（测试 / 计数用） */
function eligibleCount(state) {
    var list = candidatesOf(state);
    var n = 0;
    for (var i = 0; i < list.length; i++) if (list[i].eligible) n += 1;
    return n;
}

/* ---------------- 成本与时长 ---------------- */

function costOf(mother) {
    if (!mother) return { coin: 0, bait: 0, hunger: 0 };
    var sp = fishLib.speciesById(mother.speciesId);
    var coin = (B.costByRarity && B.costByRarity[sp.rarity]) || 0;
    return {
        coin: coin,
        bait: B.baitCost || 0,
        hunger: B.hungerCost || 0
    };
}

/** 繁育后的疲劳秒数：受双亲「速繁」词条缩短（取较高一方），最低保留 fatigueFloor */
function fatigueSecondsOf(mother, father) {
    var fast = Math.max(
        mother ? fishLib.traitEffect(mother, 'hatch') : 0,
        father ? fishLib.traitEffect(father, 'hatch') : 0);
    var mul = Math.max(B.fatigueFloor || 0.4, 1 - fast / 100);
    return Math.max(30, Math.round((B.fatigueSeconds || 300) * mul));
}

/** 双生概率：母方「双生」词条 */
function twinChanceOf(mother) {
    return clamp(fishLib.traitEffect(mother, 'twin') / 100, 0, 1);
}

/* ---------------- 遗传 ---------------- */

/** 三选一：母方该槽 / 父方该槽 / 全新随机（权重按可用项归一化） */
function pickSource(mt, ft) {
    var I = B.inherit;
    var total = (mt ? I.mother : 0) + (ft ? I.father : 0) + I.fresh;
    var r = Math.random() * total;
    if (mt) {
        if (r < I.mother) return mt;
        r -= I.mother;
    }
    if (ft) {
        if (r < I.father) return ft;
    }
    return null;
}

function freshLv(maxLv) {
    var dist = cfg.traits.rollLv || [{ lv: 1, p: 1 }];
    var r = Math.random();
    var acc = 0;
    for (var i = 0; i < dist.length; i++) {
        acc += dist[i].p;
        if (r <= acc) return clamp(dist[i].lv, 1, maxLv);
    }
    return 1;
}

/**
 * 子代词条：按雌方的槽位数与等级上限算（母方定种，也定"容器大小"）。
 * 逐槽独立判定，同一条鱼不出现两个相同词条。
 */
function inheritTraits(mother, father, species) {
    var slots = fishLib.traitSlotsOf(species);
    var maxLv = fishLib.traitMaxLvOf(species);
    var I = B.inherit;
    var same = mother.speciesId === father.speciesId;
    var kin = (fishLib.traitEffect(mother, 'kin') + fishLib.traitEffect(father, 'kin')) / 100;
    var upP = (same ? I.upSame : I.up) + kin;

    var out = [];
    var used = {};

    for (var i = 0; i < slots; i++) {
        var mt = (mother.traits || [])[i];
        var ft = (father.traits || [])[i];
        var src = pickSource(mt, ft);
        var id;
        var lv;

        if (src) {
            id = src.id;
            lv = fishLib.traitLvOf(src);
            var r = Math.random();
            if (r < upP) lv += 1;
            else if (r > 1 - I.down) lv -= 1;
        } else {
            /* 全新随机：从还没用过的词条里挑一个，避免同鱼重复 */
            var pool = [];
            for (var k = 0; k < cfg.traits.list.length; k++) {
                if (!used[cfg.traits.list[k].id]) pool.push(cfg.traits.list[k]);
            }
            if (!pool.length) break;
            var def = pool[Math.floor(Math.random() * pool.length)];
            id = def.id;
            lv = freshLv(maxLv);
        }

        if (used[id]) continue;
        used[id] = 1;
        out.push({ id: id, lv: clamp(lv, 1, maxLv) });
    }
    return out;
}

/* ---------------- 校验 ---------------- */

function fail(reason, text) {
    return { ok: false, reason: reason, text: text };
}

function starveText() {
    var p = cfg.economy.production;
    var line = p.starveBelow == null ? 22 : p.starveBelow;
    return '亲本饿了 · 先喂饱（饱食 > ' + line + '）';
}

function canBreed(state, motherId, fatherId) {
    if (!motherId || !fatherId) return fail('empty', '先选两条亲本');
    if (motherId === fatherId) return fail('same', '不能用同一条鱼');

    var m = findFish(state, motherId);
    var f = findFish(state, fatherId);
    if (!m || !f) return fail('missing', '亲本已经不在了');

    var mSp = fishLib.speciesById(m.speciesId);
    var fSp = fishLib.speciesById(f.speciesId);
    if (mSp.predator || fSp.predator) return fail('predator', '小鲨鱼不能参与繁育');
    if (m.sex !== 'f') return fail('sex', '左边要选雌鱼');
    if (f.sex !== 'm') return fail('sex', '右边要选雄鱼');

    if (!breedableOf(m) || !breedableOf(f)) {
        return fail('grow', '两条都要养到成鱼（成长 100）');
    }

    /* 饥饿停止繁殖：任一方饿着肚子都不行 */
    if (fishLib.isHungry(m) || fishLib.isHungry(f)) {
        return fail('hungry', starveText());
    }

    var now = nowMs();
    if (fatigueLeft(m, now) > 0) return fail('fatigue', '雌鱼还在疲劳，' + fatigueLeft(m, now) + ' 秒后可再繁育');
    if (fatigueLeft(f, now) > 0) return fail('fatigue', '雄鱼还在疲劳，' + fatigueLeft(f, now) + ' 秒后可再繁育');

    if (bagRoom(state) < 1) return fail('bag', '鱼篓满了 · 先腾个位置放鱼苗');

    var cost = costOf(m);
    if (!wallet.canAfford(state, 'fish', cost.coin)) {
        return fail('poor', '鱼币不够，需要 ' + wallet.format(cost.coin));
    }
    var bag = state.bag || {};
    if ((bag.bait || 0) < cost.bait) {
        return fail('bait', '鱼饵不够，需要 ' + cost.bait + ' 个');
    }

    return {
        ok: true,
        mother: m,
        father: f,
        species: mSp,
        cost: cost,
        fatigue: fatigueSecondsOf(m, f),
        twinChance: twinChanceOf(m)
    };
}

/* ---------------- 执行：配种 ---------------- */

/** 配一次种：扣钱扣饵扣饱食，双亲进疲劳，鱼苗直接进鱼篓 */
function breed(state, motherId, fatherId) {
    var chk = canBreed(state, motherId, fatherId);
    if (!chk.ok) return chk;

    var m = chk.mother;
    var f = chk.father;
    var now = nowMs();

    if (chk.cost.coin > 0) wallet.spend(state, 'fish', chk.cost.coin, 'breed');
    state.bag.bait = Math.max(0, (state.bag.bait || 0) - chk.cost.bait);
    m.hunger = Math.max(0, (m.hunger || 0) - chk.cost.hunger);

    /* 软冷却：两条亲本都疲劳，到点自动恢复 */
    var until = now + chk.fatigue * 1000;
    m.breedAt = until;
    f.breedAt = until;

    var traits = inheritTraits(m, f, chk.species);
    var wantTwin = Math.random() < chk.twinChance;
    /* 鱼篓只剩 1 个位置时就不出双生，避免装不下 */
    var twin = wantTwin && bagRoom(state) >= 2;
    var need = twin ? 2 : 1;

    var babies = [];
    var sex0 = Math.random() < 0.5 ? 'm' : 'f';
    for (var k = 0; k < need; k++) {
        var baby = fishLib.create(chk.species.id, {
            growth: B.babyGrowth || 5,
            traits: traits,
            sex: k === 0 ? sex0 : (Math.random() < 0.5 ? 'm' : 'f'),
            hunger: 86,
            mood: 90
        });
        baby.tank = 0;
        baby.x = 0;
        baby.y = 0;
        state.caught.push(baby);
        codex.mark(state, baby.speciesId);   /* 繁育产出的新鱼种也算收录 */
        babies.push(baby);
    }

    return {
        ok: true,
        baby: babies[0],
        babies: babies,
        species: chk.species,
        cost: chk.cost,
        fatigue: chk.fatigue,
        twin: twin,
        traits: traits
    };
}

/* 繁育页头部要的全部读数 */
function statusOf(state) {
    return {
        candidates: candidatesOf(state),
        eligible: eligibleCount(state),
        bagRoom: bagRoom(state),
        bait: (state.bag && state.bag.bait) || 0
    };
}

module.exports = {
    costOf: costOf,
    fatigueLeft: fatigueLeft,
    fatigueSecondsOf: fatigueSecondsOf,
    twinChanceOf: twinChanceOf,
    bagRoom: bagRoom,
    candidatesOf: candidatesOf,
    eligibleCount: eligibleCount,
    findFish: findFish,
    zoneOf: zoneOf,
    breedableOf: breedableOf,
    inheritTraits: inheritTraits,
    canBreed: canBreed,
    breed: breed,
    statusOf: statusOf
};
