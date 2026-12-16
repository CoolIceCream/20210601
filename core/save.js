/* ============================================================
 * core/save.js · 存档读写与版本迁移
 *
 * 存档结构带版本号，读档时先认版本再解析：
 *   v4  当前格式（M2：多鱼缸 tankCount / activeTank / 鱼的 tk）
 *   v3  M1 格式（加仓库等级）
 *   v2  M0 格式（无 storageLv，读进来补默认值即可）
 *   v1  旧版单文件原型（{gold, foodLv, auto, corals, fish:[{g,h,e,p}]}）
 * 以后加字段：saveVersion +1，在这里补一段迁移，老玩家档不丢。
 *
 * 存储键不跟版本走（KEY 里不带版本号），否则每升一版玩家档就丢一次。
 * ============================================================ */

var cfg = require('../config/index.js');
var platform = require('../platform.js');
var fishFactory = require('./fish.js');
var stateModule = require('./state.js');
var storage = require('./storage.js');
var codex = require('./codex.js');

/* 本地存档一共三处兜底（1.2.1）：
 *   1. 主键 aquarium_save（读档首选）
 *   2. 备份键 aquarium_save_bak：每次写主键时同步写一份，主键缺失/损坏时顶上
 *   3. 网页版另写一份到 IndexedDB（platform.idbSet）：localStorage 被清空时找回 */
var KEY = 'aquarium_save';
var BAK_KEY = 'aquarium_save_bak';
var LEGACY_V2_KEY = 'aquarium_save_v2';
var LEGACY_V1_KEYS = ['aquarium_game_v1'];

/* 保存状态（系统面板显示用）：at 上次写盘时间，ok 主键是否写成功，
 * bak 备份键是否写成功，idbAt 上次写 IndexedDB 的时间 */
var meta = { at: 0, ok: true, bak: false, idbAt: 0 };

/* ---------------- 序列化 ---------------- */

/* 仓库里的鱼结构一致：不存坐标，放进缸时由 ensurePlacement 兜底 */
function packFish(f) {
    return {
        id: f.id,
        sp: f.speciesId,
        g: f.growth,
        h: f.hunger,
        m: f.mood,
        tr: f.traits || [],
        tc: f.traitCap || 0,
        sx: f.sex,
        /* 进化阶（M14）：只有金鲤鱼会 >0，别的鱼写 0 也不占地 */
        ev: f.evo || 0,
        b: f.bornAt || 0
    };
}

function packSports(sp) {
    sp = sp || {};
    var m = sp.medals || {};
    return {
        day: Math.max(0, Math.floor(sp.day || 0)),
        count: Math.max(0, Math.floor(sp.count || 0)),
        best: Math.max(0, Math.floor(sp.best || 0)),
        total: Math.max(0, Math.floor(sp.total || 0)),
        medals: {
            gold: Math.max(0, Math.floor(m.gold || 0)),
            silver: Math.max(0, Math.floor(m.silver || 0)),
            bronze: Math.max(0, Math.floor(m.bronze || 0))
        }
    };
}

function packWord(w) {
    w = w || {};
    var fr = w.fries || {};
    var extras = [];
    var rawEx = Array.isArray(w.extras) ? w.extras : [];
    for (var i = 0; i < rawEx.length && extras.length < 200; i++) {
        var ex = rawEx[i];
        if (!ex) continue;
        var id = ex.traitId || ex.id;
        if (!id) continue;
        extras.push({
            traitId: String(id),
            lv: Math.max(1, Math.min(5, Math.floor(ex.lv || 1)))
        });
    }
    return {
        day: Math.max(0, Math.floor(w.day || 0)),
        count: Math.max(0, Math.floor(w.count || 0)),
        best: Math.max(0, Math.floor(w.best || 0)),
        bestHand: typeof w.bestHand === 'string' ? w.bestHand : '',
        total: Math.max(0, Math.floor(w.total || 0)),
        wins: Math.max(0, Math.floor(w.wins || 0)),
        fries: {
            R: Math.max(0, Math.floor(fr.R || 0)),
            SR: Math.max(0, Math.floor(fr.SR || 0)),
            SSR: Math.max(0, Math.floor(fr.SSR || 0))
        },
        extras: extras
    };
}

