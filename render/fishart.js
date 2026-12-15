/* ============================================================
 * render/fishart.js · Q 版小鱼（纯矢量，无贴图）
 *
 * 换成 Q 版界面后，水彩贴图和果冻按钮放一起太「写实」，
 * 这里用贝塞尔手绘一套卡通鱼：圆胖身体、大眼、腮红、小嘴、
 * 顶光高光、心形尾鳍 —— 和 theme.js 的果冻按钮同一种语言。
 *
 * 坐标约定：+x 是鱼头方向，原点在身体中心。
 * dir = -1 时整体水平镜像，tilt 也跟着镜像（和原来贴图一致）。
 *
 * 体型差异靠 LOOK 表参数化（半长/半高/尾长/尾型/花纹），
 * 九个物种共用一套画法，只改比例，包体几乎不增。
 * ============================================================ */

var U = require('./util.js');
var platform = require('../platform.js');
var fishLib = require('../core/fish.js');
var sprite = require('./sprite.js');
var artAssets = require('./art-assets.js');

/* 9 套和风配色：[主色, 暗部色]，索引对应 config/species.js 的 palette。
 * 阴阳师方向：锦鲤红白、黄金、墨、绯、紫藤、青瓷 —— 形体仍是 Q 版。 */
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

/* ---------------- 物种外形/游动个性表（0.24.0） ----------------
 * 贴图鱼里有好几条是同一套圆胖模板换色，尺寸也只差几个像素，
 * 在缸里一眼分不清谁是谁。这里给每个物种一组视觉参数（只影响观感，
 * 不改 sizeOf / 卖价 / 鱼位）：
 *   scale       贴图框整体缩放
 *   sx, sy      横向拉长 / 纵向拉高（梭形 vs 圆胖 vs 飘逸）
 *   wag         摆尾角幅度倍率
 *   freq        摆尾频率倍率
 *   wave        从头到尾的波数（越大身体越像一条扭动的丝带）
 *   bob / roll  浮沉、侧摇倍率（fish.js 读）
 * 配合 fish.js 的专属拖尾（气泡/花瓣/光晕/丝带/速度线/金粉），
 * 每条鱼既有不同的轮廓，也有不同的「游法」。 */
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

/* ---------------- 卡通贴图（AI 素材） ----------------
 * 每个物种一张 192px 透明 PNG，画的时候等比缩到 1.9L 的方框里。
 * 素材朝左，而 +x 是鱼头方向，所以画之前先水平翻一次；
 * 外层 ctx.scale(dir) 再决定实际朝向。
 * 图片没解码完（或 Node 测试环境）返回 false，继续走矢量画法。
 */
var FISH_SPRITE = {
    gold_fish: 'fish_gold_fish',
    blue_zebra: 'fish_blue_zebra',
    peach_koi: 'fish_peach_koi',
    reef_shark: 'fish_reef_shark',
    gold_lamp: 'fish_gold_lamp',
    violet: 'fish_violet',
    jade: 'fish_jade',
    dusk_betta: 'fish_dusk_betta',
    red_arrow: 'fish_red_arrow',
    gold_dragon: 'fish_gold_dragon',
    gold_koi: 'fish_gold_koi'
};

var spriteCache = {};

function spriteRecord(name) {
    var rec = spriteCache[name];
    if (rec) return rec;
    var img = platform.createImage();
    if (!img) {
        spriteCache[name] = { fail: true };
        return spriteCache[name];
    }
    img.src = artAssets.get(name);
    rec = spriteCache[name] = { img: img, styled: {} };
    return rec;
}

function spriteReady(img) {
    return !!(img && (img.naturalWidth || img.width) > 0);
}

/* 贴图预处理（每个物种只做一次，缓存在 rec 上）：
 *   · tint   进化体染色（半透明金）
 *   · 体积光 顶部暖光 → 底部水色暗部，再叠一团左上柔光；
 *            平涂贴图被水色和光影包一层，不会再像硬邦邦的纸片。
 * 离屏画布不可用时退回原图（Node 测试/老机型）。 */
