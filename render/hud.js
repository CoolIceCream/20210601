/* ============================================================
 * render/hud.js · 常驻界面（顶部信息、按钮、飘字、提示）
 *
 * M6 换风格：参考的是那种明亮的手游界面 ——
 *   · 顶部左边一张「玩家卡」（头像 + 缸名 + 鱼位进度条），
 *     右边上下两条白色资源胶囊（鱼币 / 鱼数）
 *   · 底部三个方形按钮，卡面浅米色，靠上面那枚彩色圆形
 *     徽章里的图标区分功能，文字在徽章下面
 * 形状与配色全部走 render/theme.js，这里只管布局。
 * ============================================================ */

var C = require('./canvas.js');
var U = require('./util.js');
var L = require('../ui/layout.js');
var wallet = require('../core/wallet.js');
var storage = require('../core/storage.js');
var pondCore = require('../core/pond.js');
var Th = require('./theme.js');
var itemArt = require('./itemart.js');
var fishArt = require('./fishart.js');
var view = require('../ui/view.js');

var W = C.W;
var H = C.H;
var roundRect = U.roundRect;
var TT = Th.T;

/* ---------------- 小图标 ---------------- */

/* 币：金色圆片，带一圈深棕描边 */
function drawCoin(ctx, cx, cy, r) {
    var g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, 1, cx, cy, r);
    U.stop(g, 0, '#fff3a8');
    U.stop(g, 0.55, '#f7c22c');
    U.stop(g, 1, '#d18f0c');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 6.2832);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#a9740a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(cx - 1.1, cy - r * 0.45, 2.2, r * 0.9);
    ctx.fillRect(cx - r * 0.45, cy - 1.1, r * 0.9, 2.2);
}

function drawCoinBlue(ctx, cx, cy, r) {
    var g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, 1, cx, cy, r);
    U.stop(g, 0, '#cfe4f2');
    U.stop(g, 0.55, '#6f9fc4');
    U.stop(g, 1, '#2c5677');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 6.2832);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#24486a';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = '#e8f2fa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 9px ' + TT.font;
    ctx.fillText('S', cx, cy + 0.5);
}

/* 小鱼图标：鱼数用它当标签。
 * 只有 8px 高的时候会糊成一个点，所以尾巴做缺口、眼睛留白点。 */
function drawFishIcon(ctx, cx, cy, s, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = color;

    ctx.beginPath();
    ctx.moveTo(-s * 0.7, 0);
    ctx.lineTo(-s * 2.0, -s * 0.85);
    ctx.lineTo(-s * 1.55, 0);
    ctx.lineTo(-s * 2.0, s * 0.85);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    U.ellipse(ctx, 0, 0, s, s * 0.74, 0);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(s * 0.42, -s * 0.16, s * 0.26, 0, 6.2832);
    ctx.fill();
    ctx.restore();
}

/* ---------------- 顶部：玩家卡 ---------------- */

