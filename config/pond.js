/* ============================================================
 * config/pond.js · 鱼塘 / 钓鱼 / 仓库（纯数据）
 *
 * 0.32.0 起钓鱼改成「抛竿池」，参考阴阳师百鬼夜行的撒豆玩法：
 *   鱼饵攒够 minBait(20) 才能下场 → 限时 duration 秒、最多抛 castsPerRun 竿
 *   鱼在塘里游过，点水面抛竿（每竿扣 1 个鱼饵）
 *     ├─ 落点没碰到鱼 → 空竿（鱼饵照扣）
 *     └─ 落点命中鱼 → 按稀有度掷「上钩概率」
 *           ├─ 没中 → 脱钩，鱼受惊游走
 *           └─ 中了 → 必给鱼苗（成长仍在鱼苗阶段）
 *
 * 上钩概率参考百鬼夜行（R 约 28%，SR 约 12%，SSR 约 4%），
 * 所以 20 个鱼饵下场，通常能带回来两三条鱼苗，不再是稳赚。
 * 珍珠贝不再从鱼塘产出，只能通过小鱼运动会拿（金牌奖励）。
 *
 * 鱼塘等级和鱼苗一样按品质分档，目前只开放第 1 档（普通）。
 * 后续开放 SR / SSR 塘时，只改 openMax 与解锁价即可，
 * 逻辑层按 levels[].rarity 自动筛选可钓的鱼种。
 * ============================================================ */

module.exports = {
    /* 鱼塘等级。rarity 决定能钓到哪一档鱼（见 core/pond.js · poolOf） */
    levels: [
        { lv: 1, name: '普通鱼塘', rarity: 'R', unlockCost: 0 },
        { lv: 2, name: '稀有鱼塘', rarity: 'SR', unlockCost: 80000 },
        { lv: 3, name: '传说鱼塘', rarity: 'SSR', unlockCost: 500000 }
    ],

    /* 当前开放到第几档（只开普通塘） */
    openMax: 1,

    /* 鱼饵：按个买，抛一竿消耗一个；攒够 20 个才能进入抛竿玩法 */
    bait: {
        price: 10,
        perCatch: 1
    },

    /* ---- 0.32.0 抛竿钓鱼（百鬼夜行式）----
     * minBait        进入玩法所需鱼饵（≥20 才能点「抛竿钓鱼」下场）
     * castsPerRun    一场最多抛几竿（用剩的鱼饵留在背包里）
     * duration       一场限时（秒）
     * castCooldown   两次抛竿之间的最短间隔（秒），防连点一次扣好几个
     * hookTime       竿子从抛出到落水判定的时间（秒），鱼会在这期间游动 → 要预判
     * hitRadius      落点与鱼的距离 ≤ 该值算命中（像素）
     * captureRate    命中后各稀有度的上钩概率（参考百鬼夜行）
     *                 上钩只出鱼苗；珍珠贝只能从小鱼运动会拿
     * fleeTime       脱钩/空竿后鱼受惊加速游走的时间（秒）
     * spawnInterval  鱼群出现间隔区间（秒）
     * maxAlive       同屏最多几条鱼
     * speed          鱼游速区间（像素/秒）
     * swimGrowth     塘里展示用成长值区间（看起来是成鱼，钓上来仍是鱼苗）
     * fryGrowth      钓到的鱼苗成长值区间（必须 < economy.stage.juvenileAt）
     * resultsKeep    结算卡最多展示几条战利品 */
    game: {
        minBait: 20,
        castsPerRun: 20,
        duration: 30,
        castCooldown: 0.12,
        hookTime: 0.30,
        hitRadius: 40,
        captureRate: { R: 0.28, SR: 0.12, SSR: 0.04 },
        fleeTime: 1.1,
        spawnInterval: [0.5, 1.0],
        maxAlive: 6,
        speed: [28, 66],
        swimGrowth: [62, 92],
        fryGrowth: { min: 4, max: 32 },
        resultsKeep: 8
    },

    /* 珍珠贝（只能从小鱼运动会拿）：打破后 50% 出珍珠，珍珠卖 1 万 */
    oysterBreakRate: 0.5,
    pearlPrice: 10000
};
