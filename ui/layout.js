/* ============================================================
 * ui/layout.js · 布局常量与命中区域
 *
 * 所有"东西画在哪、点到哪算命中"都集中在这里，
 * 渲染和触摸用的是同一份坐标，不会出现画一处点另一处。
 *
 * 商店分两页：
 *   tab 0  道具（config/items.js，单列）
 *   tab 1  鱼苗（config/species.js，两列卡片）
 * 面板高度取两页的较大值，切页时不会跳动。
 * ============================================================ */

var C = require('../render/canvas.js');
var U = require('../render/util.js');
var cfg = require('../config/index.js');

var W = C.W;
var H = C.H;

var TOP = C.SB + 10;

/* 按钮不再浮在水面上：位置由 render/canvas.js 的三段分区算出来，
 * 缸盖下面才是水，缸底以下才是底座，按钮永远落在底座上 */
/* ---- 底部悬浮按钮（M13：底栏木板删掉）----
 * 五个入口不再坐在一条底栏上，而是浮在水底：
 * 上面一枚圆形徽章（图标），下面压一张胶囊标签（文字）。
 * 槽位只用来算横向排布，画和点仍走同一份坐标。
 * 槽位之间的缝是水面，点那里照常撒食。 */
var BTN_GAP = 8;
var BTN_W = (W - 28 - BTN_GAP * 4) / 5;
var BTN_H = C.BTN_H;
var BTN_Y = C.BTN_Y;
var BTN_X0 = 14;

/* 圆形徽章半径 / 胶囊标签尺寸：窄屏按槽宽收，不会互相压到 */
var BTN_R = Math.min(25, (BTN_W - 8) / 2);
var DOCK_PILL_W = Math.min(58, BTN_W - 10);
var DOCK_PILL_H = 22;

function barBtn(i) {
    return { x: BTN_X0 + (BTN_W + BTN_GAP) * i, y: BTN_Y, w: BTN_W, h: BTN_H };
}

var STORE_BTN = barBtn(0);
var BAG_BTN = barBtn(1);
var POND_BTN = barBtn(2);
var CODEX_BTN = barBtn(3);
var SYS_BTN = barBtn(4);

/* 五枚按钮的命中区：触摸层用它判断「这点在按钮上，不算水面」 */
var DOCK_RECTS = [STORE_BTN, BAG_BTN, POND_BTN, CODEX_BTN, SYS_BTN];

function inDock(x, y) {
    for (var i = 0; i < DOCK_RECTS.length; i++) {
        if (U.inRect(x, y, DOCK_RECTS[i])) return true;
    }
    return false;
}

/* 胶囊标签：贴着自己那格居中，底边和槽位底边对齐 */
function dockPillRect(i) {
    var r = DOCK_RECTS[i] || STORE_BTN;
    return {
        x: r.x + (r.w - DOCK_PILL_W) / 2,
        y: r.y + r.h - DOCK_PILL_H,
        w: DOCK_PILL_W,
        h: DOCK_PILL_H
    };
}

/* ---- 选中鱼的信息卡（M14）----
 * 点鱼不再往头顶弹价签，改成屏幕底部一张固定卡：
 *   名字 · 阶段 · 性别 → 成长 / 饱食 / 卖价 → 词条胶囊 → 「捞出」按钮
 * 金鲤鱼带龙鳞时，按钮行多出第二枚「吞噬」。
 *
 * 为什么固定在屏幕坐标而不是跟着鱼：
 *   放大 2× 后鱼可能游到屏幕边缘，头顶价签会被裁掉；
 *   而且信息卡是「操作面板」，不是鱼的附属物，放底部更好点。
 * 卡片底边压在悬浮按钮上方 14px，两者不重叠。 */
var FISH_CARD_H = 156;

function fishCardRect() {
    var w = Math.min(W - 28, 364);
    return { x: (W - w) / 2, y: C.BTN_Y - 14 - FISH_CARD_H, w: w, h: FISH_CARD_H };
}

/* 卡片底部按钮：0 = 捞出，1 = 吞噬（只有金鲤鱼带龙鳞时才有） */
function fishCardBtnRect(k, count) {
    var c = fishCardRect();
    var n = Math.max(1, count || 1);
    var gap = 10;
    var bw = (c.w - 28 - gap * (n - 1)) / n;
    return { x: c.x + 14 + k * (bw + gap), y: c.y + c.h - 52, w: bw, h: 40 };
}

/* ---- 鱼缸内悬浮动作按钮（M17）----
 * 鱼缸右上角并排两枚糖果胶囊：
 *   0 = 一键捕捞（当前缸的成鱼一次全捞进仓库）
 *   1 = 繁育（直接打开繁育浮层，不用先进仓库）
 * 底部主栏仍是 5 个入口，不和它们抢位置。 */
var ACT_BTN_H = 38;
var ACT_BTN_Y = C.TANK_TOP + 12;
var ACT_BTN_GAP = 8;
var ACT_BTN_W0 = 104;   /* 一键捕捞 */
var ACT_BTN_W1 = 70;    /* 繁育 */
var ACT_BTN_RIGHT = W - 16;

function actBtnRect(k) {
    if (k === 0) {
        return {
            x: ACT_BTN_RIGHT - ACT_BTN_W1 - ACT_BTN_GAP - ACT_BTN_W0,
            y: ACT_BTN_Y, w: ACT_BTN_W0, h: ACT_BTN_H
        };
    }
    return { x: ACT_BTN_RIGHT - ACT_BTN_W1, y: ACT_BTN_Y, w: ACT_BTN_W1, h: ACT_BTN_H };
}

/* ---- 缸内缩放（M10 去按钮）----
 * 原来贴在玻璃右上角的 +/− 两枚按钮已经删掉：
 * 玻璃整块都还给鱼，缩放只靠双指捏合、平移只靠单指滑动、双击还原。
 * 这里只剩一个只读的倍率角标位置，用来在放大时提示当前倍率。
 * M17 起右上角让给悬浮动作按钮，角标挪到它们下面一行。 */
var ZOOM_BADGE = { x: W - 60, y: C.TANK_TOP + 58, w: 46, h: 20 };

/* ---- 顶部：玩家卡 + 两个资源条 ----
 * 左边一张卡：头像 + 缸名 + 鱼位进度；右边两条胶囊：鱼币、鱼数。
 * 卡和胶囊之间那 86px 的缝正好够放 3 个缸号圆点（多缸时才出现）。 */
