/* ============================================================
 * render/fishart.js · 糖果果冻风矢量小鱼（0.27.0）
 *
 * 0.22~0.26 的鱼是「静态贴图 + 切片变形」：不管切片多细，
 * 它本质仍是一张平图在扭，眼睛、鳍、嘴都不会自己动，
 * 而且贴图的粗笔手绘质感跟奶油果冻 UI / 矢量水草完全两个画风，
 * 摆在缸里像贴上去的纸片。
 *
 * 这一版整条鱼都用 Canvas 矢量画，并且和 theme.js 用同一套语言：
 *   · 可可棕粗描边（#5a3b31，和按钮/卡片/珊瑚贴图同族）+ 圆角接头
 *   · 糖果色三段渐变 + 奶白肚皮 + 顶部果冻高光 + 水色底部暗影
 *   · 每个部位都能自己动：尾鳍绕尾柄摆、胸鳍拍水、背鳍轻颤、
 *     眼睛会眨 / 饿了半睁、嘴会张合吃食、身体呼吸鼓缩
 *   · 11 个物种各有轮廓与花纹（圆胖 / 梭形 / 燕尾 / 纱尾 / 卷尾 …）
 *
 * 坐标约定：+x 是鱼头方向，原点在身体中心。
 * dir = -1 时整体水平镜像，tilt 也跟着镜像。
 * ============================================================ */

var U = require('./util.js');
var fishLib = require('../core/fish.js');

/* 和 theme.js 的 T.ink 完全一致的可可棕 */
var INK = '#5a3b31';

/* 和风配色（保留导出，供其它模块按 palette 取色） */
var PALETTE = [
    ['#f2c15a', '#b8701f'],   /* 0 黄金（小金鱼） */
    ['#9fd8e8', '#2f7f9e'],   /* 1 青瓷蓝（蓝泡泡 / 幽蓝斗鱼） */
    ['#ffd2d8', '#d96a86'],   /* 2 樱粉（桃花鲤） */
    ['#f7d878', '#c08a1c'],   /* 3 金（金灯 / 金龙） */
    ['#c9b6ee', '#6f52b4'],   /* 4 紫藤（紫罗兰） */
    ['#a8e0c4', '#1f8f72'],   /* 5 青（备用） */
    ['#f4a08e', '#b83a2e'],   /* 6 绯红（朱锦鲤 / 红箭） */
    ['#eef2f4', '#8a9bab'],   /* 7 白（备用） */
    ['#b9c6d2', '#4a6276']    /* 8 鲨鱼墨灰 */
];

/* ---------------- 物种游动个性（保持原接口） ---------------- */
var STYLE = {
    gold_fish:   { scale: 1.00, sx: 1.00, sy: 1.00, wag: 1.00, freq: 1.00, wave: 3.1, bob: 1.00, roll: 1.00 },
    blue_zebra:  { scale: 0.95, sx: 0.93, sy: 1.08, wag: 1.16, freq: 1.16, wave: 3.4, bob: 1.25, roll: 1.10 },
    peach_koi:   { scale: 1.02, sx: 1.09, sy: 0.93, wag: 0.92, freq: 0.82, wave: 2.7, bob: 0.80, roll: 0.90 },
    reef_shark:  { scale: 1.10, sx: 1.15, sy: 0.92, wag: 0.70, freq: 0.80, wave: 2.4, bob: 0.50, roll: 0.55 },
    gold_lamp:   { scale: 0.93, sx: 0.89, sy: 1.11, wag: 1.08, freq: 1.05, wave: 3.2, bob: 1.25, roll: 1.05 },
    violet:      { scale: 1.00, sx: 0.90, sy: 1.08, wag: 0.82, freq: 0.86, wave: 3.9, bob: 1.15, roll: 1.20 },
    jade:        { scale: 1.05, sx: 1.06, sy: 0.96, wag: 1.02, freq: 0.95, wave: 3.0, bob: 0.90, roll: 0.95 },
    dusk_betta:  { scale: 1.09, sx: 0.98, sy: 1.11, wag: 1.26, freq: 0.70, wave: 4.2, bob: 0.90, roll: 1.15 },
    red_arrow:   { scale: 1.08, sx: 1.17, sy: 0.87, wag: 1.24, freq: 1.26, wave: 3.2, bob: 0.60, roll: 0.70 },
    gold_dragon: { scale: 1.12, sx: 1.18, sy: 0.88, wag: 1.32, freq: 0.78, wave: 4.3, bob: 0.80, roll: 0.80 },
    gold_koi:    { scale: 1.08, sx: 1.06, sy: 0.97, wag: 1.00, freq: 0.90, wave: 3.4, bob: 0.85, roll: 0.85 }
};

function styleOf(speciesId) {
    return STYLE[speciesId] || STYLE.gold_fish;
}

/* ---------------- 物种外形表 ----------------
 *   a / b        身体半长 / 半高（相对绘图基准 S）
 *   body         体型：'chubby' 圆胖 / 'sleek' 梭形
 *   tail         尾型：heart 心形 / fan 扇形 / veil 纱尾 /
 *                crescent 新月 / fork 叉尾 / curl 卷尾
 *   tailLen      尾长（×a）  spread 尾尖张开（×b）  notch 尾凹
 *   dorsal       背鳍：round 圆扇 / spike 尖棘 / veil 飘逸 / shark 鲨鳍
 *   dorsalH      背鳍高度（×b）
 *   pectoral     胸鳍大小倍率
 *   pat          花纹 id
 *   barbel       龙须    lure 灯珠（金灯鱼）   teeth 小尖牙
 */