function spriteStyled(rec, tint) {
    var key = tint || '_plain';
    if (rec.styled && rec.styled[key]) return rec.styled[key];
    if (!rec.styled) rec.styled = {};
    var w = rec.img.naturalWidth || rec.img.width;
    var h = rec.img.naturalHeight || rec.img.height;
    var cv = platform.createOffscreenCanvas(w, h);
    var c = cv && cv.getContext ? cv.getContext('2d') : null;
    if (!c) return rec.img;
    c.drawImage(rec.img, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    if (tint) {
        c.fillStyle = tint;
        c.fillRect(0, 0, w, h);
    }
    var g = c.createLinearGradient(0, 0, 0, h);
    U.stop(g, 0, 'rgba(255,246,214,0.16)');
    U.stop(g, 0.42, 'rgba(255,255,255,0)');
    U.stop(g, 0.72, 'rgba(36,116,148,0.06)');
    U.stop(g, 1, 'rgba(14,64,98,0.22)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    var rg = c.createRadialGradient(w * 0.42, h * 0.20, 1, w * 0.42, h * 0.20, w * 0.40);
    U.stop(rg, 0, 'rgba(255,250,230,0.18)');
    U.stop(rg, 1, 'rgba(255,250,230,0)');
    c.fillStyle = rg;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'source-over';
    rec.styled[key] = cv;
    return cv;
}

/* ---------------- 贴图游动：沿脊柱的连续弯曲（0.26.0） ----------------
 * 0.22 把贴图切成竖片、每片只做上下平移，像一排被拨动的百叶窗；
 * 0.24 改成每片绕尾部枢轴各自旋转，片与片之间会张开楔形缝、
 * 整条鱼像被掰弯的纸偶——「纸片感」的主要来源。
 *
 * 现在让整条贴图沿一条「脊柱曲线」变形：
 *   y(u, t) = A × u^1.55 × [sin(φ) + 0.26 sin(2φ + 0.5)]
 *   φ = wt - u × wave
 * u=0 是鱼头（不动），u=1 是尾尖（摆幅最大），相位从头往尾推，
 * 每片只沿 y 平移固定宽度的一列、相邻列大幅重叠 —— 没有旋转、
 * 没有楔形缝，身体是一条连贯的 S 形曲线，尾巴有真实的跟随滞后。 */
function drawSpriteWave(ctx, img, box, o, t, ph, st, slices) {
    var iw = img.naturalWidth || img.width;
    var ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;

    st = st || STYLE.gold_fish;
    var n = slices || (box > 92 ? 30 : 22);
    var sw = iw / n;
    var w = box / n;
    var wag = o.wag == null ? 0.8 : o.wag;

    /* 摆尾频率：游得越快、尾巴越大的鱼摆得越开 */
    var wt = t * (4.6 + wag * 3.2) * (st.freq || 1) + ph;
    var waveLen = st.wave || 3.2;

    /* 尾尖最大摆幅（以体长 box 为基准） */
    var amp = box * (0.045 + 0.085 * Math.min(1.35, wag)) * (st.wag || 1);
    if (amp > box * 0.16) amp = box * 0.16;
    var p = 1.9;
    /* 转身 C 形打弯：尾巴先往内侧甩一下再回正，过渡不再像硬翻纸片 */
    var turnBend = (o.turn || 0) * box * 0.13;

    /* 整条鱼的水中起伏 + 左右轻晃（不是只有尾巴动） */
    var baseAmp = box * 0.06 * (0.5 + wag * 0.5) * (st.bob || 1);
    var bodyBob = Math.sin(wt * 0.42 + ph * 0.7) * baseAmp * 0.42;
    var swayX = Math.sin(wt - 0.6) * box * 0.009 * (0.45 + wag * 0.55);

    /* 吃食：向前一冲，身体随咀嚼节奏前后涌 */
    var chew = o.chew || 0;
    var surge = chew ? Math.sin(wt * 2.1) * box * 0.022 * chew : 0;

    for (var i = 0; i < n; i++) {
        var u = (i + 0.5) / n;
        var phi = wt - u * waveLen;
        var wave = Math.sin(phi) + 0.26 * Math.sin(2 * phi + 0.5);
        var y = amp * Math.pow(u, p) * wave + turnBend * Math.pow(u, 2.0);

        var dx0 = swayX + surge * (1 - u * 0.35);
        /* 素材朝左（source 左 = 鱼头）：外层 ctx.scale(-1,1) 之后，
         * ctx 坐标 -box/2 是头、+box/2 是尾。每片按原顺序排开，
         * 列间重叠 0.55 列宽度，弯曲时不会露出透明细缝。
         * 只做竖向位移、不逐片旋转：塞满重叠后轮廓是一条连续曲线，
         * 不会像纸偶关节那样出现锯齿和楔形缝。 */
        var cx = -box / 2 + (i + 0.5) * w + dx0;
        var ov = w * 0.55 + 0.8;
        ctx.drawImage(img, i * sw, 0, sw, ih,
            cx - w / 2 - ov / 2, -box / 2 + bodyBob + y, w + ov, box);
    }
}

function drawSpriteFish(ctx, sp, L, o, evo, t, ph) {
    var name = FISH_SPRITE[sp.id];
    if (!name) return false;
    var st = styleOf(sp.id);
    /* 化龙之后直接换成金龙鱼那张，一眼看出阶数 */
    if (evo >= 3) {
        name = 'fish_gold_dragon';
        st = STYLE.gold_dragon;
    }

    var rec = spriteRecord(name);
    if (!rec || rec.fail || !spriteReady(rec.img)) return false;

    var img = rec.img;
    if (evo > 0 && evo < 3) {
        img = spriteStyled(rec, 'rgba(255,214,110,0.12)');
    } else {
        img = spriteStyled(rec, '');
    }

    var box = Math.round(L * 1.9 * (st.scale || 1));

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    /* 呼吸：横向微微鼓一点、纵向压一点，和摆尾错开频率 */
    var br = Math.sin(t * 2.1 + ph * 1.7) * 0.018;
    /* 吃到了：短促地一口一口鼓腮 */
    var chew = o.chew || 0;
    var chewPulse = chew ? Math.sin(t * 19 + ph) * 0.06 * chew : 0;
    /* 划水伸缩：尾巴发力时身体沿游向轻轻拉长，和摆尾同频 */
    var wag0 = o.wag == null ? 0.8 : o.wag;
    var wt0 = t * (4.6 + wag0 * 3.2) * (st.freq || 1) + ph;
    var swim = Math.sin(wt0 - 0.5) * 0.036;
    /* 物种比例：梭形鱼拉长压扁、圆胖鱼收窄拔高 */
    ctx.scale((1 + br + chewPulse) * (st.sx || 1) * (1 + swim),
        (1 - br * 0.8 + chewPulse * 0.6) * (st.sy || 1) * (1 - swim * 0.55));
    /* 素材朝左 → 翻到 +x（鱼头方向） */
    ctx.scale(-1, 1);
    drawSpriteWave(ctx, img, box, o, t, ph, st);
    ctx.restore();
    return true;
}

/* 每个物种的外形参数
 *   a/b    半长、半高（相对体型基准 L 的倍率）
 *   len    尾鳍长度系数
 *   spread 尾鳍张开度
 *   notch  尾鳍凹口深度（0 = 平尾，0.5 = 燕尾）
 *   pat    花纹：null / 'spot' / 'stripe'
 *   barbel 龙须
 */
var LOOK = {
    gold_fish: { a: 0.46, b: 0.40, len: 0.58, spread: 1.00, notch: 0.46, pat: null },
    blue_zebra: { a: 0.46, b: 0.40, len: 0.60, spread: 1.04, notch: 0.46, pat: 'stripe' },
    peach_koi: { a: 0.50, b: 0.36, len: 0.56, spread: 0.96, notch: 0.44, pat: 'spot' },
    gold_lamp: { a: 0.44, b: 0.43, len: 0.56, spread: 1.00, notch: 0.46, pat: null },
    violet: { a: 0.46, b: 0.41, len: 0.58, spread: 1.00, notch: 0.46, pat: null },
    jade: { a: 0.50, b: 0.37, len: 0.58, spread: 1.00, notch: 0.46, pat: 'spot' },
    dusk_betta: { a: 0.44, b: 0.44, len: 0.95, spread: 1.24, notch: 0.52, pat: null },
    red_arrow: { a: 0.54, b: 0.31, len: 0.64, spread: 0.76, notch: 0.30, pat: null },
    gold_dragon: { a: 0.56, b: 0.33, len: 0.92, spread: 1.10, notch: 0.50, pat: 'stripe', barbel: true },
    /* 金鲤鱼 / 蛟 / 真龙共用一套外形：圆胖鲤身 + 龙须 + 金鳞，
     * 进化阶（evo）只加角、加体型、把颜色往赤金推，不换模型。 */
    gold_koi: { a: 0.50, b: 0.38, len: 0.72, spread: 1.02, notch: 0.46, pat: 'stripe', barbel: true },
    reef_shark: { a: 0.60, b: 0.31, len: 0.62, spread: 0.86, notch: 0.60, pat: null, shark: true }
};

var EYE_INK = '#3a2418';
var CREAM = '#fffdf3';

/* ---------------- 颜色小工具 ---------------- */

function rgbOf(hex) {
    var s = hex.replace('#', '');
    if (hex.indexOf('rgb') === 0) {
        var m = hex.match(/\d+/g) || [0, 0, 0];
        return [Number(m[0]) || 0, Number(m[1]) || 0, Number(m[2]) || 0];
    }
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

/* 描边色：往深墨压暗，比纯黑柔和，和和风界面描边同一族 */
function inkOf(c) {
    return mix(c, '#1a1526', 0.66);
}

/* ---------------- 形状 ---------------- */

/* 蛋形鱼身：头在 +x，吻部竖直相切成圆头，尾根收成一小段竖面（被尾鳍盖住） */
function bodyPath(ctx, a, b) {
    ctx.beginPath();
    ctx.moveTo(a, 0);
    ctx.bezierCurveTo(a * 1.00, -b * 0.36, a * 0.84, -b * 0.88, a * 0.28, -b * 1.02);
    ctx.bezierCurveTo(-a * 0.26, -b * 1.02, -a * 0.76, -b * 0.52, -a * 0.86, -b * 0.08);
    ctx.lineTo(-a * 0.86, b * 0.08);
    ctx.bezierCurveTo(-a * 0.76, b * 0.52, -a * 0.26, b * 1.02, a * 0.28, b * 1.02);
    ctx.bezierCurveTo(a * 0.84, b * 0.88, a * 1.00, b * 0.36, a, 0);
    ctx.closePath();
}

/* 尾鳍：心形/燕尾，根深尖浅，叶尖随 wag 上下摆 */
function drawTail(ctx, a, b, lk, wag, c2, ink) {
    var len = lk.len;
    var sp = lk.spread;
    var x0 = -a * 0.50;
    var xTip = -a * (1 + len);
    var yTip = b * sp;
    var xN = -a * (1 + len * lk.notch);
    var w = wag;

    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.bezierCurveTo(-a * 0.92, -b * 0.50 + w * 0.30, -a * (1 + len * 0.55), -yTip * 0.80 + w * 0.75, xTip + w * 0.45, -yTip + w);
    ctx.bezierCurveTo(xN + a * 0.10, -yTip * 0.52 + w * 0.70, xN + a * 0.14, -yTip * 0.18 + w * 0.45, xN, w * 0.30);
    ctx.bezierCurveTo(xN + a * 0.14, yTip * 0.18 + w * 0.45, xN + a * 0.10, yTip * 0.52 + w * 0.70, xTip + w * 0.45, yTip + w);
    ctx.bezierCurveTo(-a * (1 + len * 0.55), yTip * 0.80 + w * 0.75, -a * 0.92, b * 0.50 + w * 0.30, x0, 0);
    ctx.closePath();

    var tg = ctx.createLinearGradient(-a * 0.5, 0, xTip, 0);
    U.stop(tg, 0, c2);
    U.stop(tg, 0.5, mix(c2, '#ffffff', 0.20));
    U.stop(tg, 1, mix(c2, '#ffffff', 0.46));
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.4, a * 0.10);
    ctx.lineJoin = 'round';
    ctx.stroke();
}

/* 背鳍：矮而宽的圆扇形，长在背线中后段 */
function drawDorsal(ctx, a, b, wag, fill, ink) {
    ctx.beginPath();
    ctx.moveTo(-a * 0.02, -b * 0.99);
    ctx.bezierCurveTo(-a * 0.14, -b * 1.42 + wag * 0.2, -a * 0.42, -b * 1.36 + wag * 0.2, -a * 0.56, -b * 0.84);
    ctx.quadraticCurveTo(-a * 0.28, -b * 0.94, -a * 0.02, -b * 0.99);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.3, a * 0.075);
    ctx.lineJoin = 'round';
    ctx.stroke();
}

/* ---- 鲨鱼的三个特征件：新月尾、尖背鳍、胸鳍 ----
 * 都在小鱼尺寸（L≈40）下画的，宁可形状夸张也别堆细节。 */
function drawSharkTail(ctx, a, b, lk, wag, c2, ink) {
    var x0 = -a * 0.48;
    var xt = -a * (1 + lk.len);
    var xn = -a * (1 + lk.len * 0.34);
    var top = -b * 1.62 + wag;
    var bot = b * 1.12 + wag * 0.7;

    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.quadraticCurveTo(-a * 0.90, -b * 0.52, xt, top);
    ctx.quadraticCurveTo(xn + a * 0.08, -b * 0.20 + wag * 0.25, xn, wag * 0.12);
    ctx.quadraticCurveTo(xn + a * 0.06, b * 0.38 + wag * 0.25, xt * 0.93, bot);
    ctx.quadraticCurveTo(-a * 0.90, b * 0.48, x0, 0);
    ctx.closePath();

    var g = ctx.createLinearGradient(x0, 0, xt, 0);
    U.stop(g, 0, c2);
    U.stop(g, 1, mix(c2, '#ffffff', 0.26));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.4, a * 0.085);
    ctx.lineJoin = 'round';
    ctx.stroke();
}