var CARD = { x: 14, y: TOP, w: 160, h: 58 };

var PILL_W = 116;
var PILL_H = 27;
var COIN_PILL = { x: W - 14 - PILL_W, y: TOP, w: PILL_W, h: PILL_H };
var FISH_PILL = { x: W - 14 - PILL_W, y: TOP + PILL_H + 4, w: PILL_W, h: PILL_H };

/* 头像：卡片左边那枚圆形 */
var AVATAR = { cx: CARD.x + 27, cy: CARD.y + CARD.h / 2, r: 19 };

/* 鱼位进度条：名字下面那一条 */
var BAR = {
    x: CARD.x + 66,      /* 和名字左对齐，不要贴着头像 */
    y: CARD.y + 36,
    w: CARD.w - 76,
    h: 10
};

/* ---- 鱼缸切换（M2，M6 改成圆点）----
 * 原来是一排 44×24 的胶囊，塞不进新顶部；改成三个小圆点，
 * 放在玩家卡和资源条之间的缝里。 */
var TANK_TAB_W = 22;
var TANK_TAB_H = 22;
var TANK_TAB_GAP = 5;
var TANK_TAB_Y = TOP + 17;

function tankTabRect(i, total) {
    var n = total || 1;
    var all = n * TANK_TAB_W + (n - 1) * TANK_TAB_GAP;
    var left = CARD.x + CARD.w;
    var span = COIN_PILL.x - left;
    return {
        x: left + (span - all) / 2 + i * (TANK_TAB_W + TANK_TAB_GAP),
        y: TANK_TAB_Y,
        w: TANK_TAB_W,
        h: TANK_TAB_H
    };
}

/* ---- 商店面板 ---- */
var ITEM_H = 70;
var ITEM_GAP = 9;
var ITEM_TOP = 92;          /* 标题 + tab 之下 */

/* 鱼苗页：普通 / 稀有 / 传说 / 传奇，竖排四张宽卡。
 * 每张卡要放下「文字名 + 可能开出哪些鱼 + 卖价区间 + 买按钮」，
 * 3 列小卡塞不下，所以改成整行卡片。 */
var EGG_ROWS = 4;
var EGG_H = 104;
var EGG_GAP = 10;
var EGG_TOP = 92;

/* ---- 图鉴页：第三个页签 ----
 * 两列 × N 行，10 条鱼（含隐藏款）刚好 5 行。
 * 卡片要放缩略图 + 名字 + 稀有度，比鱼苗卡扁一些。 */
var CODEX_COLS = 2;
var CODEX_CARD_H = 86;
var CODEX_GAP = 9;
var CODEX_TOP = 116;   /* 进度条在 88~108，卡片从 116 起，留出间距 */
var CODEX_ROWS = Math.ceil(cfg.species.length / CODEX_COLS);

/* ---- M9 鱼塘页（第 4 个页签）----
 * 上半是池塘插图，下半是等级/鱼饵信息和两颗大按钮：
 * 抛竿钓鱼 + 小鱼运动会（0.30.0）。 */
var POND_TOP = 92;
var POND_SCENE_H = 196;
var POND_CAST_Y = POND_TOP + POND_SCENE_H + 58;
var POND_CAST_H = 56;
var POND_SPORT_Y = POND_CAST_Y + POND_CAST_H + 14;
var POND_SPORT_H = 56;
var POND_WORD_Y = POND_SPORT_Y + POND_SPORT_H + 14;
var POND_WORD_H = 56;

/* ---- M15 仓库页（第 5 个页签）----
 * 两个子页（道具 / 鱼）共用一套版式，照参考游戏改的：
 *
 *   子页签行（右端钉着「繁育」）
 *   容量行  鱼篓 12/60        [批量] [全选]
 *   ┌──┬──┬──┬──┬──┐  ← 5 列网格，格子带稀有度描边
 *   ├──┼──┼──┼──┼──┤
 *   └──┴──┴──┴──┴──┘
 *   详情卡：图标 + 名称 + 单价 + 一行说明 + 底部两枚按钮
 *
 * 行数跟着屏高走：大屏 4 行 20 格，小屏退到 3 行 / 2 行，
 * 格子高度也随之压缩，不会把详情卡挤出屏幕。
 * 以前是 3×3 只有 9 格，鱼一多就得翻。
 */
var BAG_TOP = 92;                  /* 子页签行（相对面板顶部） */
var BAG_SUB_H = 28;
var BAG_SUB_GAP = 7;
var BAG_BREED_W = 60;              /* 右侧「繁育」胶囊 */
/* 0.25.0 去掉了鱼苗子页，只剩「道具 / 鱼」两页 */
var BAG_SUB_COUNT = 2;
var BAG_SUB_W = (W - 36 - BAG_BREED_W - 10 - BAG_SUB_GAP * (BAG_SUB_COUNT - 1)) / BAG_SUB_COUNT;

var BAG_CONTENT_TOP = BAG_TOP + BAG_SUB_H + 12;

/* 容量行（「鱼篓 12/60」+ 批量 / 全选两枚小胶囊） */
var BAG_HDR_H = 24;
var BAG_HDR_Y = BAG_CONTENT_TOP;

var BAG_COLS = 5;
var BAG_GAP = 7;
var BAG_CELL_W = (W - 32 - BAG_GAP * (BAG_COLS - 1)) / BAG_COLS;
var BAG_GRID_Y = BAG_HDR_Y + BAG_HDR_H + 8;

/* 底部详情卡：图标、名称、单价、说明、两枚按钮 */
/* 152 时词条标签行正好贴在按钮上沿（84+16 = 100 = 按钮顶），
 * 加 12px 让标签和按钮分开，网格那边少 12px 仍然放得下 4 行 */
var BAG_DETAIL_H = 164;
var BAG_DETAIL_BTN_H = 40;

/* 网格能占多高 = 面板最多能多高 − 上下固定部分 */
var BAG_PANEL_MAX = Math.min(H * 0.92, H - 20);
var BAG_FIXED_H = BAG_GRID_Y + 12 + BAG_DETAIL_H + 22;
var BAG_ROOM = Math.max(96, BAG_PANEL_MAX - BAG_FIXED_H);

var BAG_ROWS = 4;
while (BAG_ROWS > 2 &&
    (BAG_ROOM - (BAG_ROWS - 1) * BAG_GAP) / BAG_ROWS < 62) {
    BAG_ROWS -= 1;
}