var LOOK = {
    gold_fish:   { a: 0.46, b: 0.40, tailLen: 0.86, spread: 1.00, notch: 0.46, tail: 'heart', dorsal: 'round', dorsalH: 0.46, pectoral: 1.0, body: 'chubby', pat: null },
    blue_zebra:  { a: 0.45, b: 0.41, tailLen: 0.84, spread: 1.04, notch: 0.44, tail: 'heart', dorsal: 'round', dorsalH: 0.44, pectoral: 1.1, body: 'chubby', pat: 'stripe' },
    peach_koi:   { a: 0.50, b: 0.36, tailLen: 0.80, spread: 0.94, notch: 0.42, tail: 'fan', dorsal: 'round', dorsalH: 0.38, pectoral: 0.9, body: 'chubby', pat: 'koi' },
    reef_shark:  { a: 0.62, b: 0.30, tailLen: 0.66, spread: 0.95, notch: 0.62, tail: 'crescent', dorsal: 'shark', dorsalH: 0.95, pectoral: 1.2, body: 'sleek', pat: 'shark', teeth: true },
    gold_lamp:   { a: 0.44, b: 0.43, tailLen: 0.82, spread: 0.98, notch: 0.44, tail: 'heart', dorsal: 'round', dorsalH: 0.44, pectoral: 1.0, body: 'chubby', pat: 'lamp', lure: true },
    violet:      { a: 0.44, b: 0.42, tailLen: 0.46, spread: 0.90, notch: 0.30, tail: 'curl', dorsal: 'round', dorsalH: 0.40, pectoral: 1.0, body: 'chubby', pat: 'sugar' },
    jade:        { a: 0.50, b: 0.37, tailLen: 0.86, spread: 1.00, notch: 0.42, tail: 'fan', dorsal: 'round', dorsalH: 0.40, pectoral: 0.9, body: 'chubby', pat: 'kohaku' },
    dusk_betta:  { a: 0.44, b: 0.42, tailLen: 1.24, spread: 1.30, notch: 0.56, tail: 'veil', dorsal: 'veil', dorsalH: 0.86, pectoral: 1.5, body: 'chubby', pat: 'sheen' },
    red_arrow:   { a: 0.56, b: 0.30, tailLen: 0.74, spread: 0.86, notch: 0.58, tail: 'fork', dorsal: 'spike', dorsalH: 0.42, pectoral: 0.8, body: 'sleek', pat: null },
    gold_dragon: { a: 0.58, b: 0.32, tailLen: 1.10, spread: 1.04, notch: 0.42, tail: 'veil', dorsal: 'spike', dorsalH: 0.70, pectoral: 1.0, body: 'sleek', pat: 'scales', barbel: true },
    gold_koi:    { a: 0.50, b: 0.38, tailLen: 1.00, spread: 1.04, notch: 0.46, tail: 'fan', dorsal: 'round', dorsalH: 0.46, pectoral: 1.0, body: 'chubby', pat: 'kohaku2', barbel: true }
};

/* ---------------- 每物种糖果配色（和果冻按钮同一族） ---------------- */
var SKIN = {
    gold_fish:   { top: '#ffd08a', main: '#ff9f43', deep: '#e0691f', belly: '#ffefcb', fin: '#ffb765', finDeep: '#f0812e', finTip: '#ffe9c2', accent: '#ff7d3a' },
    blue_zebra:  { top: '#d6f6ff', main: '#8adcf5', deep: '#3fa8d3', belly: '#f2fcff', fin: '#b7ecfb', finDeep: '#5fc2e6', finTip: '#f0fcff', accent: '#ffffff' },
    peach_koi:   { top: '#ffe6eb', main: '#ffbfce', deep: '#ed86a2', belly: '#fff7f4', fin: '#ffd0db', finDeep: '#f39ab1', finTip: '#fff2f5', accent: '#ff8fa9' },
    reef_shark:  { top: '#c3d5e2', main: '#93adc1', deep: '#5f7e97', belly: '#f0f6f9', fin: '#a3bccf', finDeep: '#6f8fa7', finTip: '#e4eef4', accent: '#ffffff' },
    gold_lamp:   { top: '#fff3b5', main: '#ffd45c', deep: '#e39c24', belly: '#fff7d8', fin: '#ffe484', finDeep: '#f0ae32', finTip: '#fff6d0', accent: '#ffe27a' },
    violet:      { top: '#ead6ff', main: '#c59af2', deep: '#8f5fd0', belly: '#f6edff', fin: '#d6b9fa', finDeep: '#a87ae2', finTip: '#f5eaff', accent: '#ffe27a' },
    jade:        { top: '#fffdf8', main: '#fdf1ea', deep: '#ecd0ca', belly: '#ffffff', fin: '#ffdcd5', finDeep: '#f3aa9f', finTip: '#fff6f2', accent: '#ff6355' },
    dusk_betta:  { top: '#8aa8ee', main: '#4d73cc', deep: '#2a3f90', belly: '#a9c0f4', fin: '#7395e4', finDeep: '#3c57b2', finTip: '#c2d3ff', accent: '#7de0ff' },
    red_arrow:   { top: '#ffa48a', main: '#ff6f5b', deep: '#cc3f3a', belly: '#ffdfd0', fin: '#ff8f76', finDeep: '#e0544a', finTip: '#ffe4d7', accent: '#ffd166' },
    gold_dragon: { top: '#ffecab', main: '#ffcc55', deep: '#d18c24', belly: '#fff5cf', fin: '#ffdc74', finDeep: '#e2a436', finTip: '#fff2c2', accent: '#ff7a3c' },
    gold_koi:    { top: '#fff8e6', main: '#ffe9c7', deep: '#e8bc8a', belly: '#fffdf6', fin: '#fff1d8', finDeep: '#f0c692', finTip: '#fffaf1', accent: '#ff6f4a' }
};

/* 进化阶染色：阶数越高越往赤金靠 */
function skinOf(sp, evo) {
    var base = SKIN[sp.id];
    if (!base) {
        var pair = PALETTE[sp.palette] || PALETTE[0];
        base = {
            top: mix(pair[0], '#ffffff', 0.45), main: pair[0], deep: pair[1],
            belly: mix(pair[0], '#ffffff', 0.8), fin: mix(pair[0], '#ffffff', 0.25),
            finDeep: pair[1], finTip: mix(pair[0], '#ffffff', 0.6), accent: pair[1]
        };
    }
    if (!evo) return base;
    var k = evo >= 3 ? 0.34 : 0.18;
    return {
        top: mix(base.top, '#fff3c4', k * 0.6),
        main: mix(base.main, evo >= 3 ? '#ffc45a' : '#ffe0a0', k),
        deep: mix(base.deep, evo >= 3 ? '#c9651f' : '#d08a2e', k * 0.7),
        belly: base.belly,
        fin: mix(base.fin, evo >= 3 ? '#ffb347' : '#ffe2a6', k),
        finDeep: mix(base.finDeep, '#d27a20', k * 0.6),
        finTip: mix(base.finTip, evo >= 3 ? '#ffe6a8' : '#fff4d6', k),
        accent: evo >= 3 ? '#ff5a2e' : mix(base.accent, '#ff6a3d', k * 0.5)
    };
}