function serialize(state) {
    return {
        v: cfg.saveVersion,
        savedAt: platform.now(),
        lastSeenAt: state.lastSeenAt,
        t: state.t,
        coins: {
            fish: state.coins.fish,
            s: state.coins.s
        },
        acc: state.acc.fish,
        foodLv: state.foodLv,
        shellLv: state.shellLv || 0,
        auto: !!state.auto,
        corals: state.corals,
        storageLv: state.storageLv,
        tankCount: state.tankCount,
        activeTank: state.activeTank,
        stats: state.stats,
        discovered: codex.table(state),

        /* M9 鱼塘 / 仓库 */
        pondLv: state.pondLv || 1,
        bag: {
            bait: (state.bag && state.bag.bait) || 0,
            oyster: (state.bag && state.bag.oyster) || 0,
            pearl: (state.bag && state.bag.pearl) || 0
        },
        /* 仓库里的鱼还没进缸，不存坐标，放进去时由 ensurePlacement 兜底 */
        caught: (state.caught || []).map(packFish),

        /* 0.30.0 小鱼运动会：今日次数 / 最佳成绩 / 奖牌 */
        sports: packSports(state.sports),

        /* 1.1.0 词牌阵：今日次数 / 最高分 / 最佳牌型 / 档位次数 */
        word: packWord(state.word),

        fish: state.fish.map(function (f) {
            return {
                id: f.id,
                sp: f.speciesId,
                g: f.growth,
                h: f.hunger,
                m: f.mood,
                tr: f.traits || [],
                tc: f.traitCap || 0,
                sx: f.sex,
                ev: f.evo || 0,
                b: f.bornAt || 0,
                /* 坐标也存下来，重开游戏时鱼不会全挤到中间重新随机 */
                x: Math.round(f.x || 0),
                y: Math.round(f.y || 0),
                tk: f.tank || 0
            };
        })
    };
}

/* 网页版 IndexedDB 镜像：节流合并，频繁调用只写最后一版 */
var idbTimer = null;
var idbPending = null;

function queueIdb(payload) {
    if (!platform.idbAvailable || !platform.idbAvailable()) return;
    idbPending = payload;
    if (idbTimer) return;
    idbTimer = setTimeout(function () {
        idbTimer = null;
        var p = idbPending;
        idbPending = null;
        if (!p) return;
        platform.idbSet(KEY, p).then(function (done) {
            if (done) meta.idbAt = platform.now();
        }).catch(function () { /* 备份失败不影响主流程 */ });
    }, 400);
    if (idbTimer && typeof idbTimer.unref === 'function') idbTimer.unref();
}

function save(state) {
    var payload = serialize(state);
    var ok = platform.setStorage(KEY, payload) !== false;
    /* 主键写失败（配额满/隐私模式）也照样刷新备份，下次读档还能从备份恢复 */
    var bakOk = platform.setStorage(BAK_KEY, payload) !== false;
    meta.at = platform.now();
    meta.ok = ok;
    meta.bak = bakOk;
    queueIdb(payload);
    return payload;
}

/* ---------------- 反序列化 ---------------- */