/* 格子别太瘦长：窄屏按宽度的 1.28 倍封顶 */
var BAG_CELL_H = Math.min(84, BAG_CELL_W * 1.28,
    (BAG_ROOM - (BAG_ROWS - 1) * BAG_GAP) / BAG_ROWS);
BAG_CELL_H = Math.max(52, BAG_CELL_H);

var BAG_GRID_H = BAG_ROWS * BAG_CELL_H + (BAG_ROWS - 1) * BAG_GAP;
var BAG_GRID_CAP = BAG_COLS * BAG_ROWS;
var BAG_DETAIL_Y = BAG_GRID_Y + BAG_GRID_H + 12;

/* 容量行右侧两枚小胶囊 */
var BAG_CHIP_W = 54;
var BAG_CHIP_H = 22;
var BAG_CHIP_GAP = 8;

var TAB_H = 30;
/* 5 个页签按屏宽等分：原来写死 64，320 宽的老机型会把「仓库」顶出屏幕 */
var TAB_W = (W - 36 - 8 * 4) / 5;

/* 面板底部留白：要容得下底部那行提示文字 + 安全区，
 * 留小了提示会直接压在最后一行卡片上 */
var BOTTOM_PAD = 72;

var itemsBottom = ITEM_TOP + cfg.items.length * (ITEM_H + ITEM_GAP) - ITEM_GAP;
var eggsBottom = EGG_TOP + EGG_ROWS * (EGG_H + EGG_GAP) - EGG_GAP;
var codexBottom = CODEX_TOP + CODEX_ROWS * (CODEX_CARD_H + CODEX_GAP) - CODEX_GAP;
var pondBottom = POND_WORD_Y + POND_WORD_H;
var bagBottom = BAG_DETAIL_Y + BAG_DETAIL_H;

var SHEET_H = Math.min(H * 0.9,
    Math.max(itemsBottom, eggsBottom, codexBottom, pondBottom, bagBottom) + BOTTOM_PAD);

function sheetTop(ease) {
    return H - SHEET_H * ease;
}

function tabRect(i, ease) {
    var top = sheetTop(ease);
    return { x: 18 + i * (TAB_W + 8), y: top + 52, w: TAB_W, h: TAB_H };
}

function itemRect(i, ease) {
    var top = sheetTop(ease);
    return { x: 16, y: top + ITEM_TOP + i * (ITEM_H + ITEM_GAP), w: W - 32, h: ITEM_H };
}

function buyRect(i, ease) {
    var r = itemRect(i, ease);
    return { x: r.x + r.w - 88, y: r.y + 16, w: 78, h: 38 };
}

function eggRect(i, ease) {
    var top = sheetTop(ease);
    return {
        x: 16,
        y: top + EGG_TOP + i * (EGG_H + EGG_GAP),
        w: W - 32,
        h: EGG_H
    };
}

function eggBuyRect(i, ease) {
    var r = eggRect(i, ease);
    return { x: r.x + r.w - 100, y: r.y + (EGG_H - 40) / 2, w: 88, h: 40 };
}

/* 卡片左侧的「代表鱼」缩略图（该档卖价最高的那条） */
function eggThumbRect(i, ease) {
    var r = eggRect(i, ease);
    var s = 58;
    return { x: r.x + 10, y: r.y + (EGG_H - s) / 2, w: s, h: s };
}

/* 图鉴：进度条 + 两列卡片 */
function codexProgressRect(ease) {
    var top = sheetTop(ease);
    return { x: 18, y: top + 88, w: W - 36, h: 20 };
}

function codexRect(i, ease) {
    var top = sheetTop(ease);
    var col = i % CODEX_COLS;
    var row = Math.floor(i / CODEX_COLS);
    var gapX = 10;
    var cw = (W - 32 - gapX) / CODEX_COLS;
    return {
        x: 16 + col * (cw + gapX),
        y: top + CODEX_TOP + row * (CODEX_CARD_H + CODEX_GAP),
        w: cw,
        h: CODEX_CARD_H
    };
}

/* 缩略图圆框：贴卡片左边 */
function codexThumbRect(r) {
    var rad = 26;
    return { cx: r.x + 10 + rad, cy: r.y + r.h / 2, r: rad };
}

/* 详情浮层：屏幕居中的大卡 */
function codexDetailRect(ease) {
    var w = W - 44;
    var h = 390;
    return { x: (W - w) / 2, y: (H - h) / 2, w: w, h: h };
}

/* 大图放右上角，资料从左侧往下排，互不压字 */
function codexDetailThumb(d) {
    return { cx: d.x + d.w - 72, cy: d.y + 132, r: 42 };
}

function codexDetailClose(d) {
    var s = 34;
    return { x: d.x + d.w - s - 12, y: d.y + 12, w: s, h: s };
}

/* ---- 鱼塘页 ---- */
function pondSceneRect(ease) {
    var top = sheetTop(ease);
    return { x: 16, y: top + POND_TOP, w: W - 32, h: POND_SCENE_H };
}

function pondCastRect(ease) {
    var top = sheetTop(ease);
    return { x: 16, y: top + POND_CAST_Y, w: W - 32, h: POND_CAST_H };
}

function pondSportRect(ease) {
    var top = sheetTop(ease);
    return { x: 16, y: top + POND_SPORT_Y, w: W - 32, h: POND_SPORT_H };
}

function pondWordRect(ease) {
    var top = sheetTop(ease);
    return { x: 16, y: top + POND_WORD_Y, w: W - 32, h: POND_WORD_H };
}

/* ---- 0.30.0 小鱼运动会（全屏浮层）----
 * 浮层盖在商店面板之上，所有命中区仍集中在 layout，
 * 渲染（render/sports.js）与触摸（ui/touch.js）共用这一份坐标。
 * 浮层内部分 5 个阶段：
 *   lineup   选鱼 + 分配 3 个项目
 *   race / jump / grapple  三项比赛进行中
 *   eventEnd 单项名次卡
 *   meetEnd  总成绩 + 奖励
 */
var SP_TOP = C.SB + 12;
var SP_SAFE = Math.min(C.SAFE_BOTTOM || 0, 16);
var SP_BOTTOM = H - 18 - SP_SAFE;
var SP_EVENT_Y = SP_TOP + 46;

function sportsCloseRect() {
    return { x: W - 52, y: SP_TOP, w: 36, h: 36 };
}

/* --- 报名页：3 个项目卡 + 鱼格 + 底部按钮 --- */
var SP_EV_Y = SP_TOP + 48;
var SP_EV_H = 62;
var SP_EV_GAP = 8;