/* ---------------- 颜色小工具 ---------------- */

function rgbOf(hex) {
    if (hex.indexOf('rgb') === 0) {
        var m = hex.match(/\d+/g) || [0, 0, 0];
        return [Number(m[0]) || 0, Number(m[1]) || 0, Number(m[2]) || 0];
    }
    var s = hex.replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

/* c1 向 c2 混合，t=0 全 c1 */
function mix(c1, c2, t) {
    if (c1 === c2 || t <= 0) return c1;
    var x = rgbOf(c1);
    var y = rgbOf(c2);
    return 'rgb(' +
        Math.round(x[0] + (y[0] - x[0]) * t) + ',' +
        Math.round(x[1] + (y[1] - x[1]) * t) + ',' +
        Math.round(x[2] + (y[2] - x[2]) * t) + ')';
}

/* ---------------- 身体 ---------------- */

function bodyPath(ctx, a, b, form) {
    ctx.beginPath();
    if (form === 'sleek') {
        ctx.moveTo(a, 0);
        ctx.bezierCurveTo(a * 0.97, -b * 0.52, a * 0.58, -b * 0.98, a * 0.06, -b * 1.00);
        ctx.bezierCurveTo(-a * 0.38, -b * 1.00, -a * 0.70, -b * 0.56, -a * 0.86, -b * 0.16);
        ctx.lineTo(-a * 0.86, b * 0.16);
        ctx.bezierCurveTo(-a * 0.70, b * 0.56, -a * 0.38, b * 1.00, a * 0.06, b * 1.00);
        ctx.bezierCurveTo(a * 0.58, b * 0.98, a * 0.97, b * 0.52, a, 0);
    } else {
        ctx.moveTo(a, 0);
        ctx.bezierCurveTo(a * 1.00, -b * 0.40, a * 0.80, -b * 0.92, a * 0.26, -b * 1.02);
        ctx.bezierCurveTo(-a * 0.26, -b * 1.04, -a * 0.74, -b * 0.56, -a * 0.86, -b * 0.10);
        ctx.lineTo(-a * 0.86, b * 0.10);
        ctx.bezierCurveTo(-a * 0.74, b * 0.56, -a * 0.26, b * 1.04, a * 0.26, b * 1.02);
        ctx.bezierCurveTo(a * 0.80, b * 0.92, a * 1.00, b * 0.40, a, 0);
    }
    ctx.closePath();
}

/* ---------------- 背鳍（原点在背线中点，向上画） ---------------- */

function dorsalPath(ctx, a, b, lk) {
    ctx.beginPath();
    var dh = lk.dorsalH || 0.4;
    if (lk.dorsal === 'shark') {
        ctx.moveTo(a * 0.20, b * 0.08);
        ctx.quadraticCurveTo(a * 0.08, -b * dh * 0.70, -a * 0.14, -b * dh * 1.62);
        ctx.quadraticCurveTo(-a * 0.24, -b * dh * 0.78, -a * 0.36, b * 0.04);
        ctx.closePath();
    } else if (lk.dorsal === 'spike') {
        ctx.moveTo(a * 0.24, b * 0.06);
        ctx.quadraticCurveTo(a * 0.06, -b * dh * 0.72, -a * 0.10, -b * dh * 1.25);
        ctx.quadraticCurveTo(-a * 0.22, -b * dh * 0.58, -a * 0.38, b * 0.04);
        ctx.closePath();
    } else if (lk.dorsal === 'veil') {
        ctx.moveTo(a * 0.26, b * 0.06);
        ctx.bezierCurveTo(a * 0.14, -b * dh * 0.90, -a * 0.02, -b * dh * 1.42, -a * 0.26, -b * dh * 1.30);
        ctx.bezierCurveTo(-a * 0.44, -b * dh * 1.18, -a * 0.58, -b * dh * 0.62, -a * 0.52, b * 0.04);
        ctx.closePath();
    } else {
        ctx.moveTo(a * 0.26, b * 0.06);
        ctx.bezierCurveTo(a * 0.18, -b * dh * 0.86, a * 0.04, -b * dh * 1.24, -a * 0.10, -b * dh * 1.16);
        ctx.bezierCurveTo(-a * 0.26, -b * dh * 1.06, -a * 0.38, -b * dh * 0.52, -a * 0.34, b * 0.04);
        ctx.closePath();
    }
}

/* ---------------- 尾鳍（原点在尾柄，向 -x 画） ---------------- */

function tailPath(ctx, a, b, lk, lag) {
    ctx.beginPath();
    var tl = a * lk.tailLen;
    var sp = b * lk.spread;
    var bend = lag * b * 0.16;
    var nx = -tl * (1 - lk.notch);

    if (lk.tail === 'crescent') {
        ctx.moveTo(0, -b * 0.22);
        ctx.quadraticCurveTo(-tl * 0.45, -sp * 0.72, -tl * 0.92, -sp * 1.18 + bend);
        ctx.quadraticCurveTo(-tl * 0.54, -sp * 0.30, -tl * 0.36, bend * 0.25);
        ctx.quadraticCurveTo(-tl * 0.56, sp * 0.30, -tl * 1.02, sp * 0.86 + bend);
        ctx.quadraticCurveTo(-tl * 0.46, sp * 0.56, 0, b * 0.22);
        ctx.closePath();
    } else if (lk.tail === 'fork') {
        ctx.moveTo(0, -b * 0.20);
        ctx.quadraticCurveTo(-tl * 0.48, -sp * 0.40, -tl, -sp + bend);
        ctx.quadraticCurveTo(-tl * 0.52, -sp * 0.16, nx * 0.9, bend * 0.25);
        ctx.quadraticCurveTo(-tl * 0.52, sp * 0.16, -tl, sp + bend);
        ctx.quadraticCurveTo(-tl * 0.48, sp * 0.40, 0, b * 0.20);
        ctx.closePath();
    } else if (lk.tail === 'veil') {
        ctx.moveTo(0, -b * 0.24);
        ctx.bezierCurveTo(-tl * 0.24, -sp * 0.72, -tl * 0.62, -sp * 1.06, -tl * 0.98, -sp + bend);
        ctx.bezierCurveTo(-tl * 0.92, -sp * 0.52, -tl * 0.76, -sp * 0.26, nx, bend * 0.3);
        ctx.bezierCurveTo(-tl * 0.76, sp * 0.26, -tl * 0.92, sp * 0.52, -tl * 0.98, sp + bend);
        ctx.bezierCurveTo(-tl * 0.62, sp * 1.06, -tl * 0.24, sp * 0.72, 0, b * 0.24);
        ctx.closePath();
    } else {
        /* heart / fan */
        ctx.moveTo(0, -b * 0.24);
        ctx.bezierCurveTo(-tl * 0.22, -sp * 0.70, -tl * 0.60, -sp * 1.00, -tl, -sp + bend);
        ctx.bezierCurveTo(-tl * 0.80, -sp * 0.60, nx - a * 0.04, -sp * 0.24, nx, bend * 0.35);
        ctx.bezierCurveTo(nx - a * 0.04, sp * 0.24, -tl * 0.80, sp * 0.60, -tl, sp + bend);
        ctx.bezierCurveTo(-tl * 0.60, sp * 1.00, -tl * 0.22, sp * 0.70, 0, b * 0.24);
        ctx.closePath();
    }
}

/* 紫罗兰的卷尾：由粗到细的螺旋软糖（先整条描墨边，再上色） */
function drawCurlTail(ctx, a, b, lk, skin, sw, lw) {
    var tl = a * lk.tailLen;
    var segs = 18;
    var r0 = tl;
    var cx = -tl;
    var pts = [];
    for (var i = 0; i <= segs; i++) {
        var u = i / segs;
        var ang = u * Math.PI * 2.15;
        var rr = r0 * (1 - 0.72 * u);
        pts.push([cx + Math.cos(ang) * rr, Math.sin(ang) * rr + sw * b * 0.05]);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var pass = 0; pass < 2; pass++) {
        for (var k = 0; k < segs; k++) {
            var uu = (k + 0.5) / segs;
            var w = b * (0.42 - 0.30 * uu);
            ctx.beginPath();
            ctx.moveTo(pts[k][0], pts[k][1]);
            ctx.lineTo(pts[k + 1][0], pts[k + 1][1]);
            if (pass === 0) {
                ctx.strokeStyle = INK;
                ctx.lineWidth = w + lw * 1.7;
            } else {
                var tt = Math.min(1, k / (segs - 1) * 1.15);
                ctx.strokeStyle = mix(skin.finDeep, skin.finTip, tt);
                ctx.lineWidth = Math.max(0.8, w);
            }
            ctx.stroke();
        }
        if (pass === 0) continue;
    }
}

/* ---------------- 胸鳍（原点在胸鳍根，拍动） ---------------- */

function drawPectoral(ctx, a, b, lk, skin, ang, lw) {
    var k = lk.pectoral == null ? 1 : lk.pectoral;
    if (!k) return;
    ctx.save();
    ctx.translate(a * 0.06, b * 0.26);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-a * 0.05, b * 0.22 * k, -a * 0.17, b * 0.44 * k, -a * 0.29 * k, b * 0.36 * k);
    ctx.bezierCurveTo(-a * 0.25 * k, b * 0.16 * k, -a * 0.13, b * 0.05, 0, 0);
    ctx.closePath();
    var g = ctx.createLinearGradient(0, 0, -a * 0.28 * k, b * 0.38 * k);
    U.stop(g, 0, skin.finDeep);
    U.stop(g, 1, skin.finTip);
    ctx.globalAlpha = 0.94;
    ctx.fillStyle = g || skin.fin;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw * 0.8;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
}

