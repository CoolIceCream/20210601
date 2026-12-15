/* ============================================================
 * render/theme.js · 糖果奶油卡通视觉规范
 *
 * 统一画风：奶油白底 + 可可棕描边 + 糖果色按钮 + 大圆角。
 * 所有界面（顶栏 / 面板 / 图鉴 / 弹窗 / 按钮）都从这里取色，
 * 不再出现深蓝墨底、旧木棕、宣纸金边混搭的情况。
 *
 * 圆角、渐变、圆形徽章都是老接口，这里保持向后兼容，
 * hud/sheet/codex/sell/modal 不用改结构就能整体换肤。
 * ============================================================ */

var platform = require('../platform.js');
var U = require('./util.js');

var T = {
    pixel: false,

    /* 线条与文字：可可棕，比纯黑柔和，和卡通贴图描边同族 */
    ink: '#5a3b31',
    inkLight: '#a98a7a',
    inkSoft: 'rgba(90,59,49,0.32)',   /* 禁用 / 次要描边，统一半透明可可棕 */
    line: 'rgba(90,59,49,0.50)',
    text: '#4e382f',
    textSoft: '#a08476',
    textOnDark: '#fffdf6',

    /* 统一按钮 / 边框规格：全站同一套描边粗细，按钮 2.6、禁用 2.0 */
    btnLw: 2.6,
    lineLw: 2.6,

    /* 卡片：暖奶油面板（0.31.0 手绘暖阳风：偏奶油/原木色） */
    cardTop: '#fffbf0',
    cardBottom: '#f9e8cd',
    cardDeep: 'rgba(120,70,40,0.20)',

    /* 主按钮：蜂蜜黄 */
    yellowTop: '#f7c56c',
    yellowBottom: '#e59a46',
    yellowDeep: 'rgba(160,88,24,0.30)',

    /* 次按钮：嫩草绿 */
    greenTop: '#a9d98b',
    greenBottom: '#6ea95c',
    greenDeep: 'rgba(54,96,42,0.26)',

    /* 禁用 / 未解锁：暖灰米色（不要深蓝） */
    greyTop: '#f7f1ea',
    greyBottom: '#e9dfd5',
    greyDeep: 'rgba(120,92,74,0.15)',

    /* 强调色 */
    mint: '#7fbf6a',
    coral: '#e98d7f',
    sky: '#74b9cf',

    /* 糖果色系 */
    gold: '#ffc94b',
    goldLight: '#ffe7a6',
    goldDeep: '#c07f2a',
    vermilion: '#ff6a5b',
    sakura: '#ffc9d6',
    night: '#4e3a32',
    nightDeep: '#3d2b25',

    /* 面板底色（暖奶油草地） */
    skyTop: '#f3efd9',
    skyBottom: '#d3e6c4',
    /* 鱼图圆框底色：淡奶油绿 */
    bubble: '#eaf4e2',
    badgeInk: '#5a3b31',

    /* 免费圆体：Resource Han Rounded（OFL），系统字体兜底 */
    font: platform.fontFamily(),
    fontSerif: platform.fontFamily()
};

function rr(ctx, x, y, w, h, r) {
    var rad = Math.min(r == null ? 16 : r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

/**
 * 厚块面板（果冻按钮）。opt:
 *   top/bottom  渐变色
 *   deep        底部厚度色
 *   r           圆角
 *   depth       底部厚度（0 表示不要）
 *   ink         描边色（传 null 不描边）
 *   lw          描边宽度
 *   gloss       false 关掉顶部高光
 */
function jelly(ctx, x, y, w, h, opt) {
    opt = opt || {};
    var r = opt.r == null ? Math.min(h * 0.44, 18) : opt.r;
    var depth = opt.depth == null ? Math.max(3, Math.round(h * 0.1)) : opt.depth;

    if (depth > 0) {
        rr(ctx, x, y + depth, w, h, r);
        ctx.fillStyle = opt.deep || T.cardDeep;
        ctx.fill();
    }

    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, opt.top || T.cardTop);
    g.addColorStop(1, opt.bottom || T.cardBottom);
    rr(ctx, x, y, w, h, r);
    ctx.fillStyle = g;
    ctx.fill();

    if (opt.ink !== null) {
        ctx.strokeStyle = opt.ink || T.ink;
        ctx.lineWidth = opt.lw || T.lineLw;
        ctx.lineJoin = 'round';
        ctx.stroke();
    }

    if (opt.gloss !== false && h >= 26) {
        /* 高光只有细细一条：按比例算会在高按钮上盖住居中的文字
         * （抛竿/孵化/开始繁育都踩过），所以上限 8px。 */
        ctx.save();
        var gh = Math.min(8, Math.max(5, h * 0.16));
        rr(ctx, x + w * 0.09, y + Math.max(3, h * 0.1), w * 0.82, gh, Math.min(gh * 0.5, 6));
        ctx.fillStyle = 'rgba(255,255,255,0.30)';
        ctx.fill();
        ctx.restore();
    }
}

/* 卡片：比按钮薄一点的立体感，不带高光 */
function card(ctx, x, y, w, h, opt) {
    opt = opt || {};
    jelly(ctx, x, y, w, h, {
        r: opt.r == null ? 16 : opt.r,
        depth: opt.depth == null ? 3 : opt.depth,
        top: opt.top || T.cardTop,
        bottom: opt.bottom || T.cardBottom,
        deep: opt.deep || T.cardDeep,
        ink: opt.ink === undefined ? T.ink : opt.ink,
        lw: opt.lw || T.lineLw,
        gloss: false
    });
}

/* 圆形徽章：底部按钮和顶部头像都用它 */
function badge(ctx, cx, cy, r, opt) {
    opt = opt || {};

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 6.2832);
    var g = ctx.createLinearGradient(0, cy - r, 0, cy + r);
    g.addColorStop(0, opt.top || T.cardTop);
    g.addColorStop(1, opt.bottom || T.cardBottom);
    ctx.fillStyle = g;
    ctx.fill();

    if (opt.ink !== null) {
        ctx.strokeStyle = opt.ink || T.ink;
        ctx.lineWidth = opt.lw || 2.6;
        ctx.stroke();
    }

    if (opt.gloss !== false) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.2, r * 0.7, Math.PI * 1.15, Math.PI * 1.85);
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = Math.max(2, r * 0.2);
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
    }
}