function sportsEventCardRect(k) {
    return { x: 14, y: SP_EV_Y + k * (SP_EV_H + SP_EV_GAP), w: W - 28, h: SP_EV_H };
}

var SP_PICKER_Y = SP_EV_Y + 3 * SP_EV_H + 2 * SP_EV_GAP + 14;
var SP_GRID_Y = SP_PICKER_Y + 30;
var SP_CELL_GAP = 8;
var SP_COLS = 4;
var SP_CELL_W = (W - 28 - SP_CELL_GAP * (SP_COLS - 1)) / SP_COLS;
var SP_BTN_H = 54;
var SP_BTN_Y = SP_BOTTOM - SP_BTN_H;
/* 底部操作条上方留 80 给提示卡；剩余高度给鱼格（高屏 3 行、矮屏 2 行） */
var SP_GRID_ROOM = SP_BTN_Y - 14 - 80 - 10 - SP_GRID_Y;
var SP_GRID_ROWS = SP_GRID_ROOM >= (3 * 74 + 16) ? 3 : 2;
var SP_CELL_H = Math.max(64, Math.min(88,
    (SP_GRID_ROOM - (SP_GRID_ROWS - 1) * SP_CELL_GAP) / SP_GRID_ROWS));
SP_CELL_H = Math.min(SP_CELL_H, SP_CELL_W * 1.06);
var SP_PER_PAGE = SP_COLS * SP_GRID_ROWS;
var SP_GRID_H = SP_GRID_ROWS * SP_CELL_H + (SP_GRID_ROWS - 1) * SP_CELL_GAP;

function sportsPickCellRect(i) {
    var col = i % SP_COLS;
    var row = Math.floor(i / SP_COLS);
    return {
        x: 14 + col * (SP_CELL_W + SP_CELL_GAP),
        y: SP_GRID_Y + row * (SP_CELL_H + SP_CELL_GAP),
        w: SP_CELL_W,
        h: SP_CELL_H
    };
}

function sportsPickerPrevRect() {
    return { x: W - 106, y: SP_PICKER_Y, w: 26, h: 26 };
}
function sportsPickerNextRect() {
    return { x: W - 40, y: SP_PICKER_Y, w: 26, h: 26 };
}
function sportsHintRect() {
    return { x: 14, y: SP_GRID_Y + SP_GRID_H + 10, w: W - 28, h: 68 };
}
function sportsAutoBtnRect() {
    return { x: 14, y: SP_BTN_Y, w: 112, h: SP_BTN_H };
}
function sportsStartBtnRect() {
    var a = sportsAutoBtnRect();
    return { x: a.x + a.w + 10, y: a.y, w: W - 28 - a.w - 10, h: SP_BTN_H };
}

/* --- 三项比赛场地 ---
 * 高屏把场地尽量拉大（泳池 / 龙门 / 擂台更有气势），操作板吃剩下的高度；
 * 矮屏（667 一类）按比例收缩，保证操作板至少还有 110~190。 */
var SP_AREA = SP_BOTTOM - SP_EVENT_Y;
function sportsRacePoolRect() {
    var h = Math.min(390, Math.max(230, Math.round(SP_AREA * 0.50)));
    return { x: 14, y: SP_EVENT_Y, w: W - 28, h: h };
}
function sportsPadRect() {
    var p = sportsRacePoolRect();
    var y = p.y + p.h + 14;
    return { x: 14, y: y, w: W - 28, h: Math.max(120, SP_BOTTOM - y) };
}

function sportsJumpArenaRect() {
    var h = Math.min(380, Math.max(210, Math.round(SP_AREA * 0.48)));
    return { x: 14, y: SP_EVENT_Y, w: W - 28, h: h };
}
function sportsJumpBoardRect() {
    var a = sportsJumpArenaRect();
    return { x: 14, y: a.y + a.h + 8, w: W - 28, h: 124 };
}
function sportsJumpPadRect() {
    var b = sportsJumpBoardRect();
    var y = b.y + b.h + 10;
    return { x: 14, y: y, w: W - 28, h: Math.max(110, SP_BOTTOM - y) };
}

function sportsGrappleBracketRect() {
    return { x: 14, y: SP_EVENT_Y, w: W - 28, h: 84 };
}
function sportsGrappleArenaRect() {
    var h = Math.min(290, Math.max(190, Math.round(SP_AREA * 0.36)));
    return { x: 14, y: SP_EVENT_Y + 92, w: W - 28, h: h };
}
function sportsGrapplePadRect() {
    var a = sportsGrappleArenaRect();
    var y = a.y + a.h + 10;
    return { x: 14, y: y, w: W - 28, h: Math.max(110, SP_BOTTOM - y) };
}

/* --- 结算卡 --- */
function sportsEventEndCardRect() {
    var w = W - 56;
    var h = 372;
    return { x: (W - w) / 2, y: Math.max(SP_TOP + 40, Math.round((H - h) / 2 - 10)), w: w, h: h };
}
function sportsEventEndBtnRect() {
    var c = sportsEventEndCardRect();
    return { x: c.x + 24, y: c.y + c.h - 64, w: c.w - 48, h: 46 };
}
function sportsMeetEndCardRect() {
    var w = W - 48;
    var h = Math.min(470, H - 170);
    return { x: (W - w) / 2, y: Math.max(SP_TOP + 44, Math.round((H - h) / 2 - 10)), w: w, h: h };
}
function sportsMeetEndBtnRect(k) {
    var c = sportsMeetEndCardRect();
    var gap = 10;
    var bw = (c.w - 40 - gap) / 2;
    return { x: c.x + 16 + k * (bw + gap), y: c.y + c.h - 60, w: bw, h: 44 };
}

/* ---- 0.32.0 抛竿钓鱼（全屏浮层，参考百鬼夜行）----
 * 头部标题 + 大池塘 + 底部信息条；结算时盖一张战利品卡。
 * 池塘区域是唯一的「抛竿」命中区，坐标也会交给 core/pondgame 当鱼的活动范围。 */
var FG_TOP = C.SB + 12;
var FG_SAFE = Math.min(C.SAFE_BOTTOM || 0, 16);
var FG_BOTTOM = H - 18 - FG_SAFE;
var FG_POND_Y = FG_TOP + 46;
var FG_INFO_H = 64;
var FG_POND_H = Math.max(260, Math.min(H - 180, FG_BOTTOM - FG_POND_Y - FG_INFO_H - 12));