/* ---------------- 花纹（裁在身体轮廓里画） ---------------- */

function drawPattern(ctx, sp, a, b, lk, skin, detail) {
    var i, x, y, r, c;
    if (lk.pat === 'stripe') {
        /* 蓝泡泡：白色斑马纹 + 两颗小水泡 */
        ctx.fillStyle = 'rgba(255,255,255,0.52)';
        for (i = 0; i < 3; i++) {
            x = a * (0.14 - i * 0.27);
            ctx.beginPath();
            U.ellipse(ctx, x, 0, a * 0.055, b * 0.86, -0.10);
            ctx.fill();
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = Math.max(1, a * 0.035);
        x = a * 0.26;
        y = b * 0.30;
        ctx.beginPath();
        ctx.arc(x, y, b * 0.12, 0, 6.2832);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x - a * 0.14, y + b * 0.22, b * 0.075, 0, 6.2832);
        ctx.stroke();
    } else if (lk.pat === 'koi') {
        /* 桃花鲤：粉色花瓣斑 */
        ctx.fillStyle = U.hexA(skin.accent, 0.72);
        ctx.beginPath(); U.ellipse(ctx, -a * 0.12, -b * 0.46, a * 0.26, b * 0.24, 0); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, a * 0.38, -b * 0.52, a * 0.15, b * 0.16, 0); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.50, b * 0.14, a * 0.15, b * 0.18, 0); ctx.fill();
        if (detail) {
            ctx.fillStyle = 'rgba(255,255,255,0.62)';
            ctx.beginPath(); U.ellipse(ctx, -a * 0.20, -b * 0.28, a * 0.05, b * 0.05, 0); ctx.fill();
            ctx.beginPath(); U.ellipse(ctx, a * 0.30, -b * 0.40, a * 0.04, b * 0.04, 0); ctx.fill();
        }
    } else if (lk.pat === 'shark') {
        /* 小鲨鱼：三道鳃裂 */
        ctx.strokeStyle = U.hexA(INK, 0.36);
        ctx.lineWidth = Math.max(1, a * 0.028);
        ctx.lineCap = 'round';
        for (i = 0; i < 3; i++) {
            x = a * (0.22 - i * 0.09);
            ctx.beginPath();
            ctx.moveTo(x, -b * 0.12);
            ctx.quadraticCurveTo(x - a * 0.04, b * 0.08, x - a * 0.01, b * 0.26);
            ctx.stroke();
        }
    } else if (lk.pat === 'sugar') {
        /* 紫罗兰：软糖光斑 + 糖粒 */
        ctx.fillStyle = 'rgba(255,255,255,0.34)';
        ctx.beginPath(); U.ellipse(ctx, -a * 0.16, -b * 0.42, a * 0.22, b * 0.16, -0.3); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.46, b * 0.22, a * 0.15, b * 0.14, 0); ctx.fill();
        ctx.fillStyle = 'rgba(255,238,172,0.9)';
        for (i = 0; i < 3; i++) {
            x = a * (0.02 - i * 0.20);
            y = b * (0.06 + (i % 2) * 0.26);
            ctx.beginPath();
            ctx.arc(x, y, b * 0.05, 0, 6.2832);
            ctx.fill();
        }
    } else if (lk.pat === 'kohaku') {
        /* 朱锦鲤：白底红块 */
        ctx.fillStyle = U.hexA(skin.accent, 0.92);
        ctx.beginPath(); U.ellipse(ctx, a * 0.40, -b * 0.72, a * 0.34, b * 0.40, 0.15); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.34, -b * 0.44, a * 0.28, b * 0.34, -0.2); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.12, b * 0.56, a * 0.16, b * 0.18, 0); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath(); U.ellipse(ctx, a * 0.42, -b * 0.82, a * 0.16, b * 0.10, 0.1); ctx.fill();
    } else if (lk.pat === 'kohaku2') {
        /* 金鲤鱼：暖金底 + 橘红块 + 金鳞点 */
        ctx.fillStyle = U.hexA(skin.accent, 0.86);
        ctx.beginPath(); U.ellipse(ctx, a * 0.34, -b * 0.64, a * 0.30, b * 0.34, 0.12); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.36, -b * 0.48, a * 0.26, b * 0.30, -0.15); ctx.fill();
        if (detail) {
            ctx.fillStyle = 'rgba(255,250,225,0.55)';
            for (i = 0; i < 6; i++) {
                x = a * (0.18 - (i % 3) * 0.22);
                y = b * (0.04 + Math.floor(i / 3) * 0.34);
                ctx.beginPath();
                ctx.arc(x, y, b * 0.055, 0, 6.2832);
                ctx.fill();
            }
        }
    } else if (lk.pat === 'scales') {
        /* 金龙：背上橘红 + 鳞片弧 */
        ctx.fillStyle = U.hexA(skin.accent, 0.42);
        ctx.beginPath(); U.ellipse(ctx, -a * 0.05, -b * 0.90, a * 0.78, b * 0.36, 0); ctx.fill();
        if (detail) {
            ctx.strokeStyle = 'rgba(255,248,215,0.62)';
            ctx.lineWidth = Math.max(1, a * 0.022);
            for (r = 0; r < 3; r++) {
                for (c = 0; c < 5; c++) {
                    x = a * (0.22 - c * 0.20 + (r % 2) * 0.09);
                    y = b * (-0.34 + r * 0.30);
                    ctx.beginPath();
                    ctx.arc(x, y, a * 0.085, Math.PI * 0.18, Math.PI * 0.82);
                    ctx.stroke();
                }
            }
        }
    } else if (lk.pat === 'sheen') {
        /* 幽蓝斗鱼：侧线的虹彩 */
        ctx.fillStyle = 'rgba(160,225,255,0.28)';
        ctx.beginPath(); U.ellipse(ctx, -a * 0.16, -b * 0.30, a * 0.30, b * 0.15, -0.25); ctx.fill();
        ctx.fillStyle = 'rgba(200,160,255,0.24)';
        ctx.beginPath(); U.ellipse(ctx, -a * 0.36, b * 0.16, a * 0.22, b * 0.14, 0.2); ctx.fill();
    } else if (lk.pat === 'lamp') {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath(); U.ellipse(ctx, -a * 0.20, -b * 0.50, a * 0.22, b * 0.12, -0.2); ctx.fill();
    }
}