function deserializeV2(raw) {
    var s = stateModule.create();
    s.coins.fish = Number(raw.coins && raw.coins.fish) || 0;
    s.coins.s = Number(raw.coins && raw.coins.s) || 0;
    s.acc.fish = Number(raw.acc) || 0;
    s.foodLv = Math.max(1, Math.min(5, raw.foodLv || 1));
    /* 招财贝壳：老档没有这个字段，读成 0 就等于没买过 */
    var maxShell = (cfg.economy.sell.shellBonus || [1]).length - 1;
    s.shellLv = Math.max(0, Math.min(maxShell, Math.floor(raw.shellLv || 0)));
    s.auto = !!raw.auto;
    s.corals = Math.max(0, raw.corals || 0);
    /* v2 没有这个字段，补默认值就等于完成迁移 */
    var maxLv = (cfg.economy.storage.slots || []).length || 1;
    s.storageLv = Math.max(1, Math.min(maxLv, Math.floor(raw.storageLv || 1)));
    s.t = raw.t || 0;
    s.lastSeenAt = raw.lastSeenAt || raw.savedAt || platform.now();
    if (raw.stats) {
        for (var k in raw.stats) {
            if (Object.prototype.hasOwnProperty.call(raw.stats, k)) s.stats[k] = raw.stats[k];
        }
    }
    /* v2/v3 没有多缸字段：补默认值就等于完成迁移（全部鱼回 1 号缸） */
    var maxTanks = (cfg.economy.tanks && cfg.economy.tanks.max) || 1;
    s.tankCount = Math.max(1, Math.min(maxTanks, Math.floor(raw.tankCount || 1)));
    s.activeTank = Math.max(0, Math.min(s.tankCount - 1, Math.floor(raw.activeTank || 0)));

    var list = raw.fish || [];
    for (var i = 0; i < list.length; i++) {
        var it = list[i];
        s.fish.push(fishFactory.create(it.sp, {
            id: it.id,
            tank: Math.max(0, Math.min(s.tankCount - 1, Math.floor(it.tk || 0))),
            growth: it.g,
            hunger: it.h,
            mood: it.m,
            traits: it.tr,
            traitCap: it.tc || 0,
            sex: it.sx,
            evo: it.ev || 0,
            bornAt: it.b,
            /* 老档没有坐标时传 0，让 ensurePlacement 兜底重排 */
            x: it.x || 0,
            y: it.y || 0
        }));
    }
    /* 图鉴：新档读 discovered；老档没有则从现有鱼补录 */
    if (raw.discovered && typeof raw.discovered === 'object') {
        s.discovered = raw.discovered;
    }
    codex.syncFromFish(s);

    /* M9 鱼塘 / 仓库：老档没有这些字段，补默认值就等于迁移 */
    var pondMax = Math.max(1, cfg.pond.openMax || 1);
    s.pondLv = Math.max(1, Math.min(pondMax, Math.floor(raw.pondLv || 1)));
    var rawBag = raw.bag || {};
    s.bag = {
        bait: Math.max(0, Math.floor(rawBag.bait || 0)),
        oyster: Math.max(0, Math.floor(rawBag.oyster || 0)),
        pearl: Math.max(0, Math.floor(rawBag.pearl || 0))
    };
    var caughtList = raw.caught || [];
    for (var ci = 0; ci < caughtList.length; ci++) {
        var cf = caughtList[ci];
        s.caught.push(fishFactory.create(cf.sp, {
            id: cf.id,
            growth: cf.g,
            hunger: cf.h,
            mood: cf.m,
            traits: cf.tr,
            traitCap: cf.tc || 0,
            sex: cf.sx,
            evo: cf.ev || 0,
            bornAt: cf.b
        }));
    }

    /* 0.30.0 小鱼运动会：老档没有这个字段，补默认值就等于迁移 */
    s.sports = packSports(raw.sports);

    /* 1.1.0 词牌阵：老档没有这个字段，补默认值就等于迁移 */
    s.word = packWord(raw.word);

    /* M12 繁育的旧容器：0.25.0 起鱼苗 / 培育栏位 / 培育缸都不再存在，
     * 老档里的蛋（含双生）和旧培育缸里的鱼苗一律转成鱼苗并入鱼篓，老玩家不丢子代。 */
    var babyG = (cfg.breed && cfg.breed.babyGrowth) || 5;

    function addLegacyBaby(sp, opts) {
        if (!sp) return;
        var baby = fishFactory.create(sp, opts || {});
        baby.tank = 0;
        baby.x = 0;
        baby.y = 0;
        s.caught.push(baby);
        codex.mark(s, baby.speciesId);
    }

    function fromEgg(e) {
        if (!e || !e.sp) return;
        var sex = e.sx === 'm' || e.sx === 'f' ? e.sx : undefined;
        var tr = fishFactory.normalizeTraits(e.tr, fishFactory.speciesById(e.sp));
        var n = e.tw ? 2 : 1;
        for (var k = 0; k < n; k++) {
            addLegacyBaby(e.sp, {
                growth: babyG,
                traits: tr,
                sex: k === 0 ? sex : undefined,
                hunger: 86,
                mood: 90,
                bornAt: Number(e.bt) || 0
            });
        }
    }

    var eggList = raw.eggs || [];
    for (var ei = 0; ei < eggList.length; ei++) fromEgg(eggList[ei]);

    var hatchList = raw.hatchery || [];
    for (var hi = 0; hi < hatchList.length; hi++) fromEgg(hatchList[hi]);

    /* v8 之前繁育出的鱼苗住在「培育缸」里：保留当时已经确定的成长 / 词条 */
    var nurseryList = raw.nursery || [];
    for (var ni = 0; ni < nurseryList.length; ni++) {
        var nf = nurseryList[ni];
        if (!nf || !nf.sp) continue;
        addLegacyBaby(nf.sp, {
            id: nf.id,
            growth: nf.g,
            hunger: nf.h,
            mood: nf.m,
            traits: nf.tr,
            sex: nf.sx,
            evo: nf.ev || 0,
            bornAt: nf.b
        });
    }

    return s;
}