function drawSharkDorsal(ctx, a, b, wag, fill, ink) {
    ctx.beginPath();
    ctx.moveTo(-a * 0.04, -b * 0.96);
    ctx.quadraticCurveTo(-a * 0.16, -b * 1.50 + wag * 0.16,
        -a * 0.42, -b * 1.92 + wag * 0.12);
    ctx.lineTo(-a * 0.60, -b * 0.86);
    ctx.quadraticCurveTo(-a * 0.32, -b * 0.96, -a * 0.04, -b * 0.96);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.3, a * 0.07);
    ctx.lineJoin = 'round';
    ctx.stroke();
}

function drawSharkPectoral(ctx, a, b, wag, fill, ink) {
    ctx.beginPath();
    ctx.moveTo(a * 0.12, b * 0.30);
    ctx.lineTo(-a * 0.38, b * 1.46 + wag * 0.16);
    ctx.lineTo(-a * 0.12, b * 0.36);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, a * 0.065);
    ctx.lineJoin = 'round';
    ctx.stroke();
}

/* 词条鱼身后的金色光晕 */
function traitGlow(ctx, a) {
    var r = a * 1.75;
    var g = ctx.createRadialGradient(0, 0, a * 0.15, 0, 0, r);
    U.stop(g, 0, 'rgba(255,226,122,0.34)');
    U.stop(g, 0.55, 'rgba(255,214,106,0.15)');
    U.stop(g, 1, 'rgba(255,214,106,0)');
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 6.2832);
    ctx.fillStyle = g;
    ctx.fill();
}

