/* ============================================================
 * ui/session.js · 界面瞬时状态
 *
 * 只存在于内存、不存盘的东西：面板开合、弹窗、飘提示、调试开关。
 * 渲染层读它，交互层写它。
 * ============================================================ */

module.exports = {
    /* 浏览器自动化读界面状态用；小游戏里 window 不存在，这行自然跳过 */
    /* 商店 */
    sheetOpen: false,
    sheetEase: 0,
    sheetTab: 0,        /* 0=商店 1=鱼苗 2=图鉴 3=鱼塘 4=仓库 */
    codexDetail: null,  /* 图鉴详情条目的序号（0 基），null = 不显示 */
    bagTab: 1,          /* 仓库子页：0=道具 1=鱼（默认落在鱼） */
    bagSels: [],        /* 仓库页选中的 key 列表（鱼 id / item:xxx） */
    bagMode: false,     /* 仓库批量模式：点格子是「加选」而不是「换选」 */
    pondTapAt: 0,       /* 上次抛竿时间戳，用来做连点冷却 */

    /* 繁育浮层 */
    breedOpen: false,
    breedMother: '',    /* 选中的雌鱼 id */
    breedFather: '',    /* 选中的雄鱼 id */

    /* 抛竿钓鱼浮层（0.32.0）：打开时是 core/pondgame.js 的 game 对象 */
    pondGame: null,

    /* 小鱼运动会浮层（0.30.0）：打开时是 { open, phase, eventIdx, page, pick, meet } */
    sports: null,

    /* 词牌阵浮层（1.1.0）：打开时是 core/word.js 的 run 对象 */
    word: null,

    /* 模态弹窗：{ type:'offline', seconds, gain, capped } */
    modal: null,

    /* 开宝箱演出：{ rarity, speciesId, speciesName, t, dur }，t 由渲染循环推进 */
    chest: null,

    /* 系统弹层（底栏「系统」按钮）：sysArmed > 0 表示清档已上膛，倒计时到 0 解除 */
    sysOpen: false,
    sysArmed: 0,

    /* 云存档浮层：从系统弹层里进去，盖在它上面 */
    cloudOpen: false,

    /* 存档码浮层：导出 / 导入本地存档。codeMsg 是面板里的状态提示 */
    codeOpen: false,
    codeText: '',
    codeMsg: '',
    codeMsgOk: true,

    /* 轻提示：{ text, t } */
    toast: null,

    /* 调试面板 */
    debug: {
        open: false,
        tapTimes: []
    },

    /* 帧率（调试面板显示用） */
    fps: 0,

    showToast: function (text) {
        this.toast = { text: text, t: 1.4 };
    }
};

if (typeof window !== 'undefined') window.__sheetState = module.exports;
