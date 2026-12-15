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

var T = {
    pixel: false,

    /* 线条与文字：可可棕，比纯黑柔和，和卡通贴图描边同族 */
    ink: '#5a3b31',
    inkLight: '#a98a7a',
    text: '#4e382f',
    textSoft: '#a08476',
    textOnDark: '#fffdf6',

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
        ctx.lineWidth = opt.lw || 2.6;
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
        r: opt.r == null ? 20 : opt.r,
        depth: opt.depth == null ? 3 : opt.depth,
        top: opt.top || T.cardTop,
        bottom: opt.bottom || T.cardBottom,
        deep: opt.deep || T.cardDeep,
        ink: opt.ink === undefined ? T.ink : opt.ink,
        lw: opt.lw || 2.4,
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

module.exports = {
    T: T,
    rr: rr,
    jelly: jelly,
    badge: badge,
    card: card,
    textOutlined: textOutlined,
    text: text
};