function drawPlayerCard(ctx, state) {
    var c = L.CARD;

    Th.jelly(ctx, c.x, c.y, c.w, c.h, {
        top: TT.cardTop,
        bottom: TT.cardBottom,
        deep: TT.cardDeep,
        r: 18,
        depth: 3,
        ink: TT.ink,
        lw: 2.2,
        gloss: false
    });

    /* 头像：奶油底 + 一条 Q 版小鱼，用圆形裁掉多余的部分 */
    var a = L.AVATAR;
    ctx.beginPath();
    ctx.arc(a.cx, a.cy, a.r + 3, 0, 6.2832);
    ctx.fillStyle = TT.bubble;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(a.cx, a.cy, a.r, 0, 6.2832);
    ctx.clip();
    /* 鱼尾巴比身体长，缩略图那个居中偏移在圆里会显得贴左边，
     * 这里自己再往右挪 2px 补回来 */
    var fs = a.r * 1.46;
    fishArt.drawThumb(ctx, 'gold_fish', a.cx - fs / 2 + 2, a.cy - fs / 2, fs, fs);
    ctx.restore();

    /* 缸号徽章：挂在头像右下角，形状照手游里那颗等级章 */
    var tk = storage.activeTankOf(state) + 1;
    ctx.beginPath();
    ctx.arc(a.cx + a.r - 3, a.cy + a.r - 3, 9, 0, 6.2832);
    ctx.fillStyle = TT.vermilion;
    ctx.fill();
    ctx.strokeStyle = TT.goldLight;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 11px ' + TT.font;
    ctx.fillStyle = '#fff3d2';
    ctx.fillText(String(tk), a.cx + a.r - 3, a.cy + a.r - 2.5);

    /* 名字 + 鱼位数字 */
    var act = storage.activeTankOf(state);
    var here = storage.fishCountInTank(state, act);
    var perTank = storage.slotsPerTank(state);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 12.5px ' + TT.font;
    ctx.fillStyle = TT.text;
    ctx.fillText('水族箱', c.x + 66, c.y + 18);

    ctx.textAlign = 'right';
    ctx.font = '800 10.5px ' + TT.font;
    ctx.fillStyle = perTank > 0 && here >= perTank ? '#e06a55' : TT.textSoft;
    ctx.fillText(perTank > 0 ? here + '/' + perTank : String(here), c.x + c.w - 10, c.y + 18);

    /* 鱼位进度：槽 + 填充 */
    var b = L.BAR;
    var p = perTank > 0 ? Math.min(1, here / perTank) : 0;

    roundRect(ctx, b.x, b.y, b.w, b.h, b.h / 2);
    ctx.fillStyle = '#f3e4d2';
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (p > 0) {
        var fw = Math.max(b.h, b.w * p);
        var g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
        U.stop(g, 0, p >= 1 ? TT.coral : TT.gold);
        U.stop(g, 1, p >= 1 ? '#f0606f' : '#ffa43c');
        roundRect(ctx, b.x, b.y, fw, b.h, b.h / 2);
        ctx.fillStyle = g;
        ctx.fill();

        /* 上沿一条白色高光，果冻质感 */
        roundRect(ctx, b.x + 3, b.y + 2, Math.max(0, fw - 6), b.h * 0.32, b.h * 0.16);
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.fill();
    }
}

/* ---------------- 顶部：资源胶囊 ---------------- */

function pillBase(ctx, r) {
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: TT.cardTop,
        bottom: TT.cardBottom,
        deep: TT.cardDeep,
        r: r.h / 2,
        depth: 2.5,
        ink: TT.ink,
        lw: 2.1,
        gloss: true
    });
}

/* 胶囊的左右内边距：图标贴左、数值贴右，两端各留 10px，
 * 不靠「左对齐 + 目测留白」—— 数值位数一变就会歪。 */
var PILL_PAD = 10;

function drawCoinPill(ctx, state) {
    var r = L.COIN_PILL;
    var cy = r.y + r.h / 2;
    pillBase(ctx, r);

    /* 金币半径 8，圆心离左内边距 8 → 左边缘正好落在 pad 上，
     * 27 高的胶囊里上下也各有 5.5 的空间，不会顶到描边。 */
    drawCoin(ctx, r.x + PILL_PAD + 8, cy, 8);

    var val = wallet.display(state, 'fish');
    var s = wallet.display(state, 's');

    ctx.textBaseline = 'middle';
    var right = r.x + r.w - PILL_PAD;

    /* S 币极少出现，有余额时才在最右端占一小块，主数值往左让位 */
    if (s > 0) {
        var st = wallet.format(s);
        ctx.textAlign = 'right';
        ctx.font = '800 11px ' + TT.font;
        ctx.fillStyle = TT.sky;
        ctx.fillText(st, right, cy + 0.5);
        var sw = ctx.measureText(st).width;
        drawCoinBlue(ctx, right - sw - 7, cy, 6.5);
        right = right - sw - 16;
    }

    ctx.textAlign = 'right';
    ctx.font = '800 15px ' + TT.font;
    ctx.fillStyle = TT.text;
    ctx.fillText(wallet.format(val), right, cy + 0.5);
}