/* ---------------- 主绘制 ---------------- */

/**
 * opt:
 *   speciesId  物种 id
 *   L          体型基准（约等于鱼苗到成鱼的 38~68）
 *   t          全局时间（秒）
 *   phase      个体相位，避免整缸同步摆尾
 *   dir        1 朝右 / -1 朝左
 *   tilt       俯仰（弧度）
 *   wag        摆尾幅度 0~1.2
 *   belly      饱腹 0~1，越饱肚子越白
 *   growth     成长 0~100，越小眼睛越大
 *   hunger     饱食度，低于 20 显得没精神
 *   glow       词条光晕
 */
function draw(ctx, o) {
    var sp = fishLib.speciesById(o.speciesId);
    var lk = LOOK[sp.id] || LOOK.gold_fish;
    var pair = PALETTE[sp.palette] || PALETTE[0];
    /* 进化阶（M14）：1 金纹 / 2 蛟 / 3 真龙。只有带 evo 配置的鱼种会读到 >0。
     * 越往上金越赤，角越长，龙须越显眼。必须在调色之前算出来，
     * 否则下面的 c1/c2 读到的还是 undefined（var 提升），化龙的赤金根本不上色。 */
    var evo = Math.max(0, Math.min(3, Math.floor(o.evo || 0)));

    var c1 = pair[0];
    var c2 = pair[1];
    if (evo > 0) {
        c1 = mix(c1, '#ffe8a6', evo * 0.10);
        c2 = mix(c2, '#a04a12', evo * 0.07);
    }
    var ink = inkOf(c2);

    var L = o.L || 44;
    var a = L * lk.a;
    var b = L * lk.b;
    var t = o.t || 0;
    var ph = o.phase || 0;
    var belly = U.clamp(o.belly == null ? 0.35 : o.belly, 0, 1);
    var growth = o.growth == null ? 100 : o.growth;
    var hungry = o.hunger != null && o.hunger < 20;

    /* 摆尾：幅度小一点，太快像抽筋 */
    var amp = (o.wag == null ? 0.55 : o.wag);
    var wag = Math.sin(t * 7.2 + ph) * b * 0.42 * amp;

    /* 鱼苗眼睛占比更大，更萌 */
    var eyeK = 1.16 - growth * 0.0016;

    ctx.save();
    ctx.globalAlpha = hungry ? 0.78 : 1;
    ctx.rotate((o.dir || 1) * ((o.tilt || 0) + (o.roll || 0)));
    /* flip 是「转身动画」的横向缩放（+1 → 0 → -1），
     * 没传的时候就直接用 dir 镜像 */
    ctx.scale(o.flip != null ? o.flip : (o.dir || 1), 1);

    if (o.glow) traitGlow(ctx, a);
    /* 化龙之后自带一层金雾，不用词条也能一眼认出来 */
    if (evo >= 3) {
        var dg = ctx.createRadialGradient(0, 0, a * 0.5, 0, 0, a * 1.9);
        U.stop(dg, 0, 'rgba(255,222,140,0.26)');
        U.stop(dg, 1, 'rgba(255,222,140,0)');
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(0, 0, a * 1.9, 0, 6.2832);
        ctx.fill();
    }

    /* 贴图就绪时直接用卡通素材；否则继续下面的矢量画法 */
    if (drawSpriteFish(ctx, sp, L, o, evo, t, ph)) {
        ctx.restore();
        return;
    }

    /* 1. 尾鳍 / 胸鳍 / 背鳍：都压在身体下面 */
    if (lk.shark) {
        drawSharkTail(ctx, a, b, lk, wag, c2, ink);
        drawSharkPectoral(ctx, a, b, wag, mix(c2, '#ffffff', 0.06), ink);
        drawSharkDorsal(ctx, a, b, wag, mix(c2, '#ffffff', 0.12), ink);
    } else {
        drawTail(ctx, a, b, lk, wag, c2, ink);
        drawDorsal(ctx, a, b, wag, mix(c2, '#ffffff', 0.12), ink);
    }

    /* 3. 身体 */
    var bg = ctx.createLinearGradient(0, -b * 1.12, 0, b * 1.12);
    U.stop(bg, 0, mix(c1, '#ffffff', 0.30));
    U.stop(bg, 0.46, c1);
    U.stop(bg, 1, c2);
    bodyPath(ctx, a, b);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = Math.max(1.8, L * 0.048);
    ctx.strokeStyle = ink;
    ctx.lineJoin = 'round';
    ctx.stroke();

    /* 4. 肚子、高光、花纹：裁在身体里画，不会溢出轮廓 */
    ctx.save();
    bodyPath(ctx, a, b);
    ctx.clip();

    /* 奶白肚皮 */
    ctx.globalAlpha = 0.34 + belly * 0.40;
    ctx.fillStyle = CREAM;
    ctx.beginPath();
    U.ellipse(ctx, a * 0.12, b * 0.68, a * 0.72, b * 0.44, 0);
    ctx.fill();
    ctx.globalAlpha = 1;

    /* 鱼苗在缸里只有 40px 上下，花纹和高光点看不出来，按体型砍掉省绘制量 */
    var detail = o.detail == null ? L >= 46 : o.detail;

    /* 顶部果冻高光 */
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.beginPath();
    U.ellipse(ctx, a * 0.12, -b * 0.62, a * 0.32, b * 0.18, -0.22);
    ctx.fill();
    if (detail) {
        ctx.fillStyle = 'rgba(255,255,255,0.30)';
        ctx.beginPath();
        U.ellipse(ctx, -a * 0.40, -b * 0.26, a * 0.13, b * 0.09, -0.5);
        ctx.fill();
    }

    /* 花纹 */
    if (detail && lk.pat === 'spot') {
        ctx.fillStyle = U.hexA(mix(c2, '#ffffff', 0.45), 0.62);
        var spots = [
            [a * 0.02, -b * 0.42, b * 0.21],
            [-a * 0.30, -b * 0.08, b * 0.17],
            [-a * 0.54, b * 0.30, b * 0.14]
        ];
        for (var i = 0; i < spots.length; i++) {
            ctx.beginPath();
            U.ellipse(ctx, spots[i][0], spots[i][1], spots[i][2], spots[i][2] * 0.82, 0);
            ctx.fill();
        }
    } else if (detail && lk.pat === 'stripe') {
        ctx.fillStyle = U.hexA(mix(c2, '#ffffff', 0.30), 0.34);
        for (var j = 0; j < 3; j++) {
            ctx.beginPath();
            U.ellipse(ctx, a * (0.10 - j * 0.26), 0, a * 0.05, b * 0.74, -0.10);
            ctx.fill();
        }
    }

    ctx.restore();

    /* 5. 留白：不再画鳃盖/胸鳍。
     * 试过鳃盖弧和胸鳍扇形，在这个体型下都会读成「裂口」或「口水泡」，
     * 眼睛 + 小嘴 + 腮红 + 背鳍的信息量已经够，干净反而更像 Q 版。 */

    /* 6. 腮红 */
    ctx.fillStyle = 'rgba(255,138,150,0.38)';
    ctx.beginPath();
    U.ellipse(ctx, a * 0.28, b * 0.32, a * 0.17, b * 0.11, -0.16);
    ctx.fill();

    /* 7. 眼睛：大眼白 + 大瞳 + 两点高光 */
    var ex = a * 0.40;
    var ey = -b * 0.24;
    var rb = b * 0.37 * eyeK;
    var pr = rb * (hungry ? 0.44 : 0.56);

    ctx.beginPath();
    ctx.arc(ex, ey, rb, 0, 6.2832);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = U.hexA(ink, 0.55);
    ctx.lineWidth = Math.max(1, L * 0.03);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(ex + rb * 0.18, ey + rb * 0.06, pr, 0, 6.2832);
    ctx.fillStyle = EYE_INK;
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex + rb * 0.02, ey - rb * 0.14, pr * 0.42, 0, 6.2832);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + rb * 0.40, ey + rb * 0.26, pr * 0.20, 0, 6.2832);
    ctx.fill();

    /* 8. 小嘴 */
    ctx.beginPath();
    ctx.moveTo(a * 0.74, b * 0.06);
    ctx.quadraticCurveTo(a * 0.84, b * 0.26, a * 0.96, b * 0.03);
    ctx.strokeStyle = U.hexA(ink, 0.80);
    ctx.lineWidth = Math.max(1.2, L * 0.036);
    ctx.lineCap = 'round';
    ctx.stroke();

    /* 鲨鱼的小尖牙：只有大图才画，缸里那点尺寸画了也是糊的 */
    if (lk.shark && detail) {
        ctx.fillStyle = 'rgba(255,255,255,0.94)';
        for (var ti = 0; ti < 3; ti++) {
            var tx = a * (0.76 + ti * 0.065);
            ctx.beginPath();
            ctx.moveTo(tx, b * 0.10);
            ctx.lineTo(tx + a * 0.032, b * 0.23);
            ctx.lineTo(tx + a * 0.064, b * 0.10);
            ctx.closePath();
            ctx.fill();
        }
    }

    /* 8.5 龙角（evo ≥ 2 才有）：从头顶往后上方翘，真龙最长 */
    if (evo >= 2) {
        /* 角要「长出身体」才像龙：起点贴在头顶偏后，往后上方挑，
         * 真龙（evo 3）再长一截并多一根小分叉。 */
        var hornH = b * (0.95 + (evo - 2) * 0.62);
        var hornW = Math.max(2.6, a * (evo >= 3 ? 0.155 : 0.125));
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (var hs = -1; hs <= 1; hs += 2) {
            /* 头朝右，角往后上方掠 —— 竖直的角读成「天线」，后掠才像龙 */
            /* 前角短、后角长，错落开才不像一对兔耳 */
            var hh = hornH * (hs > 0 ? 0.74 : 1);
            var bx = a * 0.20 + hs * a * 0.17;
            var by0 = -b * 0.93;
            var tx = bx - a * 0.40;
            var ty = by0 - hh;

            ctx.beginPath();
            ctx.moveTo(bx, by0);
            ctx.quadraticCurveTo(
                bx + a * 0.05, by0 - hh * 0.58,
                tx, ty
            );
            ctx.strokeStyle = evo >= 3 ? '#f7d97e' : '#e8c26c';
            ctx.lineWidth = hornW;
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,250,228,0.78)';
            ctx.lineWidth = Math.max(1, hornW * 0.34);
            ctx.stroke();

            /* 试过给真龙加分叉，在小尺寸下会和主枝交叉成「一堆芦苇」，
             * 所以改用「更粗更长的角 + 金光」来区分阶数，干净得多。 */
        }
        ctx.restore();
    }

    /* 9. 龙须 */
    if (lk.barbel) {
        ctx.strokeStyle = U.hexA(ink, evo > 0 ? 0.78 : 0.55);
        ctx.lineWidth = Math.max(1, L * (evo > 0 ? 0.032 : 0.022));
        ctx.beginPath();
        ctx.moveTo(a * 0.94, -b * 0.04);
        ctx.quadraticCurveTo(a * 1.26, b * 0.20, a * 1.16, b * 0.70);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(a * 0.90, b * 0.16);
        ctx.quadraticCurveTo(a * 1.14, b * 0.42, a * 1.00, b * 0.86);
        ctx.stroke();
    }

    ctx.restore();
}