/* ---------------- 眼睛（会眨眼、饿了半睁） ---------------- */

function drawEye(ctx, a, b, skin, ex, ey, er, blink, hungry, lw) {
    var lid = Math.max(blink, hungry ? 0.46 : 0);
    if (lid >= 0.97) {
        /* 完全闭上：一条向下弯的眼线 */
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.4, lw * 0.95);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey - er * 0.15, er * 0.86, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.stroke();
        return;
    }
    ctx.save();
    /* 眼白 */
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, 6.2832);
    ctx.fillStyle = '#fffdf8';
    ctx.fill();
    ctx.strokeStyle = U.hexA(INK, 0.78);
    ctx.lineWidth = Math.max(1, lw * 0.62);
    ctx.stroke();
    /* 虹膜：深棕渐变 + 下缘反光 */
    var ir = er * (hungry ? 0.50 : 0.66);
    var ix = ex + er * 0.16;
    var iy = ey + er * 0.06;
    var ig = ctx.createLinearGradient(0, iy - ir, 0, iy + ir);
    U.stop(ig, 0, '#7a5233');
    U.stop(ig, 0.5, '#4a2c1c');
    U.stop(ig, 1, '#24120c');
    ctx.beginPath();
    ctx.arc(ix, iy, ir, 0, 6.2832);
    ctx.fillStyle = ig || '#3a2418';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ix, iy, ir * 0.78, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.strokeStyle = U.hexA(skin.accent, 0.72);
    ctx.lineWidth = Math.max(1, ir * 0.24);
    ctx.stroke();
    /* 两点高光 */
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ix - ir * 0.34, iy - ir * 0.40, ir * 0.36, 0, 6.2832);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ix + ir * 0.36, iy + ir * 0.36, ir * 0.16, 0, 6.2832);
    ctx.fill();
    /* 眼睑：从眼白顶部往下盖（眨眼 / 饿了半睁） */
    if (lid > 0.02) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(ex, ey, er, 0, 6.2832);
        ctx.clip();
        var top = ey - er;
        var hh = er * 2 * lid;
        ctx.fillStyle = mix(skin.main, skin.deep, 0.35);
        ctx.fillRect(ex - er - 1, top - 1, er * 2 + 2, hh + 1);
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.2, lw * 0.75);
        ctx.beginPath();
        ctx.moveTo(ex - er, top + hh);
        ctx.lineTo(ex + er, top + hh);
        ctx.stroke();
        ctx.restore();
    }
    ctx.restore();
}