function drawFishPill(ctx, state) {
    var r = L.FISH_PILL;
    var cy = r.y + r.h / 2;
    pillBase(ctx, r);

    /* 当前缸的鱼位进度已经在左边的玩家卡里了，
     * 这条胶囊读的是「所有缸加起来一共有几条鱼」。 */
    var total = (state.fish && state.fish.length) || 0;

    /* 鱼形尾巴向左伸到 -2.0s，所以 s 必须收小、圆心必须右移：
     * s=6.5 / 圆心在 pad+9 时，左边缘 = pad + 9 - 13 = pad - 4，
     * 仍可能碰到圆角描边，于是再往里推 4px。 */
    drawFishIcon(ctx, r.x + PILL_PAD + 13, cy, 6.5, '#6fbf9e');

    var right = r.x + r.w - PILL_PAD;

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.font = '700 11px ' + TT.font;
    ctx.fillStyle = TT.textSoft;
    ctx.fillText('条', right, cy + 1);
    var uw = ctx.measureText('条').width;

    ctx.font = '800 15px ' + TT.font;
    ctx.fillStyle = TT.text;
    ctx.fillText(String(total), right - uw - 2, cy + 0.5);
}

function drawTopBar(ctx, state) {
    drawPlayerCard(ctx, state);
    drawCoinPill(ctx, state);
    drawFishPill(ctx, state);
}

/* ---------------- 鱼缸切换（圆点） ---------------- */

function drawTankTabs(ctx, state) {
    /* 只有一个缸时不显示：新手期少一个视觉噪点 */
    var n = storage.tankCountOf(state);
    if (n <= 1) return;
    var total = storage.maxTanks();
    var act = storage.activeTankOf(state);

    ctx.save();
    for (var i = 0; i < total; i++) {
        var r = L.tankTabRect(i, total);
        var cx = r.x + r.w / 2;
        var cy = r.y + r.h / 2;
        var owned = i < n;
        var on = i === act;

        Th.badge(ctx, cx, cy, 9.5, {
            top: on ? '#ffd36b' : (owned ? TT.cardTop : '#dbe6ee'),
            bottom: on ? '#ff9d3d' : (owned ? TT.cardBottom : '#c9d6e0'),
            ink: owned ? TT.ink : 'rgba(90,59,49,0.35)',
            lw: 2,
            gloss: on
        });

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 10px ' + TT.font;
        ctx.fillStyle = on ? '#fffdf6' : (owned ? TT.text : 'rgba(90,59,49,0.45)');
        ctx.fillText(String(i + 1), cx, cy + 0.5);
    }
    ctx.restore();
}

/* ---------------- 底部悬浮按钮 ----------------
 * M13 换了一版造型（照玩家给的参考图）：
 *   上面一枚厚木圈的圆形徽章，奶油底 + 手画图标；
 *   下面压一张胶囊标签，木棕色底 + 浅木色描边 + 奶油字。
 * 原来那条底栏木板删掉了，五枚按钮直接浮在水底，
 * 鱼缸一路延伸到底部，按钮像「站在沙地上」的路牌。
 */

var DOCK_DEFS = [
    { key: 'STORE_BTN', icon: 'shop', label: '商店' },
    { key: 'BAG_BTN', icon: 'warehouse', label: '仓库' },
    { key: 'POND_BTN', icon: 'tank', label: '鱼塘' },
    { key: 'CODEX_BTN', icon: 'book', label: '图鉴' },
    { key: 'SYS_BTN', icon: 'menu', label: '系统' }
];

/* 五枚按钮各配一颗糖果色，但造型语言完全一致：
 * 奶白圆脸 + 可可棕描边 + 同色胶囊标签，和面板里的果冻按钮同族。
 * 告别原来那套木棕圆环，免得和奶油卡片打架。 */
var DOCK_COLORS = [
    { top: '#ffbe6b', bottom: '#ff9343', deep: '#c2611a' },  /* 商店 · 蜜橘 */
    { top: '#86e6bd', bottom: '#45c497', deep: '#1e8a66' },  /* 仓库 · 薄荷 */
    { top: '#8bd9ff', bottom: '#4bbdf0', deep: '#2079a8' },  /* 鱼塘 · 天蓝 */
    { top: '#cbb6ff', bottom: '#9b7ef0', deep: '#5c45a8' },  /* 图鉴 · 葡萄 */
    { top: '#ffb3c4', bottom: '#ff819b', deep: '#b5466a' }   /* 系统 · 草莓 */
];

