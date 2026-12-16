/* ============================================================
 * config/word.js · 词牌阵 · 词条对战（1.2.0）
 *
 * 玩法改成和 NPC 对战（对手数据独立成 run.npc，后续可替换为真人玩家数据）：
 *   - 一共 5 轮，双方每轮各出 1 张词条牌，凑成 5 张牌阵；
 *   - 每轮结束比较双方「当前牌阵总分」，我方更高记 1 个胜场；
 *   - 第 5 轮结束比最终总分，高者获胜；
 *   - 获胜后可从对手出的 5 张牌里抽 1 张加入自己的词条库；
 *   - 自己的词条库只能从自己已有的小鱼词条里获得（外加对战赢来的牌）。
 *   - 每局结束奖励 1 条鱼苗：胜场越多稀有度越高（0-2 R / 3-4 SR / 5 SSR），
 *     鱼种在该稀有度里随机，词条从对手出的词库里随机抽，最多 3 条。
 *
 * 算分沿用：得分 =（基础筹码 + Σ等级 × 20）× 牌型倍率 × 金鳞 × 龙鳞 × 三才
 * ============================================================ */

module.exports = {
    enabled: true,

    /* 5 轮 / 每轮 3 张选 1 张 */
    picks: 5,
    offerCount: 3,

    /* 每日免费次数（每天 0 点重置，和运动会同款 dayKey） */
    dailyLimit: 3,

    /* 奖励鱼苗：最多带 3 条词条（从对手词库随机抽） */
    traitLimit: 3,

    /* 各「路」的基础出现权重（NPC 抽牌用；龙鳞稀有，权重压低） */
    roadWeight: {
        wealth: 0.90,
        grow: 1.05,
        breed: 1.10,
        war: 1.15,
        dragon: 0.40
    },
    npcDragonWeight: 0.12,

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

    /* 牌面效果文案（{g} = 金鳞该等级倍率百分点，{chip} = 等级筹码） */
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

    /* 牌型（按倍率从高到低排；判定按数组顺序取第一个满足的） */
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

    /* NPC 对手（牌桌老龟）：以后真人匹配时，把对手 5 轮出的牌直接塞进 run.npcHand 即可，
     * 这里只是离线 NPC 的难度曲线 —— 越往后等级越高、越会挑牌 */
    npcName: '牌桌老龟',
    rounds: [
        { tag: '试探', lvWeights: [{ lv: 1, p: 0.80 }, { lv: 2, p: 0.20 }] },
        { tag: '认真', lvWeights: [{ lv: 1, p: 0.55 }, { lv: 2, p: 0.38 }, { lv: 3, p: 0.07 }] },
        { tag: '加压', lvWeights: [{ lv: 1, p: 0.25 }, { lv: 2, p: 0.50 }, { lv: 3, p: 0.22 }, { lv: 4, p: 0.03 }] },
        { tag: '发力', lvWeights: [{ lv: 1, p: 0.10 }, { lv: 2, p: 0.45 }, { lv: 3, p: 0.35 }, { lv: 4, p: 0.09 }, { lv: 5, p: 0.01 }] },
        { tag: '全力', lvWeights: [{ lv: 2, p: 0.20 }, { lv: 3, p: 0.45 }, { lv: 4, p: 0.28 }, { lv: 5, p: 0.07 }] }
    ],

    /* 胜场 → 奖励鱼苗稀有度（按顺序取第一个达标档） */
    fryRarity: [
        { minWins: 5, rarity: 'SSR' },
        { minWins: 3, rarity: 'SR' },
        { minWins: 0, rarity: 'R' }
    ]
};