/* ---------------- 嘴（微笑 / 吃食张嘴 / 饿了撇嘴） ---------------- */

function drawMouth(ctx, a, b, lk, chew, t, ph, hungry, lw) {
    var mx = a * 0.84;
    var my = b * 0.16;
    var open = chew > 0.04 ? (0.35 + 0.65 * Math.abs(Math.sin(t * 20 + ph))) * chew : 0;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (open > 0.18) {
        var rx = a * 0.085 * (0.55 + open * 0.6);
        var ry = b * 0.14 * (0.55 + open * 0.75);
        ctx.beginPath();
        U.ellipse(ctx, mx, my + ry * 0.35, rx, ry, 0.15);
        ctx.fillStyle = '#7c3a3e';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.2, lw * 0.72);
        ctx.stroke();
        ctx.beginPath();
        U.ellipse(ctx, mx + a * 0.01, my + ry * 0.80, rx * 0.62, ry * 0.42, 0.1);
        ctx.fillStyle = '#ff8d9b';
        ctx.fill();
    } else if (lk.teeth) {
        /* 鲨鱼：宽宽的笑 + 三颗小尖牙 */
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.4, lw * 0.82);
        ctx.beginPath();
        ctx.moveTo(a * 0.68, b * 0.10);
        ctx.quadraticCurveTo(a * 0.82, b * 0.44, a * 0.95, b * 0.08);
        ctx.stroke();
        ctx.fillStyle = '#fffdf6';
        for (var ti = 0; ti < 3; ti++) {
            var tx = a * (0.745 + ti * 0.062);
            ctx.beginPath();
            ctx.moveTo(tx, b * 0.20);
            ctx.lineTo(tx + a * 0.026, b * 0.36);
            ctx.lineTo(tx + a * 0.052, b * 0.20);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = U.hexA(INK, 0.55);
            ctx.lineWidth = Math.max(0.8, lw * 0.4);
            ctx.stroke();
        }
    } else if (hungry) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.4, lw * 0.82);
        ctx.beginPath();
        ctx.moveTo(a * 0.78, b * 0.30);
        ctx.quadraticCurveTo(a * 0.88, b * 0.12, a * 0.96, b * 0.26);
        ctx.stroke();
    } else {
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.4, lw * 0.82);
        ctx.beginPath();
        ctx.moveTo(a * 0.76, b * 0.10);
        ctx.quadraticCurveTo(a * 0.85, b * 0.33, a * 0.95, b * 0.08);
        ctx.stroke();
    }
    ctx.restore();
}

/* 词条鱼身后的金色光晕 */
function traitGlow(ctx, a) {
    var r = a * 1.85;
    var g = ctx.createRadialGradient(0, 0, a * 0.15, 0, 0, r);
    U.stop(g, 0, 'rgba(255,226,122,0.34)');
    U.stop(g, 0.55, 'rgba(255,214,106,0.15)');
    U.stop(g, 1, 'rgba(255,214,106,0)');
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 6.2832);
    ctx.fillStyle = g;
    ctx.fill();
}

/* 金灯鱼头顶的小灯珠 */
function drawLure(ctx, a, b, skin, t, ph, lw) {
    var sway = Math.sin(t * 3.2 + ph) * 0.10;
    var bx = a * 0.40;
    var by = -b * 0.92;
    var tx = a * 0.62 + sway * a * 0.6;
    var ty = -b * 1.76 + sway * b * 0.2;
    var r = b * 0.20;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.4, lw * 0.62);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(a * 0.66, -b * 1.40, tx, ty);
    ctx.stroke();
    var g = ctx.createRadialGradient(tx, ty, r * 0.3, tx, ty, r * 3.4);
    U.stop(g, 0, 'rgba(255,235,140,0.55)');
    U.stop(g, 0.5, 'rgba(255,225,120,0.18)');
    U.stop(g, 1, 'rgba(255,225,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(tx, ty, r * 3.4, 0, 6.2832);
    ctx.fill();
    var og = ctx.createRadialGradient(tx - r * 0.3, ty - r * 0.35, r * 0.1, tx, ty, r);
    U.stop(og, 0, '#fffbe6');
    U.stop(og, 0.55, '#ffe27a');
    U.stop(og, 1, '#ffb53d');
    ctx.beginPath();
    ctx.arc(tx, ty, r, 0, 6.2832);
    ctx.fillStyle = og || '#ffe27a';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.2, lw * 0.66);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(tx - r * 0.3, ty - r * 0.34, r * 0.28, 0, 6.2832);
    ctx.fill();
    ctx.restore();
}

/* ---------------- 主绘制 ----------------
 * opt:
 *   speciesId  物种 id
 *   L          体型基准（约等于鱼苗到成鱼的 38~104）
 *   t          全局时间（秒）
 *   phase      个体相位，避免整缸同步摆尾
 *   dir        1 朝右 / -1 朝左
 *   flip       转身横向缩放（+1 → 0 → -1），缺省用 dir
 *   tilt/roll  俯仰 / 侧倾（弧度）
 *   wag        摆尾幅度 0~1.4
 *   belly      饱腹 0~1
 *   growth     成长 0~100，越小眼睛越大
 *   hunger     饱食度（≤22 饥饿：半睁眼、撇嘴、变暗）
 *   chew       吃食鼓腮 0~1
 *   evo        进化阶 0~3
 *   glow       词条光晕
 *   noBlink    缩略图用：不眨眼
 */
