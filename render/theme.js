/* ============================================================
 * render/theme.js · 明亮卡通视觉规范
 *
 * 奶油面板 + 深蓝墨描边 + 圆角厚块 + 少量高光，
 * 配色取自新素材：朱橙、青绿、柠檬金、珊瑚粉。
 * 圆角、渐变、圆形徽章都是老接口，这里保持向后兼容，
 * hud/sheet/codex/sell/modal 不用改结构就能整体换肤。
 * ============================================================ */

var platform = require('../platform.js');

var T = {
    pixel: false,

    /* 线条与文字 */
    ink: '#2e3a4e',          /* 主描边：深蓝墨 */
    inkLight: '#6a7a90',
    text: '#33405a',
    textSoft: '#7b8798',
    textOnDark: '#fffdf6',

    /* 卡片：奶油面板 */
    cardTop: '#fffaf0',
    cardBottom: '#ffe9c8',
    cardDeep: 'rgba(70,48,20,0.22)',

    /* 主按钮：朱橙 */
    yellowTop: '#ffb44a',
    yellowBottom: '#f08a2a',
    yellowDeep: 'rgba(150,66,8,0.30)',

    /* 次按钮：青绿 */
    greenTop: '#6fd8a8',
    greenBottom: '#35a97a',
    greenDeep: 'rgba(14,90,60,0.30)',

    /* 禁用 / 未解锁：浅灰蓝 */
    greyTop: '#e9edf2',
    greyBottom: '#d3dae3',
    greyDeep: 'rgba(60,72,88,0.18)',

    /* 强调色 */
    mint: '#4cc79b',
    coral: '#ff6b5c',
    sky: '#4fa8dd',

    /* 素材同款色 */
    gold: '#ffc94b',
    goldLight: '#ffe6a0',
    goldDeep: '#b8801e',
    vermilion: '#e8493f',
    sakura: '#ffc2cf',
    night: '#17324b',
    nightDeep: '#0e2135',

    /* 面板底色（浅水蓝） */
    skyTop: '#cdeef8',
    skyBottom: '#a9dcf0',
    badgeInk: '#2e3a4e',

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
 * 厚块面板（原先的果冻块）。opt:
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
        ctx.lineWidth = opt.lw || 2.4;
        ctx.stroke();
    }

    if (opt.gloss !== false && h >= 26) {
        /* 高光只有细细一条：按比例算会在高按钮上盖住居中的文字
         * （抛竿/孵化/开始繁育都踩过），所以上限 8px。 */
        ctx.save();
        var gh = Math.min(8, Math.max(5, h * 0.16));
        rr(ctx, x + w * 0.09, y + Math.max(3, h * 0.1), w * 0.82, gh, Math.min(gh * 0.5, 6));
        ctx.fillStyle = 'rgba(255,255,255,0.26)';
        ctx.fill();
        ctx.restore();
    }
}

/* 卡片：比按钮薄一点的立体感，不带高光 */
function card(ctx, x, y, w, h, opt) {
    opt = opt || {};
    jelly(ctx, x, y, w, h, {
        r: opt.r == null ? 18 : opt.r,
        depth: opt.depth == null ? 3 : opt.depth,
        top: opt.top || T.cardTop,
        bottom: opt.bottom || T.cardBottom,
        deep: opt.deep || T.cardDeep,
        ink: opt.ink === undefined ? T.ink : opt.ink,
        lw: opt.lw || 2.2,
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
        ctx.lineWidth = opt.lw || 2.4;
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

/* 描边字：水上用奶油字 + 深墨描边 */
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