var DOCK_RING_TOP = '#fffdf6';
var DOCK_RING_BOT = '#ffeacb';
var DOCK_FACE_TOP = '#fffdf7';
var DOCK_FACE_BOT = '#fff0d8';

function drawDockButton(ctx, i, r, o) {
    var rad = L.BTN_R;
    var cx = r.x + r.w / 2;
    var cy = r.y + rad + 1;
    var col = DOCK_COLORS[i % DOCK_COLORS.length];

    /* 投影：按钮浮在水上，底下压一团软阴影 */
    ctx.beginPath();
    ctx.arc(cx, cy + 4, rad + 3, 0, 6.2832);
    ctx.fillStyle = 'rgba(60,40,30,0.28)';
    ctx.fill();

    /* 外圈：奶白厚边 + 可可棕描边 */
    var rg = ctx.createLinearGradient(cx, cy - rad, cx, cy + rad);
    U.stop(rg, 0, DOCK_RING_TOP);
    U.stop(rg, 1, DOCK_RING_BOT);
    ctx.beginPath();
    ctx.arc(cx, cy, rad + 2.5, 0, 6.2832);
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    /* 里圈：糖果色圆脸，图标画在上面，一眼分功能 */
    var fg = ctx.createLinearGradient(cx, cy - rad, cx, cy + rad);
    U.stop(fg, 0, col.top);
    U.stop(fg, 1, col.bottom);
    ctx.beginPath();
    ctx.arc(cx, cy, rad - 3.4, 0, 6.2832);
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    /* 图标：白色，糖果色底上才干净；略微抬高给胶囊让位 */
    itemArt.draw(ctx, o.icon, cx, cy - 3, rad * 1.12, null, '#fffdf6');

    /* 胶囊标签：同色系深一档，白字 + 棕描边 */
    var p = L.dockPillRect(i);

    U.roundRect(ctx, p.x, p.y + 2.5, p.w, p.h, p.h / 2);
    ctx.fillStyle = 'rgba(60,40,30,0.30)';
    ctx.fill();

    var pg = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
    U.stop(pg, 0, col.bottom);
    U.stop(pg, 1, col.deep);
    U.roundRect(ctx, p.x, p.y, p.w, p.h, p.h / 2);
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2;
    ctx.stroke();

    /* 牌子上沿一点高光 */
    U.roundRect(ctx, p.x + 5, p.y + 2.5, p.w - 10, p.h * 0.30, p.h * 0.15);
    ctx.fillStyle = 'rgba(255,255,255,0.26)';
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '800 ' + (p.w < 50 ? 11 : 12) + 'px ' + TT.font;
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(60,36,26,0.75)';
    ctx.strokeText(o.label, p.x + p.w / 2, p.y + p.h / 2 + 0.5);
    ctx.fillStyle = TT.textOnDark;
    ctx.fillText(o.label, p.x + p.w / 2, p.y + p.h / 2 + 0.5);
}

function drawButtons(ctx) {
    for (var i = 0; i < DOCK_DEFS.length; i++) {
        var d = DOCK_DEFS[i];
        drawDockButton(ctx, i, L[d.key], d);
    }
}

/* ---------------- 鱼缸内悬浮动作按钮（M17） ----------------
 * 右上角并排两枚糖果胶囊：一键捕捞 / 繁育。
 * 和底部五枚徽章同一套语言：奶白描边 + 糖果色渐变 + 白字棕描边。 */

var ACT_STYLES = [
    /* 一键捕捞 · 蜜橘黄 */
    { top: '#ffd36b', bottom: '#ff9838', deep: '#c2611a' },
    /* 繁育 · 珊瑚粉 */
    { top: '#ffb3c4', bottom: '#ff7b96', deep: '#b5466a' }
];

function drawHeartIcon(ctx, cx, cy, s, color) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + s * 0.72);
    ctx.bezierCurveTo(cx - s * 1.25, cy - s * 0.05, cx - s * 0.70, cy - s * 1.05, cx, cy - s * 0.36);
    ctx.bezierCurveTo(cx + s * 0.70, cy - s * 1.05, cx + s * 1.25, cy - s * 0.05, cx, cy + s * 0.72);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    /* 左上一点奶油高光，心形才不扁 */
    ctx.beginPath();
    U.ellipse(ctx, cx - s * 0.38, cy - s * 0.34, s * 0.22, s * 0.13, -0.6);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
}