function pondGameCloseRect() {
    return { x: W - 52, y: FG_TOP, w: 36, h: 36 };
}
function pondGamePondRect() {
    return { x: 14, y: FG_POND_Y, w: W - 28, h: FG_POND_H };
}
function pondGameInfoRect() {
    var p = pondGamePondRect();
    var y = p.y + p.h + 12;
    return { x: 14, y: y, w: W - 28, h: Math.min(FG_INFO_H, Math.max(44, FG_BOTTOM - y)) };
}
function pondGameEndCardRect() {
    var w = W - 48;
    var h = Math.min(500, H - 190);
    return { x: (W - w) / 2, y: Math.max(FG_TOP + 40, Math.round((H - h) / 2 - 8)), w: w, h: h };
}
function pondGameEndBtnRect(k) {
    var c = pondGameEndCardRect();
    var gap = 10;
    var bw = (c.w - 36 - gap) / 2;
    return { x: c.x + 18 + k * (bw + gap), y: c.y + c.h - 16 - 46, w: bw, h: 46 };
}

/* ---- 1.2.0 词牌阵 · 词条对战（全屏浮层）----
 *   顶部标题 + 右上关闭
 *   我方 / 对手 总分条（含轮次与胜场圆点）
 *   对手词库：5 张小牌
 *   我方牌阵：5 个词条槽
 *   当前牌型 / 预估分条
 *   3 张待选词条牌（来自自己的词条库）
 *   底部：词条库说明
 *   5 轮结束 → 赢了先抽对手一张牌（steal 浮层）→ 结算卡 */
var WD_TOP = C.SB + 12;
var WD_SAFE = Math.min(C.SAFE_BOTTOM || 0, 16);
var WD_BOTTOM = H - 18 - WD_SAFE;

var WD_SCORE_Y = WD_TOP + 46;
var WD_SCORE_H = 54;

var WD_NPC_LABEL_Y = WD_SCORE_Y + WD_SCORE_H + 8;
var WD_NPC_GAP = 5;
var WD_NPC_CARD_W = 44;
var WD_NPC_CARD_H = 54;
var WD_NPC_Y = WD_NPC_LABEL_Y + 14;

var WD_SLOT_GAP = 6;
var WD_SLOT_W = Math.floor((W - 28 - WD_SLOT_GAP * 4) / 5);
var WD_SLOT_H = Math.round(WD_SLOT_W * 1.28);
var WD_SLOT_Y = WD_NPC_Y + WD_NPC_CARD_H + 10;

var WD_COMBO_H = 40;
var WD_COMBO_Y = WD_SLOT_Y + WD_SLOT_H + 8;

var WD_FOOT_H = 42;
var WD_FOOT_Y = WD_BOTTOM - WD_FOOT_H;

var WD_CARD_GAP = 12;
var WD_CARD_W = Math.floor((W - 28 - WD_CARD_GAP * 2) / 3);
var WD_CARD_Y = WD_COMBO_Y + WD_COMBO_H + 28;
var WD_CARD_H = Math.min(214, Math.max(170, WD_FOOT_Y - 10 - WD_CARD_Y));

function wordCloseRect() {
    return { x: W - 52, y: WD_TOP, w: 36, h: 36 };
}
function wordScoreRect() {
    return { x: 14, y: WD_SCORE_Y, w: W - 28, h: WD_SCORE_H };
}
function wordNpcCardRect(i) {
    var span = WD_NPC_CARD_W * 5 + WD_NPC_GAP * 4;
    var x0 = 14 + (W - 28 - span) / 2;
    return { x: x0 + i * (WD_NPC_CARD_W + WD_NPC_GAP), y: WD_NPC_Y, w: WD_NPC_CARD_W, h: WD_NPC_CARD_H };
}
function wordSlotRect(i) {
    var span = WD_SLOT_W * 5 + WD_SLOT_GAP * 4;
    var x0 = 14 + (W - 28 - span) / 2;
    return { x: x0 + i * (WD_SLOT_W + WD_SLOT_GAP), y: WD_SLOT_Y, w: WD_SLOT_W, h: WD_SLOT_H };
}
function wordComboRect() {
    return { x: 14, y: WD_COMBO_Y, w: W - 28, h: WD_COMBO_H };
}
function wordOfferRect(i) {
    var span = WD_CARD_W * 3 + WD_CARD_GAP * 2;
    var x0 = 14 + (W - 28 - span) / 2;
    return { x: x0 + i * (WD_CARD_W + WD_CARD_GAP), y: WD_CARD_Y, w: WD_CARD_W, h: WD_CARD_H };
}
function wordFootTipRect() {
    return { x: 14, y: WD_FOOT_Y, w: W - 28, h: WD_FOOT_H };
}
function wordStealCardBoxRect() {
    var w = W - 36, h = 286;
    return { x: 18, y: Math.max(WD_TOP + 30, Math.round((H - h) / 2)), w: w, h: h };
}
function wordStealCardRect(i) {
    var c = wordStealCardBoxRect();
    var gap = 6;
    var cw = Math.floor((c.w - 36 - gap * 4) / 5);
    var span = cw * 5 + gap * 4;
    var x0 = c.x + (c.w - span) / 2;
    return { x: x0 + i * (cw + gap), y: c.y + 68, w: cw, h: 88 };
}
function wordStealSkipRect() {
    var c = wordStealCardBoxRect();
    var w = 130, h = 40;
    return { x: c.x + (c.w - w) / 2, y: c.y + c.h - 16 - h, w: w, h: h };
}
function wordResultCardRect() {
    var w = W - 30;
    var h = Math.min(540, H - 60);
    return { x: (W - w) / 2, y: Math.max(WD_TOP + 8, Math.round((H - h) / 2)), w: w, h: h };
}
function wordResultBtnRect(k) {
    var c = wordResultCardRect();
    var gap = 10;
    var bw = (c.w - 36 - gap) / 2;
    return { x: c.x + 18 + k * (bw + gap), y: c.y + c.h - 16 - 46, w: bw, h: 46 };
}

/* ---- 仓库页：5 列网格（三个子页共用）---- */
function bagCellRect(i, ease) {
    var top = sheetTop(ease);
    var col = i % BAG_COLS;
    var row = Math.floor(i / BAG_COLS);
    return {
        x: 16 + col * (BAG_CELL_W + BAG_GAP),
        y: top + BAG_GRID_Y + row * (BAG_CELL_H + BAG_GAP),
        w: BAG_CELL_W,
        h: BAG_CELL_H
    };
}

