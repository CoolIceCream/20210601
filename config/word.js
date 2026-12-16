/* ============================================================
 * config/word.js · 词牌阵（1.1.0，简单版小丑牌）
 *
 * 从鱼塘页进入的肉鸽小玩法：
 *   每局 5 轮，每轮 3 张「词条牌」选 1 张收入牌阵；
 *   全局限 1 次「换一批」；5 张选满后按牌型 + 词条倍率结算。
 *
 * 词条牌 = 词条 + 等级（L1~L5，沿用 M12 的等级与配色）：
 *   等级越高，等级筹码越多（每级 +20）。
 *   10 条词条分 5 条「路」：财 / 养 / 繁 / 战 / 龙。
 *   同路 5 张 = 同花；同名多张 = 对子 / 三条 / 葫芦 / 四条 / 五连。
 *
 * 第一版只给 3 条词条带牌阵专属效果（简单好懂又够耐玩）：
 *   金鳞 gold_scale   每级 +12% 得分倍率（直接变现）
 *   双生 breed_twin   结算时把本局最后一张非双生牌多复制 1 份
 *   龙鳞 dragon_scale 百搭牌（凑牌型 / 凑三才都能当任意词条）+ 得分 ×1.5
 *   神行 / 扶摇 / 拔山 除了常规计数，三张齐还触发「三才」×1.5
 *   其余词条按「路 + 等级筹码」参与。
 *
 * 每局随机 2 条主路，主路牌出现权重翻倍，所以每局能凑的牌型不一样。
 * ============================================================ */

module.exports = {
    enabled: true,

    /* 每局 5 轮 / 每轮 3 选 1 / 全局 1 次换一批 */
    picks: 5,
    offerCount: 3,
    rerolls: 1,

    /* 每日免费次数（每天 0 点重置，和运动会同款 dayKey） */
    dailyLimit: 3,

    /* 开局随机主路：条数 + 出现权重倍数 */
    mainRoads: 2,
    mainWeight: 2,

    /* 各「路」的基础出现权重（龙鳞稀有，权重压低） */
    roadWeight: {
        wealth: 0.90,
        grow: 1.05,
        breed: 1.10,
        war: 1.15,
        dragon: 0.40
    },

    /* 新抽牌等级分布（累加 1）：L5 极少见，高等级主要靠运气 */
    lvWeights: [
        { lv: 1, p: 0.600 },
        { lv: 2, p: 0.270 },
        { lv: 3, p: 0.090 },
        { lv: 4, p: 0.032 },
        { lv: 5, p: 0.008 }
    ],

    /* 5 条路：glyph 是牌面圆徽上的单字，color 是路的主色 */
    roads: [
        { id: 'wealth', name: '财', glyph: '财', color: '#e0a23c', traits: ['gold_scale'] },
        { id: 'grow', name: '养', glyph: '养', color: '#6ea95c', traits: ['fast_grow', 'easy_feed'] },
        { id: 'breed', name: '繁', glyph: '繁', color: '#e78886', traits: ['breed_kin', 'breed_fast', 'breed_twin'] },
        { id: 'war', name: '战', glyph: '战', color: '#6fa8d8', traits: ['sprint', 'leap', 'grapple'] },
        { id: 'dragon', name: '龙', glyph: '龙', color: '#b487e0', traits: ['dragon_scale'] }
    ],

    /* 词条 → 路 */
    traitRoad: {
        gold_scale: 'wealth',
        fast_grow: 'grow',
        easy_feed: 'grow',
        breed_kin: 'breed',
        breed_fast: 'breed',
        breed_twin: 'breed',
        sprint: 'war',
        leap: 'war',
        grapple: 'war',
        dragon_scale: 'dragon'
    },

    /* 牌阵效果文案（{g} = 金鳞该等级倍率百分点，{chip} = 等级筹码） */
    traitWordDesc: {
        gold_scale: '得分倍率 +{g}%',
        fast_grow: '养路 · 只计等级筹码',
        easy_feed: '养路 · 只计等级筹码',
        breed_kin: '繁路 · 只计等级筹码',
        breed_fast: '繁路 · 只计等级筹码',
        breed_twin: '结算时复制最后一张牌 +1 份',
        sprint: '三才之一 · 集齐额外 ×1.5',
        leap: '三才之一 · 集齐额外 ×1.5',
        grapple: '三才之一 · 集齐额外 ×1.5',
        dragon_scale: '百搭牌 · 得分额外 ×1.5'
    },

    /* 算分：得分 = (baseChip + Σ等级 × levelChip) × 牌型倍率 × 词条倍率 */
    baseChip: 100,
    levelChip: 20,

    /* 牌型（按倍率从高到低排；priority 判定按数组顺序取第一个满足的） */
    patterns: [
        { id: 'five', name: '五连', mult: 6.0 },
        { id: 'four', name: '四条', mult: 4.5 },
        { id: 'flush', name: '同花', mult: 3.8 },
        { id: 'house', name: '葫芦', mult: 3.2 },
        { id: 'three', name: '三条', mult: 2.4 },
        { id: 'allDiff', name: '五色', mult: 2.2 },
        { id: 'twoPair', name: '两对', mult: 1.8 },
        { id: 'pair', name: '对子', mult: 1.4 },
        { id: 'high', name: '散牌', mult: 1.0 }
    ],

    /* 词条倍率 */
    goldPerLv: 0.12,       /* 金鳞每级 +12% 得分倍率 */
    dragonMult: 1.5,       /* 带龙鳞（含百搭）得分 ×1.5 */
    sanCai: {
        traits: ['sprint', 'leap', 'grapple'],
        mult: 1.5          /* 神行 + 扶摇 + 拔山 齐 → 三才 ×1.5（龙鳞可补缺） */
    },

    /* 分数档位与奖励（按 minScore 从高到低排，取首个达标档）
     * 按 2000 局模拟标定：随机乱选约 56% 银 / 9% 金 / 1.5% 彩；
     * 认真凑牌型（贪心）约 97% 银 / 60% 金 / 23% 彩。 */
    tiers: [
        { key: 'rainbow', name: '彩牌', minScore: 4000, coins: 8888, bait: 3, oyster: 1 },
        { key: 'gold', name: '金牌', minScore: 2000, coins: 6666, bait: 2, oyster: 1 },
        { key: 'silver', name: '银牌', minScore: 700, coins: 3888, bait: 1, oyster: 0 },
        { key: 'bronze', name: '铜牌', minScore: 0, coins: 1888, bait: 1, oyster: 0 }
    ]
};