function drawActionButton(ctx, k, r, o, badge, t) {
    var col = ACT_STYLES[k];
    var cy = r.y + r.h / 2 - 1;
    var on = o.on;

    ctx.save();
    if (!on) ctx.globalAlpha = 0.82;

    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: on ? col.top : TT.greyTop,
        bottom: on ? col.bottom : TT.greyBottom,
        deep: on ? col.deep : TT.greyDeep,
        r: r.h / 2,
        depth: 3,
        ink: on ? TT.ink : 'rgba(90,59,49,0.34)',
        lw: 2.2,
        gloss: on
    });

    /* 图标：白色，和底部五枚按钮的白色图标同族 */
    var iconCol = on ? '#fffdf6' : 'rgba(120,100,88,0.62)';
    if (k === 0) {
        /* 小鱼尾巴向左伸到 -2.0s，圆心往右挪一点才居中 */
        drawFishIcon(ctx, r.x + 22, cy, 5.2, iconCol);
    } else {
        drawHeartIcon(ctx, r.x + 19, cy, 7.4, iconCol);
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 12px ' + TT.font;
    ctx.lineJoin = 'round';
    var tx = r.x + (k === 0 ? 34 : 30);
    var ty = r.y + r.h / 2 + 0.5;
    if (on) {
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = 'rgba(60,36,26,0.72)';
        ctx.strokeText(o.label, tx, ty);
        ctx.fillStyle = TT.textOnDark;
    } else {
        ctx.fillStyle = TT.textSoft;
    }
    ctx.fillText(o.label, tx, ty);

    /* 成鱼数量角标：只在有货时出现，轻轻呼吸 */
    if (badge > 0) {
        var bx = r.x + r.w - 4;
        var by = r.y + 3;
        var br = 9 + Math.sin(t * 4) * 0.6;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, 6.2832);
        ctx.fillStyle = TT.vermilion;
        ctx.fill();
        ctx.strokeStyle = '#fffdf6';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.font = '800 10px ' + TT.font;
        ctx.fillStyle = '#fffdf6';
        ctx.fillText(badge > 99 ? '99+' : String(badge), bx, by + 0.5);
    }
    ctx.restore();
}

function drawActionButtons(ctx, state) {
    var n = pondCore.adultCountOf(state);
    var t = state.t || 0;
    drawActionButton(ctx, 0, L.actBtnRect(0), { label: '一键捕捞', on: n > 0 }, n, t);
    drawActionButton(ctx, 1, L.actBtnRect(1), { label: '繁育', on: true }, 0, t);
}

/* ---------------- 其它 ---------------- */

function drawFloaters(ctx, state) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 16px ' + TT.font;
    ctx.lineJoin = 'round';
    var list = state.view.floaters;
    for (var i = 0; i < list.length; i++) {
        var fl = list[i];
        var p = fl.t / fl.life;
        var y = fl.y - 42 * p;
        ctx.globalAlpha = Math.max(0, 1 - p * p);
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(60,40,30,0.8)';
        ctx.strokeText(fl.text, fl.x, y);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, fl.x, y);
    }
    ctx.restore();
}

function drawHint(ctx, state) {
    if (state.hint <= 0) return;

    var txt = '左右滑动看鱼缸 · 点鱼查看';
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.hint);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 13px ' + TT.font;

    /* 直接压白字在水里，鱼游过来就糊成一团；
     * 做成一张浮在水里的半透明小卡片，和底部按钮是同一套语言 */
    var tw = ctx.measureText(txt).width;
    var bw = tw + 34;
    /* M17 起水面右上角放了悬浮动作按钮，提示条往下让一行 */
    var by = C.TANK_TOP + 62;

    Th.jelly(ctx, (W - bw) / 2, by, bw, 34, {
        top: 'rgba(255,250,240,0.94)',
        bottom: 'rgba(255,233,200,0.94)',
        deep: 'rgba(70,48,20,0.28)',
        r: 17,
        depth: 2.5,
        ink: TT.ink,
        lw: 1.8,
        gloss: false
    });

    ctx.fillStyle = TT.text;
    ctx.fillText(txt, W / 2, by + 17.5);
    ctx.restore();
}