/* ---- 仓库页：子页签（0=道具 1=鱼）---- */
function bagTabRect(i, ease) {
    var top = sheetTop(ease);
    return {
        x: 18 + i * (BAG_SUB_W + BAG_SUB_GAP),
        y: top + BAG_TOP,
        w: BAG_SUB_W,
        h: BAG_SUB_H
    };
}

/* 容量行右侧两枚小胶囊：0 = 批量开关，1 = 全选 / 清空 */
function bagChipRect(k, ease) {
    var top = sheetTop(ease);
    var right = W - 16;
    return {
        x: right - (2 - k) * (BAG_CHIP_W + BAG_CHIP_GAP),
        y: top + BAG_HDR_Y + (BAG_HDR_H - BAG_CHIP_H) / 2,
        w: BAG_CHIP_W,
        h: BAG_CHIP_H
    };
}

/* ---- 仓库页：底部详情卡 ---- */
function bagDetailRect(ease) {
    var top = sheetTop(ease);
    return { x: 16, y: top + BAG_DETAIL_Y, w: W - 32, h: BAG_DETAIL_H };
}

/* 详情卡底部按钮：0..count-1 平分 */
function bagDetailBtnRect(k, count, ease) {
    var c = bagDetailRect(ease);
    var n = Math.max(1, count || 1);
    var gap = 10;
    var bw = (c.w - 28 - gap * (n - 1)) / n;
    return {
        x: c.x + 14 + k * (bw + gap),
        y: c.y + c.h - BAG_DETAIL_BTN_H - 12,
        w: bw,
        h: BAG_DETAIL_BTN_H
    };
}

/* 详情卡左侧的大图标框 */
function bagDetailIconRect(ease) {
    var c = bagDetailRect(ease);
    return { x: c.x + 14, y: c.y + 14, w: 64, h: 64 };
}

/* ---- 系统弹层（清档 / 关于）----
 * 底栏的「系统」按钮打开它。尺寸跟离线弹窗保持同一套比例，
 * 两个按钮并排放在卡片底部，左边危险操作、右边关闭。
 * 中间夹一行「云存档」入口：存档相关的事都归这一层。 */
var SYS_CARD_W = Math.min(W - 56, 320);
var SYS_CARD_H = 400;

function sysCardRect() {
    return { x: (W - SYS_CARD_W) / 2, y: H * 0.24, w: SYS_CARD_W, h: SYS_CARD_H };
}

function sysBtnRect(k) {
    var c = sysCardRect();
    var gap = 10;
    var bw = (c.w - 44 - gap) / 2;
    return { x: c.x + 22 + k * (bw + gap), y: c.y + c.h - 62, w: bw, h: 44 };
}

/* 系统卡里的「云存档」整行入口（可选功能，排在本机存档信息下面） */
function sysCloudRect() {
    var c = sysCardRect();
    return { x: c.x + 22, y: c.y + 200, w: c.w - 44, h: 42 };
}

/* 系统卡里的「存档码」整行入口（导出 / 导入，换设备迁移本地存档） */
function sysCodeRect() {
    var c = sysCardRect();
    return { x: c.x + 22, y: c.y + 250, w: c.w - 44, h: 42 };
}

/* ---- 存档码浮层 ----
 * 从系统弹层进来，盖在所有界面之上：标题 → 存档码文本框 → 状态行
 * → 复制 / 粘贴导入 / 关闭。 */
var CODE_CARD_W = Math.min(W - 40, 340);
var CODE_CARD_H = Math.min(H * 0.86, 430);

function codeCardRect() {
    var h = CODE_CARD_H;
    return { x: (W - CODE_CARD_W) / 2, y: (H - h) / 2, w: CODE_CARD_W, h: h };
}

function codeBoxRect() {
    var c = codeCardRect();
    return { x: c.x + 20, y: c.y + 76, w: c.w - 40, h: 104 };
}

/* 0 = 复制存档码，1 = 粘贴存档码导入，2 = 关闭 */
function codeBtnRect(k) {
    var c = codeCardRect();
    var pad = 20;
    var w = c.w - pad * 2;
    if (k === 0) return { x: c.x + pad, y: c.y + 224, w: w, h: 48 };
    if (k === 1) return { x: c.x + pad, y: c.y + 280, w: w, h: 44 };
    return { x: c.x + pad, y: c.y + c.h - 56, w: w, h: 44 };
}

/* ---- 云存档浮层 ----
 * 从系统弹层进来，盖在所有界面之上。
 * 卡内：标题 → 账号/本地/云端三行 → 主按钮 → 次按钮 → 说明 → 关闭。 */
var CLOUD_CARD_W = Math.min(W - 40, 340);
var CLOUD_CARD_H = Math.min(H * 0.86, 420);

function cloudCardRect() {
    var h = CLOUD_CARD_H;
    return { x: (W - CLOUD_CARD_W) / 2, y: (H - h) / 2, w: CLOUD_CARD_W, h: h };
}

/* 0 = 主操作（登录 / 立即上传），1 = 从云端载入，2 = 关闭 */
function cloudBtnRect(k) {
    var c = cloudCardRect();
    var pad = 20;
    var w = c.w - pad * 2;
    if (k === 0) return { x: c.x + pad, y: c.y + 206, w: w, h: 50 };
    if (k === 1) return { x: c.x + pad, y: c.y + 264, w: w, h: 44 };
    return { x: c.x + pad, y: c.y + c.h - 60, w: w, h: 44 };
}

/* ---- 繁育浮层（0.25.0 简化）----
 * 不进页签（页签已经 5 个、宽度见底），做成盖在仓库页上的全屏卡片。
 * 入口是仓库页标题行右侧的「繁育」小按钮。
 *
 * 0.25.0 去掉鱼苗 / 孵化栏 / 培育缸：配种直接产鱼苗进鱼篓。
 * 卡内从上到下：
 *   亲本槽 ×2（已选雌 / 雄）→ 消耗预览 → 开始繁育 → 一行规则
 *   → 「可繁殖的鱼」直接列出的 2 列鱼卡（点鱼即可选为母/父）
 * 所有纵坐标都相对卡片顶部，卡片整体居中，小屏也不会顶到刘海。 */
var BREED_CARD_W = Math.min(W - 24, 366);

function breedCardRect() {
    var h = BREED_CARD_H;
    var y = (H - h) / 2;
    if (y < TOP + 6) y = TOP + 6;
    return { x: (W - BREED_CARD_W) / 2, y: y, w: BREED_CARD_W, h: h };
}