/* v1：旧原型存档，gold → 鱼币，pal → 物种 */
function migrateV1(raw) {
    var s = stateModule.create();
    s.coins.fish = Number(raw.gold) || 0;
    s.coins.s = 0;
    s.foodLv = Math.max(1, Math.min(5, raw.foodLv || 1));
    s.auto = !!raw.auto;
    s.corals = Math.max(0, raw.corals || 0);
    s.lastSeenAt = platform.now();

    var list = raw.fish || [];
    for (var i = 0; i < list.length; i++) {
        var it = list[i];
        var sp = fishFactory.speciesByPalette(it.p == null ? 0 : it.p);
        s.fish.push(fishFactory.create(sp.id, {
            growth: it.g,
            hunger: it.h,
            mood: it.e,
            rollTraits: true
        }));
    }
    if (!s.fish.length) {
        s.fish.push(fishFactory.create(cfg.species[0].id, { growth: 6, rollTraits: true }));
    }
    codex.syncFromFish(s);
    return s;
}

/**
 * 读档。返回 { state, source } 或 null（无档）。
 * source: 'current'（当前版本，直接用）
 *       | 'migrated'（旧版本，已升级，调用方应立即回写）
 */
/**
 * 鱼位是 M1 才加的规则，老档里可能鱼比鱼位多。
 * 读档时自动把仓库补到装得下，避免出现「25/15 条」这种自相矛盾的界面。
 */
function fitTank(state) {
    var guard = 0;
    while (state.fish.length > storage.slotsOf(state) && state.storageLv < storage.maxLevel() && guard < 12) {
        state.storageLv += 1;
        guard += 1;
    }
    return state;
}

/* 一份「裸存档对象」→ state。云端拉回来的 payload 走这里，
 * 和本地读档共用同一套版本判断与迁移，不另写一份解析。 */
function parseRaw(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.v >= 2 && raw.v <= cfg.saveVersion) {
        return {
            state: deserializeV2(raw),
            source: raw.v === cfg.saveVersion ? 'current' : 'migrated'
        };
    }
    if (raw.v === 1) {
        return { state: migrateV1(raw), source: 'migrated' };
    }
    /* 比当前版本还新：不认识就拒绝，免得把新字段读丢 */
    return null;
}

function loadRaw() {
    var raw = platform.getStorage(KEY);
    var parsed = parseRaw(raw);
    if (parsed) return parsed;

    /* 主存档缺失或读坏了：先用本地备份顶上（source='backup'，调用方会立即回写主键） */
    var bak = platform.getStorage(BAK_KEY);
    var parsedBak = parseRaw(bak);
    if (parsedBak) {
        return { state: parsedBak.state, source: 'backup' };
    }

    /* 旧键位：M0 时代存档在 aquarium_save_v2 里 */
    var old2 = platform.getStorage(LEGACY_V2_KEY);
    if (old2 && old2.v === 2) {
        return { state: deserializeV2(old2), source: 'migrated' };
    }

    for (var i = 0; i < LEGACY_V1_KEYS.length; i++) {
        var old = platform.getStorage(LEGACY_V1_KEYS[i]);
        if (old && (old.fish || old.gold != null)) {
            return { state: migrateV1(old), source: 'migrated' };
        }
    }
    return null;
}

/* 同步读档找不到任何存档时，网页版再去 IndexedDB 镜像里找一次（异步）。
 * 返回 Promise<{state, source:'backup'}|null>；小游戏端直接 null。 */
function loadFromBackup() {
    if (!platform.idbGet || !platform.idbAvailable || !platform.idbAvailable()) {
        return Promise.resolve(null);
    }
    return platform.idbGet(KEY).then(function (raw) {
        var parsed = parseRaw(raw);
        if (!parsed) return null;
        return { state: fitTank(parsed.state), source: 'backup' };
    }).catch(function () { return null; });
}

function load() {
    var res = loadRaw();
    if (res) fitTank(res.state);
    return res;
}

/* 云端存档接管本地：解析失败返回 null，调用方负责给玩家提示，
 * 绝不能拿一个半成品 state 去替换正在跑的存档。 */
function adopt(raw) {
    var res = parseRaw(raw);
    if (!res) return null;
    return fitTank(res.state);
}

function clear() {
    platform.removeStorage(KEY);
    platform.removeStorage(BAK_KEY);
    platform.removeStorage(LEGACY_V2_KEY);
    for (var i = 0; i < LEGACY_V1_KEYS.length; i++) {
        platform.removeStorage(LEGACY_V1_KEYS[i]);
    }
    /* 清档连本地镜像一起清，免得下次启动又从 IndexedDB 把旧档找回来 */
    if (platform.idbRemove) {
        try { platform.idbRemove(KEY).catch(function () {}); } catch (e) { /* 忽略 */ }
    }
}

module.exports = {
    KEY: KEY,
    BAK_KEY: BAK_KEY,
    save: save,
    load: load,
    loadFromBackup: loadFromBackup,
    adopt: adopt,
    clear: clear,
    serialize: serialize,
    meta: meta
};