/* Q 版不要暗角，保留函数让调用方不用改 */
function drawVignette() {
    /* 有意留空：卡通风格压暗会显脏 */
}

function drawToast(ctx, session) {
    if (!session.toast) return;
    ctx.save();
    var a = Math.min(1, session.toast.t * 3);
    ctx.globalAlpha = a;
    ctx.font = '700 14px ' + TT.font;
    var tw = ctx.measureText(session.toast.text).width + 36;

    Th.jelly(ctx, (W - tw) / 2, H * 0.36, tw, 42, {
        top: TT.cardTop,
        bottom: TT.cardBottom,
        deep: TT.cardDeep,
        r: 21,
        depth: 3,
        ink: TT.ink,
        lw: 2.4
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = TT.text;
    ctx.font = '700 14px ' + TT.font;
    ctx.fillText(session.toast.text, W / 2, H * 0.36 + 21.5);
    ctx.restore();
}

/* ---------------- 鱼缸缩放（M10：只留倍率角标） ----------------
 * +/− 按钮已删除，玻璃整块还给鱼。放大后只在右上角留一个
 * 小角标显示当前倍率，顺便提醒「双击还原」，不拦截任何点击。 */
function drawZoom(ctx) {
    var z = view.state.zoom;
    if (!(z > 1.001)) return;

    var r = L.ZOOM_BADGE;
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: TT.cardTop,
        bottom: TT.cardBottom,
        deep: TT.cardDeep,
        r: 10,
        depth: 2,
        ink: TT.ink,
        lw: 1.8,
        gloss: false
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 11px ' + TT.font;
    ctx.fillStyle = TT.text;
    ctx.fillText(view.label(), r.x + r.w / 2, r.y + r.h / 2 + 0.5);
}

/* ---------------- 宽鱼缸位置指示（0.24.0） ----------------
 * 鱼缸向屏幕外左右各延伸一屏（共 3 屏）。左上角放一张小胶囊：
 * 「左右滑动」+ 一条迷你轨道，滑块位置跟着相机走。
 * 放在悬浮动作按钮左边（宽 118，x 到 132 为止），不挡按钮。 */
function drawScrollCue(ctx) {
    if (!view.pannable()) return;
    var x = 14;
    var y = C.TANK_TOP + 18;
    var w = 118;
    var h = 24;

    Th.jelly(ctx, x, y, w, h, {
        top: 'rgba(255,253,246,0.90)',
        bottom: 'rgba(255,239,216,0.90)',
        deep: 'rgba(70,48,20,0.20)',
        r: 12,
        depth: 2,
        ink: 'rgba(90,59,49,0.55)',
        lw: 1.6,
        gloss: false
    });

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 10px ' + TT.font;
    ctx.fillStyle = TT.textSoft;
    ctx.fillText('左右滑动', x + 10, y + h / 2 + 0.5);

    /* 迷你轨道：整条鱼缸，滑块 = 当前视窗 */
    var tx = x + 60;
    var tw = 46;
    var th = 5;
    var ty = y + h / 2 - th / 2;
    U.roundRect(ctx, tx, ty, tw, th, th / 2);
    ctx.fillStyle = 'rgba(90,59,49,0.16)';
    ctx.fill();

    var screens = Math.max(1, view.world.screens || 3);
    var thumbW = Math.max(12, tw / screens);
    var p = view.progress();
    var bx = tx + (tw - thumbW) * p;
    U.roundRect(ctx, bx, ty, thumbW, th, th / 2);
    var g = ctx.createLinearGradient(tx, 0, tx + tw, 0);
    U.stop(g, 0, '#ffc55c');
    U.stop(g, 1, '#ff9440');
    ctx.fillStyle = g;
    ctx.fill();
}

module.exports = {
    drawTopBar: drawTopBar,
    drawTankTabs: drawTankTabs,
    drawButtons: drawButtons,
    drawActionButtons: drawActionButtons,
    drawZoom: drawZoom,
    drawScrollCue: drawScrollCue,
    drawFloaters: drawFloaters,
    drawHint: drawHint,
    drawVignette: drawVignette,
    drawToast: drawToast
};