function breedCloseRect() {
    var c = breedCardRect();
    return { x: c.x + c.w - 40, y: c.y + 10, w: 30, h: 30 };
}

/* 卡内纵坐标（相对卡片顶部） */
var BR_PARENT_Y = 44;
var BR_PARENT_H = 88;
var BR_PREVIEW_Y = 140;
var BR_PREVIEW_H = 34;
var BR_GO_Y = 180;
var BR_GO_H = 44;
var BR_HINT_Y = 238;
var BR_LIST_LABEL_Y = 256;
var BR_LIST_Y = 270;
var BR_CELL_H = 46;
var BR_CELL_GAP = 6;
var BR_COLS = 2;
var BR_CELL_GAP_X = 8;

/* 列表能放几行：按卡高算，2 列，大屏 6 行 12 条、小屏 4 行 8 条 */
var BREED_CARD_H = Math.min(H * 0.9, 600);
var BR_ROWS = Math.max(2, Math.floor(
    (BREED_CARD_H - BR_LIST_Y - BR_CELL_GAP - 12) / (BR_CELL_H + BR_CELL_GAP)));

function breedListCap() {
    return BR_ROWS * BR_COLS;
}

function breedListCellRect(i) {
    var c = breedCardRect();
    var col = i % BR_COLS;
    var row = Math.floor(i / BR_COLS);
    var cw = (c.w - 24 - BR_CELL_GAP_X) / BR_COLS;
    return {
        x: c.x + 12 + col * (cw + BR_CELL_GAP_X),
        y: c.y + BR_LIST_Y + row * (BR_CELL_H + BR_CELL_GAP),
        w: cw,
        h: BR_CELL_H
    };
}

function breedParentRect(k) {
    var c = breedCardRect();
    var gap = 10;
    var cw = (c.w - 24 - gap) / 2;
    return { x: c.x + 12 + k * (cw + gap), y: c.y + BR_PARENT_Y, w: cw, h: BR_PARENT_H };
}

function breedPreviewRect() {
    var c = breedCardRect();
    return { x: c.x + 12, y: c.y + BR_PREVIEW_Y, w: c.w - 24, h: BR_PREVIEW_H };
}

function breedGoRect() {
    var c = breedCardRect();
    return { x: c.x + 12, y: c.y + BR_GO_Y, w: c.w - 24, h: BR_GO_H };
}

/* 仓库页：繁育入口固定在子页签行最右，两个子页都能点 */
function bagBreedRect(ease) {
    var top = sheetTop(ease);
    return {
        x: W - 18 - BAG_BREED_W,
        y: top + BAG_TOP,
        w: BAG_BREED_W,
        h: BAG_SUB_H
    };
}

function closeRect(ease) {
    var top = sheetTop(ease);
    return { x: W - 48, y: top + 16, w: 32, h: 32 };
}

/* 顶部资源条（调试手势要用到） */
function coinPillRect() {
    return COIN_PILL;
}