function draw(ctx, o) {
    var sp = fishLib.speciesById(o.speciesId);
    var lk = LOOK[sp.id] || LOOK.gold_fish;
    var evo = Math.max(0, Math.min(3, Math.floor(o.evo || 0)));
    var skin = skinOf(sp, evo);

    var L = o.L || 44;
    var S = L * 1.32;
    var a = S * lk.a;
    var b = S * lk.b;
    var t = o.t || 0;
    var ph = o.phase || 0;
    var belly = U.clamp(o.belly == null ? 0.35 : o.belly, 0, 1);
    var growth = o.growth == null ? 100 : o.growth;
    var hungry = o.hunger != null && o.hunger <= 22;
    var chew = U.clamp(o.chew || 0, 0, 1);
    var wag = U.clamp(o.wag == null ? 0.6 : o.wag, 0, 1.6);
    var st = styleOf(sp.id);
    var lw = Math.max(1.7, Math.min(3.4, S * 0.04));
    var detail = o.detail == null ? S >= 56 : o.detail;

    /* 游动主相位：尾鳍绕尾柄摆，身体反相轻扭，胸鳍错半拍拍水 */
    var wt = t * (5.0 + wag * 2.6) * (st.freq || 1) + ph;
    var sw = Math.sin(wt);
    var swLag = Math.sin(wt - 1.15);
    var tailAng = sw * (0.26 + 0.18 * wag) * (lk.tailSwing || 1);
    var breath = Math.sin(t * 2.1 + ph * 1.6);

    /* 每几秒眨一次眼 */
    var blink = 0;
    if (!o.noBlink) {
        var bp = ((t * 0.36 + ph * 0.613 + 0.2) % 1 + 1) % 1;
        if (bp > 0.95) blink = Math.sin((bp - 0.95) / 0.05 * Math.PI);
        if (blink < 0) blink = 0;
    }

    ctx.save();
    ctx.globalAlpha = hungry ? 0.88 : 1;
    ctx.rotate((o.dir || 1) * ((o.tilt || 0) + (o.roll || 0)));
    ctx.scale(o.flip != null ? o.flip : (o.dir || 1), 1);

    if (o.glow) traitGlow(ctx, a);
    if (evo >= 3) {
        var dg = ctx.createRadialGradient(0, 0, a * 0.5, 0, 0, a * 1.95);
        U.stop(dg, 0, 'rgba(255,222,140,0.30)');
        U.stop(dg, 0.55, 'rgba(255,214,110,0.12)');
        U.stop(dg, 1, 'rgba(255,214,110,0)');
        ctx.save();
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(0, 0, a * 1.95, 0, 6.2832);
        ctx.fill();
        ctx.restore();
    }

    /* 呼吸 + 吃食鼓腮：整体像果冻一样轻轻鼓缩 */
    var pulse = breath * 0.018 + (chew ? Math.sin(t * 19 + ph) * 0.05 * chew : 0);
    ctx.scale(1 + pulse * 1.4, 1 - pulse);
    /* 摆尾时身体反相轻扭（头几乎不动，尾根跟着甩） */
    ctx.rotate(-sw * 0.035 * wag);

    /* 1. 背鳍（在身体后面，轻颤） */
    ctx.save();
    ctx.translate(-a * 0.04, -b * 0.92);
    ctx.rotate(Math.sin(wt - 0.6) * 0.06 + (o.turn || 0) * 0.10);
    dorsalPath(ctx, a, b, lk);
    var dg2 = ctx.createLinearGradient(0, -b * (lk.dorsalH || 0.4) * 1.5, 0, 0);
    U.stop(dg2, 0, skin.finTip);
    U.stop(dg2, 0.55, skin.fin);
    U.stop(dg2, 1, skin.finDeep);
    ctx.fillStyle = dg2 || skin.fin;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw * 0.85;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    /* 2. 尾鳍（绕尾柄摆动，尾尖滞后） */
    ctx.save();
    ctx.translate(-a * 0.74, 0);
    ctx.rotate(tailAng);
    if (lk.tail === 'curl') {
        drawCurlTail(ctx, a, b, lk, skin, sw, lw);
    } else {
        var tl = a * lk.tailLen;
        tailPath(ctx, a, b, lk, swLag);
        var tg = ctx.createLinearGradient(0, 0, -tl, 0);
        U.stop(tg, 0, skin.finDeep);
        U.stop(tg, 0.45, skin.fin);
        U.stop(tg, 1, skin.finTip);
        ctx.fillStyle = tg || skin.fin;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = lw * 0.85;
        ctx.lineJoin = 'round';
        ctx.stroke();
        if (detail && lk.tail !== 'crescent' && lk.tail !== 'fork') {
            /* 鳍条：几道淡淡的放射线 */
            ctx.strokeStyle = U.hexA(INK, 0.16);
            ctx.lineWidth = Math.max(1, S * 0.012);
            ctx.lineCap = 'round';
            for (var fr = -1; fr <= 1; fr++) {
                ctx.beginPath();
                ctx.moveTo(-tl * 0.10, fr * b * 0.10);
                ctx.quadraticCurveTo(-tl * 0.52, fr * b * lk.spread * 0.42, -tl * 0.86, fr * b * lk.spread * 0.80 + swLag * b * 0.12);
                ctx.stroke();
            }
        }
    }
    ctx.restore();

    /* 3. 身体：三段糖果渐变 */
    bodyPath(ctx, a, b, lk.body);
    var bg = ctx.createLinearGradient(0, -b * 1.05, 0, b * 1.05);
    U.stop(bg, 0, skin.top);
    U.stop(bg, 0.40, skin.main);
    U.stop(bg, 1, skin.deep);
    ctx.fillStyle = bg || skin.main;
    ctx.fill();

    /* 4. 身体内部：肚皮 / 暗影 / 花纹 / 果冻高光 / 腮红 / 鳃线（全部裁在轮廓里） */
    ctx.save();
    bodyPath(ctx, a, b, lk.body);
    ctx.clip();

    var bel = ctx.createLinearGradient(0, -b * 0.10, 0, b * 1.04);
    U.stop(bel, 0, U.hexA(skin.belly, 0));
    U.stop(bel, 0.50, U.hexA(skin.belly, 0.55 + belly * 0.25));
    U.stop(bel, 1, U.hexA(skin.belly, 0.95));
    ctx.fillStyle = bel;
    ctx.fillRect(-a * 1.1, -b * 1.1, a * 2.3, b * 2.25);

    var shd = ctx.createLinearGradient(0, b * 0.35, 0, b * 1.06);
    U.stop(shd, 0, U.hexA(skin.deep, 0));
    U.stop(shd, 1, U.hexA(skin.deep, 0.34));
    ctx.fillStyle = shd;
    ctx.fillRect(-a * 1.1, b * 0.30, a * 2.3, b * 0.85);

    drawPattern(ctx, sp, a, b, lk, skin, detail);

    /* 顶部果冻高光 */
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.beginPath();
    U.ellipse(ctx, a * 0.24, -b * 0.66, a * 0.32, b * 0.16, -0.20);
    ctx.fill();
    if (detail) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        U.ellipse(ctx, a * 0.36, -b * 0.70, a * 0.12, b * 0.06, -0.20);
        ctx.fill();
    }

    /* 腮红 */
    ctx.fillStyle = 'rgba(255,120,140,0.16)';
    ctx.beginPath();
    U.ellipse(ctx, a * 0.20, b * 0.34, a * 0.20, b * 0.14, -0.10);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,120,140,0.24)';
    ctx.beginPath();
    U.ellipse(ctx, a * 0.20, b * 0.34, a * 0.13, b * 0.085, -0.10);
    ctx.fill();

    /* 鳃线 */
    if (detail) {
        ctx.strokeStyle = U.hexA(INK, 0.20);
        ctx.lineWidth = Math.max(1, S * 0.016);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a * 0.20, -b * 0.06);
        ctx.quadraticCurveTo(a * 0.12, b * 0.16, a * 0.19, b * 0.36);
        ctx.stroke();
    }
    ctx.restore();

    /* 身体描边（可可棕粗线） */
    bodyPath(ctx, a, b, lk.body);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();

    /* 5. 胸鳍（压在身体前面，拍动） */
    drawPectoral(ctx, a, b, lk, skin, 0.30 * Math.sin(wt * 1.5 + 0.8) - 0.15, lw);

    /* 6. 眼睛（鱼苗眼睛占比更大） */
    var eyeK = 1.12 - growth * 0.0014;
    drawEye(ctx, a, b, skin, a * 0.42, -b * 0.16, b * 0.35 * eyeK, blink, hungry, lw);

    /* 7. 嘴 */
    drawMouth(ctx, a, b, lk, chew, t, ph, hungry, lw);

    /* 8. 龙角（evo ≥ 2） */
    if (evo >= 2) {
        var hornH = b * (0.95 + (evo - 2) * 0.62);
        var hornW = Math.max(2.4, a * (evo >= 3 ? 0.15 : 0.12));
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (var hs = -1; hs <= 1; hs += 2) {
            var hh = hornH * (hs > 0 ? 0.74 : 1);
            var hx = a * 0.20 + hs * a * 0.15;
            var hy0 = -b * 0.92;
            var htx = hx - a * 0.36;
            var hty = hy0 - hh;
            ctx.beginPath();
            ctx.moveTo(hx, hy0);
            ctx.quadraticCurveTo(hx + a * 0.04, hy0 - hh * 0.58, htx, hty);
            ctx.strokeStyle = INK;
            ctx.lineWidth = hornW + lw * 0.9;
            ctx.stroke();
            ctx.strokeStyle = evo >= 3 ? '#ffd76a' : '#e8c26c';
            ctx.lineWidth = hornW;
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,250,228,0.7)';
            ctx.lineWidth = Math.max(1, hornW * 0.32);
            ctx.stroke();
        }
        ctx.restore();
    }

    /* 9. 龙须 */
    if (lk.barbel) {
        var wagB = Math.sin(t * 4.2 + ph) * b * 0.08;
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.4, S * 0.022);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a * 0.92, -b * 0.04);
        ctx.quadraticCurveTo(a * 1.22, b * 0.16 + wagB, a * 1.12, b * 0.62 + wagB);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(a * 0.88, b * 0.14);
        ctx.quadraticCurveTo(a * 1.10, b * 0.38 + wagB, a * 0.98, b * 0.78 + wagB);
        ctx.stroke();
    }

    /* 10. 金灯鱼的小灯珠 */
    if (lk.lure) drawLure(ctx, a, b, skin, t, ph, lw);

    ctx.restore();
}