/* 缩略图专用的贴图路径：按图片自身比例塞进外框。
 * 不能沿用 drawSpriteFish 的 1.9×L —— 那是给缸里游动的鱼调的，
 * 放到 58px 的格子里会比外框大一半，压到旁边的文字上。 */
function drawSpriteThumb(ctx, sp, x, y, w, h, evo, opt) {
    var name = FISH_SPRITE[sp.id];
    if (!name) return false;
    if (evo >= 3) name = 'fish_gold_dragon';

    var rec = spriteRecord(name);
    if (!rec || rec.fail || !spriteReady(rec.img)) return false;

    var img = spriteStyled(rec, '');
    var iw = img.naturalWidth || img.width;
    var ih = img.naturalHeight || img.height;
    var s = Math.min(w / iw, h / ih);
    var dw = iw * s;
    var dh = ih * s;

    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    /* 素材朝左，缩略图也和缸里一样翻到朝右 */
    ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = true;
    /* 有 t 就让它也摆尾：商店卡片、图鉴、仓库里的鱼不再是死图 */
    if (opt && opt.t != null && Math.max(dw, dh) >= 30) {
        var box = Math.max(dw, dh);
        var tst = evo >= 3 ? STYLE.gold_dragon : styleOf(sp.id);
        drawSpriteWave(ctx, img, box, { wag: 0.55 }, opt.t, opt.phase || 0, tst, 14);
    } else {
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    }
    ctx.restore();
    return true;
}