module.exports = {
    W: W,
    H: H,
    TOP: TOP,
    BTN_W: BTN_W,
    BTN_H: BTN_H,
    BTN_Y: BTN_Y,
    BTN_R: BTN_R,
    DOCK_PILL_W: DOCK_PILL_W,
    DOCK_PILL_H: DOCK_PILL_H,
    DOCK_RECTS: DOCK_RECTS,
    inDock: inDock,
    dockPillRect: dockPillRect,
    STORE_BTN: STORE_BTN,
    BAG_BTN: BAG_BTN,
    POND_BTN: POND_BTN,
    CODEX_BTN: CODEX_BTN,
    SYS_BTN: SYS_BTN,
    SYS_CARD_W: SYS_CARD_W,
    SYS_CARD_H: SYS_CARD_H,
    sysCardRect: sysCardRect,
    sysBtnRect: sysBtnRect,
    sysCloudRect: sysCloudRect,
    sysCodeRect: sysCodeRect,
    codeCardRect: codeCardRect,
    codeBoxRect: codeBoxRect,
    codeBtnRect: codeBtnRect,
    cloudCardRect: cloudCardRect,
    cloudBtnRect: cloudBtnRect,
    ZOOM_BADGE: ZOOM_BADGE,
    FISH_CARD_H: FISH_CARD_H,
    fishCardRect: fishCardRect,
    fishCardBtnRect: fishCardBtnRect,
    CARD: CARD,
    PILL_W: PILL_W,
    PILL_H: PILL_H,
    COIN_PILL: COIN_PILL,
    FISH_PILL: FISH_PILL,
    AVATAR: AVATAR,
    BAR: BAR,
    TANK_TAB_W: TANK_TAB_W,
    TANK_TAB_H: TANK_TAB_H,
    TANK_TAB_Y: TANK_TAB_Y,
    tankTabRect: tankTabRect,
    ITEM_H: ITEM_H,
    ITEM_GAP: ITEM_GAP,
    ITEM_TOP: ITEM_TOP,
    EGG_ROWS: EGG_ROWS,
    EGG_H: EGG_H,
    EGG_GAP: EGG_GAP,
    EGG_TOP: EGG_TOP,
    TAB_H: TAB_H,
    TAB_W: TAB_W,
    SHEET_H: SHEET_H,
    sheetTop: sheetTop,
    tabRect: tabRect,
    itemRect: itemRect,
    buyRect: buyRect,
    eggRect: eggRect,
    eggBuyRect: eggBuyRect,
    eggThumbRect: eggThumbRect,
    CODEX_COLS: CODEX_COLS,
    CODEX_ROWS: CODEX_ROWS,
    codexProgressRect: codexProgressRect,
    codexRect: codexRect,
    codexThumbRect: codexThumbRect,
    codexDetailRect: codexDetailRect,
    codexDetailThumb: codexDetailThumb,
    codexDetailClose: codexDetailClose,
    POND_TOP: POND_TOP,
    POND_SCENE_H: POND_SCENE_H,
    POND_CAST_Y: POND_CAST_Y,
    POND_CAST_H: POND_CAST_H,
    pondSceneRect: pondSceneRect,
    pondCastRect: pondCastRect,
    pondSportRect: pondSportRect,
    POND_SPORT_Y: POND_SPORT_Y,
    POND_SPORT_H: POND_SPORT_H,
    POND_WORD_Y: POND_WORD_Y,
    POND_WORD_H: POND_WORD_H,
    pondWordRect: pondWordRect,

    /* 0.30.0 小鱼运动会 */
    SP_TOP: SP_TOP,
    SP_BOTTOM: SP_BOTTOM,
    SP_EVENT_Y: SP_EVENT_Y,
    SP_PER_PAGE: SP_PER_PAGE,
    SP_GRID_ROWS: SP_GRID_ROWS,
    SP_COLS: SP_COLS,
    SP_CELL_W: SP_CELL_W,
    SP_CELL_H: SP_CELL_H,
    sportsCloseRect: sportsCloseRect,
    sportsEventCardRect: sportsEventCardRect,
    sportsPickCellRect: sportsPickCellRect,
    sportsPickerPrevRect: sportsPickerPrevRect,
    sportsPickerNextRect: sportsPickerNextRect,
    sportsHintRect: sportsHintRect,
    sportsAutoBtnRect: sportsAutoBtnRect,
    sportsStartBtnRect: sportsStartBtnRect,
    sportsRacePoolRect: sportsRacePoolRect,
    sportsPadRect: sportsPadRect,
    sportsJumpArenaRect: sportsJumpArenaRect,
    sportsJumpBoardRect: sportsJumpBoardRect,
    sportsJumpPadRect: sportsJumpPadRect,
    sportsGrappleBracketRect: sportsGrappleBracketRect,
    sportsGrappleArenaRect: sportsGrappleArenaRect,
    sportsGrapplePadRect: sportsGrapplePadRect,
    sportsEventEndCardRect: sportsEventEndCardRect,
    sportsEventEndBtnRect: sportsEventEndBtnRect,
    sportsMeetEndCardRect: sportsMeetEndCardRect,
    sportsMeetEndBtnRect: sportsMeetEndBtnRect,

    /* 0.32.0 抛竿钓鱼 */
    FG_TOP: FG_TOP,
    FG_BOTTOM: FG_BOTTOM,
    FG_POND_Y: FG_POND_Y,
    FG_POND_H: FG_POND_H,
    FG_INFO_H: FG_INFO_H,
    pondGameCloseRect: pondGameCloseRect,
    pondGamePondRect: pondGamePondRect,
    pondGameInfoRect: pondGameInfoRect,
    pondGameEndCardRect: pondGameEndCardRect,
    pondGameEndBtnRect: pondGameEndBtnRect,

    /* 1.2.0 词牌阵 · 词条对战 */
    WD_TOP: WD_TOP,
    WD_BOTTOM: WD_BOTTOM,
    WD_SCORE_Y: WD_SCORE_Y,
    WD_SCORE_H: WD_SCORE_H,
    WD_NPC_LABEL_Y: WD_NPC_LABEL_Y,
    WD_NPC_Y: WD_NPC_Y,
    WD_NPC_CARD_W: WD_NPC_CARD_W,
    WD_NPC_CARD_H: WD_NPC_CARD_H,
    WD_SLOT_Y: WD_SLOT_Y,
    WD_COMBO_Y: WD_COMBO_Y,
    WD_COMBO_H: WD_COMBO_H,
    WD_CARD_Y: WD_CARD_Y,
    WD_CARD_W: WD_CARD_W,
    WD_CARD_H: WD_CARD_H,
    WD_FOOT_Y: WD_FOOT_Y,
    WD_FOOT_H: WD_FOOT_H,
    wordCloseRect: wordCloseRect,
    wordScoreRect: wordScoreRect,
    wordNpcCardRect: wordNpcCardRect,
    wordSlotRect: wordSlotRect,
    wordComboRect: wordComboRect,
    wordOfferRect: wordOfferRect,
    wordFootTipRect: wordFootTipRect,
    wordStealCardBoxRect: wordStealCardBoxRect,
    wordStealCardRect: wordStealCardRect,
    wordStealSkipRect: wordStealSkipRect,
    wordResultCardRect: wordResultCardRect,
    wordResultBtnRect: wordResultBtnRect,
    BAG_TOP: BAG_TOP,
    BAG_SUB_H: BAG_SUB_H,
    BAG_SUB_W: BAG_SUB_W,
    BAG_CONTENT_TOP: BAG_CONTENT_TOP,
    BAG_HDR_Y: BAG_HDR_Y,
    BAG_HDR_H: BAG_HDR_H,
    BAG_COLS: BAG_COLS,
    BAG_ROWS: BAG_ROWS,
    BAG_CELL_W: BAG_CELL_W,
    BAG_CELL_H: BAG_CELL_H,
    BAG_GAP: BAG_GAP,
    BAG_GRID_Y: BAG_GRID_Y,
    BAG_GRID_CAP: BAG_GRID_CAP,
    BAG_DETAIL_Y: BAG_DETAIL_Y,
    BAG_DETAIL_H: BAG_DETAIL_H,
    BAG_DETAIL_BTN_H: BAG_DETAIL_BTN_H,
    bagTabRect: bagTabRect,
    bagCellRect: bagCellRect,
    bagChipRect: bagChipRect,
    BAG_CHIP_W: BAG_CHIP_W,
    BAG_CHIP_H: BAG_CHIP_H,
    bagDetailRect: bagDetailRect,
    bagDetailBtnRect: bagDetailBtnRect,
    bagDetailIconRect: bagDetailIconRect,
    closeRect: closeRect,
    coinPillRect: coinPillRect,

    /* 繁育（0.25.0 简化：直接列出可繁殖的鱼） */
    BREED_CARD_W: BREED_CARD_W,
    BREED_CARD_H: BREED_CARD_H,
    BR_HINT_Y: BR_HINT_Y,
    BR_LIST_LABEL_Y: BR_LIST_LABEL_Y,
    BR_LIST_Y: BR_LIST_Y,
    BR_CELL_H: BR_CELL_H,
    breedCardRect: breedCardRect,
    breedCloseRect: breedCloseRect,
    breedParentRect: breedParentRect,
    breedPreviewRect: breedPreviewRect,
    breedGoRect: breedGoRect,
    breedListCap: breedListCap,
    breedListCellRect: breedListCellRect,
    bagBreedRect: bagBreedRect,
    BAG_BREED_W: BAG_BREED_W,

    /* M17 鱼缸内悬浮动作按钮 */
    ACT_BTN_H: ACT_BTN_H,
    ACT_BTN_Y: ACT_BTN_Y,
    ACT_BTN_W0: ACT_BTN_W0,
    ACT_BTN_W1: ACT_BTN_W1,
    actBtnRect: actBtnRect
};
