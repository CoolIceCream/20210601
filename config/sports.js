/* ============================================================
 * config/sports.js · 小鱼运动会（0.30.0）
 *
 * 入口在鱼塘页：从仓库挑 3 条鱼，分别参加 3 项比赛，
 * 每项 4 支队伍（玩家 1 条 + 3 条 NPC 鱼）：
 *   race     游泳竞速：4 条同场，连点冲刺
 *   jump     鲤跃龙门：每队 2 次机会取最高，按住蓄力松手起跳
 *   grapple  搏斗：4 队淘汰赛（半决赛 → 决赛），连点拔河
 *
 * 鱼的能力 = 稀有度 × 成长 × 物种擅长 × 进化阶 × 对应词条：
 *   神行 sprint → 竞速；扶摇 leap → 跃龙门；拔山 grapple → 搏斗
 *
 * 现在没有联机匹配，对手由 NPC 按玩家这条鱼的力量附近生成。
 * 每日有次数上限，奖励按三项总积分发（4/3/2/1 分）。
 * ============================================================ */

module.exports = {
    enabled: true,

    /* 每项参赛队伍上限：1 玩家 + 3 NPC */
    maxTeams: 4,

    events: [
        { id: 'race', name: '游泳竞速', short: '竞速', stat: '速度', trait: 'sprint' },
        { id: 'jump', name: '鲤跃龙门', short: '跃龙门', stat: '弹跳', trait: 'leap' },
        { id: 'grapple', name: '搏斗', short: '搏斗', stat: '力量', trait: 'grapple' }
    ],

    /* 运动能力 = 100 × 稀有度 × 成长 × 物种擅长 × 进化 × (1 + 词条/100) */
    rarityMul: { R: 1.00, SR: 1.06, SSR: 1.12 },
    growthFloor: 0.70,     /* 鱼苗按 70% 实力算，成鱼 100% */
    fitBonus: 0.15,        /* 物种擅长本项目的加成（见 species.sport） */
    evoBonus: 0.06,        /* 每进化一阶 +6%（金鲤鱼） */

    /* NPC 对手：不联机，按玩家鱼的战力乘以附近系数生成（保证有来有回） */
    npc: {
        teams: ['浪花队', '泡泡队', '珊瑚队', '贝壳队', '海星队', '水草队', '云朵队', '糖果队'],
        factors: {
            race: [0.84, 1.10],
            jump: [0.85, 1.08],
            grapple: [0.86, 1.10]
        }
    },

    /* ---- 游泳竞速 ----
     * 进度 0 → 100；基础速度 = 力量 × baseSpeed。
     * 连点累积 surge（衰减），速度倍率 = 1 + surge × surgeMul，封顶 surgeMax。
     * NPC 自带 aiMin~aiMax 的节奏加成。 */
    race: {
        track: 100,
        baseSpeed: 0.058,
        tapGain: 0.80,
        surgeMax: 2.4,
        surgeDecay: 3.2,
        surgeMul: 0.25,
        aiMin: 0.08,
        aiMax: 0.20,
        timeLimit: 30
    },

    /* ---- 鲤跃龙门 ----
     * 按住蓄力：0 → 110%/秒 走满；在 68~86% 最佳区松手最高（中心 1.12 倍）。
     * 蓄力不足线性衰减到 0.70；过载掉到 0.80。每队 2 次取最高。 */
    jump: {
        attempts: 2,
        chargeSpeed: 110,
        chargeMax: 110,
        perfectMin: 68,
        perfectMax: 86,
        center: 77,
        lowCoef: 0.70,
        highCoef: 0.80,
        perfectBoost: 0.12,
        npcMin: 0.80,
        npcMax: 1.10,
        animSeconds: 0.95,
        jitter: 0.015
    },

    /* ---- 搏斗 ----
     * 拔河：绳子位置 rope ∈ [-1, 1]。
     * 每次点击 +tapPush；对方每秒往回拉 npcPull × (对手力量 / 玩家力量)。
     * 推到 +1 直接胜；-1 直接负；到时间按绳子偏向判。 */
    grapple: {
        ropeLimit: 1,
        tapPush: 0.06,
        npcPull: 0.26,
        timeLimit: 14,
        aiMin: 0.92,
        aiMax: 1.08
    },

    /* 每项名次积分：第 1 名 4 分 … 第 4 名 1 分，三项满分 12 */
    points: [4, 3, 2, 1],

    /* 每日参赛次数（每天 0 点重置） */
    dailyLimit: 5,

    /* 总积分对应奖牌与奖励 */
    rewards: {
        gold: { minScore: 10, name: '金牌', coins: 6666, bait: 2, oyster: 1 },
        silver: { minScore: 7, name: '银牌', coins: 3888, bait: 1, oyster: 0 },
        bronze: { minScore: 0, name: '铜牌', coins: 1888, bait: 1, oyster: 0 }
    }
};