/* 商店卡片里画一条静止的展示鱼：自动缩放到外框内并居中 */
function drawThumb(ctx, speciesId, x, y, w, h, opt) {
    opt = opt || {};
    var sp = fishLib.speciesById(speciesId);
    var lk = LOOK[sp.id] || LOOK.gold_fish;

    /* 有卡通贴图就直接用（格子、图鉴、头像都走这条），
     * 没有就退回下面的矢量画法 */
    if (drawSpriteThumb(ctx, sp, x, y, w, h, opt.evo || 0, opt)) return;

    /* 整鱼包围盒：头到 +a，尾到 -a*(1+len) */
    var half = lk.a * (2 + lk.len);
    var L = Math.min(w / half, h / (lk.b * 2.5));
    /* 尾巴比身体长，重心不在原点：整体右移 tail/2 才真的居中 */
    var shift = L * lk.a * lk.len * 0.5;
    ctx.save();
    ctx.translate(x + w * 0.5 + shift, y + h * 0.5);
    draw(ctx, {
        speciesId: speciesId,
        L: L,
        t: opt.t || 0,
        phase: opt.phase || 0,
        dir: 1,
        tilt: 0,
        wag: 0.25,
        belly: 0.7,
        growth: opt.growth == null ? 100 : opt.growth,
        /* 仓库 / 繁育 / 图鉴里的缩略图也要能看出进化阶，否则真龙在格子里
         * 和金鲤鱼长得一模一样 */
        evo: opt.evo || 0,
        detail: true,
        glow: !!opt.glow
    });
    ctx.restore();
}

module.exports = {
    draw: draw,
    drawThumb: drawThumb,
    LOOK: LOOK,
    STYLE: STYLE,
    styleOf: styleOf,
    PALETTE: PALETTE,
    paletteOf: function (speciesId) {
        var sp = fishLib.speciesById(speciesId);
        return PALETTE[sp.palette] || PALETTE[0];
    }
};