/* 缩略图：按外形包围盒缩放到格子里并居中（商店 / 仓库 / 图鉴 / 繁育共用） */
function drawThumb(ctx, speciesId, x, y, w, h, opt) {
    opt = opt || {};
    var sp = fishLib.speciesById(speciesId);
    var lk = LOOK[sp.id] || LOOK.gold_fish;

    var tailSpan = lk.tail === 'curl' ? (0.74 + 2 * lk.tailLen) : (0.74 + lk.tailLen);
    var topH = lk.dorsal === 'veil' ? 1.30 : (lk.dorsal === 'shark' ? 0.88 : 0.58);
    if (lk.lure) topH += 0.35;
    var botH = lk.dorsal === 'veil' ? 0.55 : 0.42;
    var spanX = lk.a * (1 + tailSpan) * (lk.barbel ? 1.05 : 1.0);
    var spanY = lk.b * (1 + topH + botH);

    var S = Math.min(w / spanX, h / spanY) * 0.98;
    var L = S / 1.32;
    /* 包围盒中心相对原点的偏移：把整条鱼（含尾）摆正 */
    var cxLocal = lk.a * (tailSpan - 0.26) / 2;
    var cyLocal = lk.b * (topH - botH) / 2;

    ctx.save();
    ctx.translate(x + w / 2 + cxLocal * S, y + h / 2 + cyLocal * S);
    draw(ctx, {
        speciesId: speciesId,
        L: L,
        t: opt.t || 0,
        phase: opt.phase || 0,
        dir: 1,
        tilt: 0,
        wag: 0.34,
        belly: 0.7,
        growth: opt.growth == null ? 100 : opt.growth,
        evo: opt.evo || 0,
        detail: true,
        glow: !!opt.glow,
        noBlink: true
    });
    ctx.restore();
}

module.exports = {
    draw: draw,
    drawThumb: drawThumb,
    LOOK: LOOK,
    STYLE: STYLE,
    SKIN: SKIN,
    styleOf: styleOf,
    PALETTE: PALETTE,
    paletteOf: function (speciesId) {
        var sp = fishLib.speciesById(speciesId);
        return PALETTE[sp.palette] || PALETTE[0];
    }
};