/* 描边字：水上用奶油字 + 深棕描边 */
function textOutlined(ctx, txt, x, y, size, fill, ink, lw) {
    ctx.font = '800 ' + size + 'px ' + T.font;
    if (ink !== null) {
        ctx.lineWidth = lw || Math.max(2, size * 0.18);
        ctx.strokeStyle = ink || T.nightDeep;
        ctx.lineJoin = 'round';
        ctx.strokeText(txt, x, y);
    }
    ctx.fillStyle = fill || T.textOnDark;
    ctx.fillText(txt, x, y);
}

/* 普通正文（不带描边） */
function text(ctx, txt, x, y, size, color, weight) {
    ctx.font = (weight || 600) + ' ' + size + 'px ' + T.font;
    ctx.fillStyle = color || T.text;
    ctx.fillText(txt, x, y);
}

/* ---------------- 统一按钮规范 ----------------
 * 全站按钮共用：同一套描边（可可棕 2.6 / 禁用半透明 2.0）、同一套文字居中
 * （彩色底 = 奶白字 + 可可棕描边；浅色底 = 可可棕字；禁用 = 淡棕字）。 */

/** 按钮文字：统一水平 + 垂直居中 */
function label(ctx, txt, cx, cy, size, mode) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '800 ' + (size || 14) + 'px ' + T.font;
    var s = String(txt == null ? '' : txt);
    if (mode === 'onColor') {
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = T.ink;
        ctx.strokeText(s, cx, cy + 1);
        ctx.fillStyle = T.textOnDark;
    } else if (mode === 'disabled') {
        ctx.fillStyle = T.textSoft;
    } else {
        ctx.fillStyle = T.text;
    }
    ctx.fillText(s, cx, cy + 1);
    ctx.restore();
}

/**
 * 统一按钮（果冻厚块 + 居中文字，可带一行副标题）
 * r = {x,y,w,h}
 * opt: pal 'yellow' | 'green' | 'red' | 'grey' | 'card'
 *      enabled(默认 true) · r 圆角 · depth · size 字号 · subSize
 */
function button(ctx, r, txt, sub, opt) {
    opt = opt || {};
    var on = opt.enabled !== false;
    var pal = opt.pal || 'yellow';
    if (!on) pal = 'grey';
    var P = {
        yellow: { top: T.yellowTop, bottom: T.yellowBottom, deep: T.yellowDeep },
        green: { top: T.greenTop, bottom: T.greenBottom, deep: T.greenDeep },
        red: { top: T.coral, bottom: T.vermilion, deep: 'rgba(150,58,40,0.30)' },
        grey: { top: T.greyTop, bottom: T.greyBottom, deep: T.greyDeep },
        card: { top: T.cardTop, bottom: T.cardBottom, deep: T.cardDeep }
    }[pal] || { top: T.yellowTop, bottom: T.yellowBottom, deep: T.yellowDeep };
    var soft = pal === 'grey' || pal === 'card';
    var rad = opt.r != null ? opt.r : Math.min(18, r.h * 0.42);
    jelly(ctx, r.x, r.y, r.w, r.h, {
        top: P.top, bottom: P.bottom, deep: P.deep,
        r: rad,
        depth: opt.depth != null ? opt.depth : (on ? 3 : 2),
        ink: on ? T.ink : T.inkSoft,
        lw: on ? T.btnLw : 2,
        gloss: on && opt.gloss !== false && !soft
    });

    var cx = r.x + r.w / 2;
    var cy = r.y + r.h / 2;
    var size = opt.size || (r.h >= 46 ? 17 : 14);
    var mode = !on ? 'disabled' : (soft ? 'onLight' : 'onColor');
    if (sub) {
        label(ctx, txt, cx, cy - 8, size, mode);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '600 ' + (opt.subSize || 9.5) + 'px ' + T.font;
        ctx.fillStyle = mode === 'onColor' ? 'rgba(255,255,255,0.92)' : T.textSoft;
        ctx.fillText(U.fitText(ctx, String(sub), r.w - 14), cx, cy + 11);
        ctx.restore();
    } else {
        label(ctx, txt, cx, cy, size, mode);
    }
}

module.exports = {
    T: T,
    rr: rr,
    jelly: jelly,
    badge: badge,
    card: card,
    label: label,
    button: button,
    textOutlined: textOutlined,
    text: text
};
