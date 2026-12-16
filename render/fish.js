/* ============================================================
 * render/fish.js · 缸里游动的鱼
 *
 * 只负责「把一条鱼的数据翻译成绘制参数」，
 * 具体长什么样在 render/fishart.js（0.28.0：糖果果冻风矢量鱼，
 * 14 种体型/尾型 + 河豚鼓球/狮子鱼展鳍 + 眨眼/张嘴/撒欢/饥饿表演）。
 *
 * 动画层（纯视觉，不进存档）：
 *   · 物种游动个性：摆尾幅度/频率/波数、浮沉与侧摇（fishart.STYLE）
 *   · 转身挤压过渡、浮沉慢摇、速度越快摆得越开
 *   · 物种专属拖尾（0.24.0）：气泡 / 花瓣 / 灯晕 / 紫星 / 蓝丝带 /
 *     速度线 / 金粉 / 尾迹，缸里一眼能分出谁是谁
 *   · 吐泡泡、吃食鼓腮 + 爱心、进化阶 ≥2 飘星
 * ============================================================ */

var fishLib = require('../core/fish.js');
var art = require('./fishart.js');
var U = require('../render/util.js');

/* 转身：速度换向时不做生硬镜像（像贴纸翻面）。
 * 用 0.26 秒做一次「先压扁、再在压扁状态翻面、最后弹回」的过渡：
 * 前半段保持旧朝向并压到 38% 宽，中点换向，后半段展开到新朝向。
 * 比直接穿过 0 宽度（鱼会瞬间消失一帧）自然得多。
 *
 * 1.2.3 防抽动：抢食时鱼挤在饲料正上/下方，vx 会在 0 附近来回抖动，
 * 以前一次抖动就掉头、还立刻重启压扁过渡，视觉上就是高频抽搐。
 * 现在新方向要「持续一小段时间」才真的掉头，掉头后还有一段冷却。 */
var TURN_SEC = 0.26;
var FACE_DZ = 12;            /* vx 死区：小于它说明只是轻微晃动，不算掉头 */
var FACE_HOLD = 0.16;        /* 新方向至少持续这么久才触发掉头 */
var FACE_COOLDOWN = 0.36;    /* 两次掉头的最小间隔（> 转身过渡时长） */

function facingOf(f, t) {
    var want = f.vx > FACE_DZ ? 1 : (f.vx < -FACE_DZ ? -1 : (f._face || 1));
    if (f._face == null) {
        f._face = want;
        f._turnAt = t - TURN_SEC;
        f._faceAt = t - 1;
        f._faceWant = want;
        f._faceWantAt = t;
    }
    if (want !== f._faceWant) {
        f._faceWant = want;
        f._faceWantAt = t;
    }
    if (want !== f._face) {
        var held = t - f._faceWantAt;
        var cooled = t - f._faceAt;
        if (held >= FACE_HOLD && cooled >= FACE_COOLDOWN) {
            f._face = want;
            f._turnAt = t;
            f._faceAt = t;
        }
    }
    var k = f._turnAt == null ? 1 : (t - f._turnAt) / TURN_SEC;
    if (k >= 1) return f._face;
    if (k <= 0) return f._face;
    /* 1 → 0.50 → 1 的横向挤压（别压得太薄，否则像纸片翻面） */
    var s = 1 - 0.50 * Math.sin(Math.PI * k);
    /* 前一半还是旧朝向，过了中点才换向 */
    var sign = k < 0.5 ? -f._face : f._face;
    return sign * s;
}

/* ---- 小工具 ---- */

function frac(v) {
    return v - Math.floor(v);
}

function drawHeart(ctx, x, y, r, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(r / 6, r / 6);
    ctx.beginPath();
    ctx.moveTo(0, 4.2);
    ctx.bezierCurveTo(-7.5, -1.4, -4.6, -7.6, 0, -3.4);
    ctx.bezierCurveTo(4.6, -7.6, 7.5, -1.4, 0, 4.2);
    ctx.closePath();
    ctx.fillStyle = '#ff7b93';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
}

function drawStar4(ctx, x, y, r, alpha, color, edge) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
        var ang = -Math.PI / 2 + i * Math.PI / 4;
        var rr = i % 2 === 0 ? r : r * 0.34;
        var px = Math.cos(ang) * rr;
        var py = Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color || '#ffe27a';
    ctx.fill();
    ctx.strokeStyle = edge || 'rgba(255,170,50,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
}

function drawPetal(ctx, x, y, r, rot, alpha, color) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, r);
    ctx.bezierCurveTo(-r * 1.05, -r * 0.15, -r * 0.62, -r * 1.15, 0, -r * 0.85);
    ctx.bezierCurveTo(r * 0.62, -r * 1.15, r * 1.05, -r * 0.15, 0, r);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
}

function drawBubbleDot(ctx, x, y, r, alpha, rgb, fillA) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgba(' + rgb + ',0.95)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.2832);
    ctx.stroke();
    ctx.globalAlpha = alpha * (fillA == null ? 0.3 : fillA);
    ctx.fillStyle = 'rgba(' + rgb + ',0.9)';
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.32, r * 0.32, 0, 6.2832);
    ctx.fill();
}

function drawWarmGlow(ctx, x, y, r, rgb, k) {
    var g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    U.stop(g, 0, 'rgba(' + rgb + ',' + (0.30 * k) + ')');
    U.stop(g, 0.55, 'rgba(' + rgb + ',' + (0.12 * k) + ')');
    U.stop(g, 1, 'rgba(' + rgb + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.2832);
    ctx.fill();
}

/* ---------------- 物种专属拖尾 ----------------
 * 纯时间驱动、无状态：所有位置由 t / phase 算出，不额外存数组。
 * 画在鱼身后面，既让游动更有生气，也补足「圆胖小鱼换色」的区分度。 */
var TRAIL = {
    gold_fish: 'bubble',
    blue_zebra: 'bubbles',
    peach_koi: 'petal',
    reef_shark: 'wake',
    gold_lamp: 'lamp',
    violet: 'sparkle',
    jade: 'petalRed',
    dusk_betta: 'ribbon',
    red_arrow: 'streak',
    gold_dragon: 'ember',
    gold_koi: 'gold',
    honey_puffer: 'honey',
    moon_butterfly: 'moon',
    crimson_lion: 'flame'
};

function drawTrail(ctx, f, L, dir, bob, t, ph, speed) {
    var kind = TRAIL[f.speciesId] || 'bubble';
    /* 0.27 鱼改成矢量后整体视觉尺寸约 1.3L，拖尾跟着一起放大 */
    L = L * 1.32;
    var spd = U.clamp(speed / 120, 0, 1);
    var x = f.x;
    var y = f.y + bob;
    var i, k, p, a, bx, by, r;

    ctx.save();

    if (kind === 'bubble') {
        /* 小金鱼：身后偶尔冒两颗柔和的小泡 */
        for (i = 0; i < 2; i++) {
            p = frac(t * 0.42 + ph * 0.31 + i * 0.52);
            a = Math.sin(Math.PI * p) * 0.55;
            if (a < 0.03) continue;
            bx = x - dir * (L * 0.50 + p * L * 0.36) + Math.sin(p * 5 + ph + i * 2) * 3;
            by = y - L * 0.04 - p * L * 0.32;
            r = (1.3 + i * 0.8) * (0.7 + p * 0.5);
            drawBubbleDot(ctx, bx, by, r, a, '255,255,255', 0.35);
        }
    } else if (kind === 'bubbles') {
        /* 蓝泡泡：专属的一长串气泡，游得越快拖得越长 */
        for (i = 0; i < 4; i++) {
            p = frac(t * 0.58 + ph * 0.4 + i * 0.25);
            a = Math.sin(Math.PI * p) * 0.7 * (0.55 + spd * 0.45);
            if (a < 0.03) continue;
            bx = x - dir * (L * (0.42 + p * 0.55)) + Math.sin(p * 6 + ph + i * 1.7) * 4;
            by = y - L * 0.02 - p * L * 0.38 + Math.sin(p * 5 + i) * 2;
            r = (1.5 + (i % 2) * 1.1) * (0.65 + p * 0.6);
            drawBubbleDot(ctx, bx, by, r, a, '205,244,255', 0.5);
        }
    } else if (kind === 'petal' || kind === 'petalRed') {
        /* 桃花鲤：粉色花瓣；朱锦鲤：红白花瓣 */
        var cols = kind === 'petal'
            ? ['#ffb6c9', '#ffd3de', '#ffe7ef']
            : ['#ff8f7e', '#ffc4b0', '#ffe6da'];
        for (i = 0; i < 3; i++) {
            p = frac(t * 0.33 + ph * 0.21 + i * 0.34);
            a = Math.sin(Math.PI * p) * 0.78;
            if (a < 0.04) continue;
            bx = x - dir * (L * 0.46 + p * L * 0.58) + Math.sin(p * 5 + ph + i * 2.1) * 6;
            by = y + L * 0.06 + p * L * 0.30 + Math.cos(p * 4 + i) * 3;
            drawPetal(ctx, bx, by, 2.5 + (i % 2) * 1.0, p * 3.6 + i + ph, a, cols[i % cols.length]);
        }
    } else if (kind === 'lamp') {
        /* 金灯鱼：自带一团暖黄灯晕 + 绕行小星，像提着一盏小灯 */
        drawWarmGlow(ctx, x, y, L * 1.18, '255,214,120', 0.62 + 0.12 * Math.sin(t * 2 + ph));
        for (i = 0; i < 3; i++) {
            a = t * 1.1 + ph + i * 2.1;
            bx = x + Math.cos(a) * L * 0.58;
            by = y + Math.sin(a) * L * 0.30 - L * 0.08;
            var tw = 0.45 + 0.45 * Math.sin(t * 3.3 + i * 1.7 + ph);
            if (tw > 0.08) drawStar4(ctx, bx, by, 2.3 + tw * 2.1, tw * 0.9, '#fff3b0', 'rgba(255,170,50,0.6)');
        }
    } else if (kind === 'sparkle') {
        /* 紫罗兰：身后飘紫色小星星 */
        for (i = 0; i < 4; i++) {
            p = frac(t * 0.38 + ph * 0.27 + i * 0.25);
            a = Math.sin(Math.PI * p) * 0.8;
            if (a < 0.04) continue;
            bx = x - dir * (L * 0.35 + p * L * 0.62) + Math.sin(p * 5 + ph + i * 1.9) * L * 0.14;
            by = y - p * L * 0.32 + Math.cos(p * 4 + i) * L * 0.10;
            r = (2.0 + (i % 2) * 1.2) * (0.6 + p * 0.5);
            drawStar4(ctx, bx, by, r, a, i % 2 ? '#e6d4ff' : '#c39cf5', 'rgba(120,80,200,0.45)');
        }
    } else if (kind === 'ribbon') {
        /* 幽蓝斗鱼：两条飘动的蓝丝带拖在尾后 */
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (k = 0; k < 2; k++) {
            var baseY = y + (k ? L * 0.16 : -L * 0.10);
            var len = L * (0.62 + 0.2 * k) * (0.5 + 0.5 * spd);
            ctx.beginPath();
            var seg = 7;
            for (i = 0; i <= seg; i++) {
                var q = i / seg;
                var rx = x - dir * (L * 0.40 + q * len);
                var ry = baseY + Math.sin(t * 3.0 + ph + q * 3.8 + k * 1.9) * L * 0.09 * q +
                    (k ? 1 : -1) * q * L * 0.05;
                if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
            }
            ctx.strokeStyle = k
                ? 'rgba(160,205,255,' + (0.28 * (0.35 + spd * 0.65)) + ')'
                : 'rgba(110,165,245,' + (0.34 * (0.35 + spd * 0.65)) + ')';
            ctx.lineWidth = L * (k ? 0.045 : 0.07);
            ctx.stroke();
        }
    } else if (kind === 'streak') {
        /* 红箭鱼：爆发游速时的红色速度线 */
        ctx.lineCap = 'round';
        for (k = -1; k <= 1; k++) {
            var slen = L * (0.28 + 0.30 * spd) * (k === 0 ? 1.25 : 0.85);
            var sy = y + k * L * 0.11 + Math.sin(t * 5 + ph + k) * 1.5;
            var x0 = x - dir * L * 0.48;
            ctx.beginPath();
            ctx.moveTo(x0, sy);
            ctx.lineTo(x0 - dir * slen, sy);
            ctx.strokeStyle = 'rgba(255,150,120,' + (0.20 + spd * 0.34) + ')';
            ctx.lineWidth = (k === 0 ? 2.2 : 1.5) * Math.max(0.7, L / 60);
            ctx.stroke();
        }
    } else if (kind === 'ember') {
        /* 金龙鱼：暖金光晕 + 尾后上飘的金色火星 */
        drawWarmGlow(ctx, x, y, L * 1.1, '255,205,110', 0.42 + 0.1 * Math.sin(t * 2 + ph));
        for (i = 0; i < 4; i++) {
            p = frac(t * 0.42 + ph * 0.33 + i * 0.25);
            a = (1 - p) * 0.85;
            if (a < 0.05) continue;
            bx = x - dir * (L * (0.36 + p * 0.55)) + Math.sin(p * 6 + ph + i * 1.8) * L * 0.14;
            by = y + L * 0.10 - p * L * 0.36 + Math.cos(p * 5 + i) * L * 0.06;
            drawStar4(ctx, bx, by, 2.2 + (1 - p) * 2.0 * a, a, i % 2 ? '#ffe27a' : '#ffb347', 'rgba(200,110,20,0.5)');
        }
    } else if (kind === 'gold') {
        /* 金鲤鱼：身后飘金粉 */
        for (i = 0; i < 3; i++) {
            p = frac(t * 0.36 + ph * 0.23 + i * 0.33);
            a = Math.sin(Math.PI * p) * 0.75;
            if (a < 0.04) continue;
            bx = x - dir * (L * 0.32 + p * L * 0.58) + Math.sin(p * 5 + ph + i) * L * 0.12;
            by = y - p * L * 0.28 + Math.cos(p * 4 + i) * L * 0.08;
            drawStar4(ctx, bx, by, 2.2 + a * 2.2, a, '#ffe680', 'rgba(210,150,30,0.5)');
        }
    } else if (kind === 'honey') {
        /* 蜜糖河豚：身后拖一串甜甜的蜂蜜色小泡 */
        for (i = 0; i < 3; i++) {
            p = frac(t * 0.46 + ph * 0.29 + i * 0.33);
            a = Math.sin(Math.PI * p) * 0.62;
            if (a < 0.03) continue;
            bx = x - dir * (L * 0.40 + p * L * 0.44) + Math.sin(p * 5 + ph + i * 1.8) * L * 0.09;
            by = y - L * 0.02 - p * L * 0.30 + Math.cos(p * 4 + i) * 3;
            r = (1.6 + (i % 2) * 1.0) * (0.65 + p * 0.55);
            drawBubbleDot(ctx, bx, by, r, a, '255,224,150', 0.55);
        }
    } else if (kind === 'moon') {
        /* 月光蝶鱼：清冷的月晕 + 身后飘小月牙 */
        drawWarmGlow(ctx, x, y, L * 1.15, '190,228,255', 0.48 + 0.10 * Math.sin(t * 1.8 + ph));
        for (i = 0; i < 3; i++) {
            p = frac(t * 0.32 + ph * 0.21 + i * 0.34);
            a = Math.sin(Math.PI * p) * 0.8;
            if (a < 0.04) continue;
            bx = x - dir * (L * 0.42 + p * L * 0.60) + Math.sin(p * 5 + ph + i * 2.0) * L * 0.12;
            by = y - p * L * 0.26 + Math.cos(p * 4 + i) * L * 0.08;
            r = (2.0 + (i % 2) * 1.0) * (0.6 + p * 0.5);
            ctx.save();
            ctx.globalAlpha = a;
            ctx.fillStyle = i % 2 ? '#eef9ff' : '#bfe4ff';
            ctx.beginPath();
            ctx.arc(bx, by, r, 0.45, Math.PI * 2 - 0.45);
            ctx.arc(bx + r * 0.45, by - r * 0.05, r * 0.84, Math.PI * 2 - 0.2, 0.2, true);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
    } else if (kind === 'flame') {
        /* 赤焰狮子鱼：尾后上飘的暖橙火星，慢悠悠的华丽感 */
        drawWarmGlow(ctx, x, y, L * 1.05, '255,170,110', 0.36 + 0.10 * Math.sin(t * 1.8 + ph));
        for (i = 0; i < 3; i++) {
            p = frac(t * 0.40 + ph * 0.31 + i * 0.33);
            a = (1 - p) * 0.85;
            if (a < 0.05) continue;
            bx = x - dir * (L * 0.34 + p * L * 0.46) + Math.sin(p * 6 + ph + i * 1.6) * L * 0.11;
            by = y + L * 0.06 - p * L * 0.34 + Math.cos(p * 5 + i) * L * 0.06;
            drawStar4(ctx, bx, by, 1.8 + (1 - p) * 1.9 * a, a, i % 2 ? '#ffd27a' : '#ff9a66', 'rgba(190,70,20,0.5)');
        }
    } else {
        /* 小鲨鱼：尾后两道淡淡的水痕 */
        ctx.lineCap = 'round';
        for (k = 0; k < 2; k++) {
            p = frac(t * 0.5 + ph * 0.3 + k * 0.5);
            a = Math.sin(Math.PI * p) * 0.35;
            if (a < 0.03) continue;
            var wx = x - dir * (L * 0.5 + p * L * 0.32);
            var wy = y + (k ? L * 0.07 : -L * 0.07) + Math.sin(p * 4 + ph + k) * 2;
            ctx.strokeStyle = 'rgba(255,255,255,' + a + ')';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(wx, wy);
            ctx.lineTo(wx - dir * L * 0.16, wy);
            ctx.stroke();
        }
    }

    ctx.restore();
}

/* 吐泡泡：纯时间驱动，不存状态。 */
function drawBubbleStream(ctx, f, L, dir, bob, t, ph) {
    var cycle = 3.2 + (ph % 1) * 1.2;
    var ct = ((t + ph * 2.7) % cycle) / 1.5;
    if (ct >= 1) return;
    var mx = f.x + dir * L * 0.64;
    var my = f.y + bob - L * 0.06;
    ctx.save();
    for (var k = 0; k < 2; k++) {
        var p = ct - k * 0.16;
        if (p <= 0 || p >= 1) continue;
        var r = (1.3 + k * 0.9) * (0.7 + p * 0.7);
        var bx = mx + dir * (4 + p * 12) + Math.sin(t * 2 + k) * 1.5;
        var by = my - p * (L * 0.85) - k * 3;
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, 6.2832);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.arc(bx - r * 0.3, by - r * 0.32, r * 0.3, 0, 6.2832);
        ctx.fill();
    }
    ctx.restore();
}

/* 吃到了：几颗小爱心往上飘 */
function drawEatHearts(ctx, f, L, dir, bob, eatT) {
    if (eatT < 0) return;
    var k = eatT / 0.85;
    if (k >= 1) return;
    ctx.save();
    for (var i = 0; i < 3; i++) {
        var p = k - i * 0.12;
        if (p <= 0) continue;
        var hx = f.x + dir * L * (0.16 + i * 0.12) + Math.sin(p * 4 + i) * 4;
        var hy = f.y + bob - L * 0.5 - p * 20 - i * 4;
        drawHeart(ctx, hx, hy, 4 + p * 3, Math.max(0, (1 - p) * 0.95));
    }
    ctx.restore();
}

/* 进化阶 2/3：身边飘金色闪光 */
function drawEvoSparkles(ctx, f, L, t, ph) {
    ctx.save();
    for (var i = 0; i < 3; i++) {
        var a = t * 0.9 + ph * 1.3 + i * 2.1;
        var rad = L * (0.72 + 0.10 * Math.sin(t * 1.7 + i));
        var sx = f.x + Math.cos(a) * rad;
        var sy = f.y + Math.sin(a) * rad * 0.62;
        var tw = 0.45 + 0.45 * Math.sin(t * 3.1 + i * 1.9);
        if (tw <= 0.08) continue;
        drawStar4(ctx, sx, sy, 3.2 + tw * 2.4, tw * 0.85);
    }
    ctx.restore();
}

/* 撒欢转圈：鱼身周围绕一圈彩色小星星和泡泡，只在这 1 秒左右出现 */
function drawDanceFx(ctx, f, L, dir, bob, t, ph, dance) {
    if (dance < 0.03) return;
    var cols = ['#ffe27a', '#ff9fb6', '#9fe0ff', '#b8f2c8'];
    ctx.save();
    for (var i = 0; i < 4; i++) {
        var a = t * 5.2 + ph + i * Math.PI / 2;
        var rad = L * (0.74 + 0.10 * Math.sin(t * 3.1 + i));
        var sx = f.x + Math.cos(a) * rad * (dir >= 0 ? 1 : -1);
        var sy = f.y + bob + Math.sin(a) * rad * 0.58;
        var sc = 2.3 + 1.3 * Math.abs(Math.sin(t * 4.2 + i));
        drawStar4(ctx, sx, sy, sc, dance * 0.95, cols[i % cols.length], 'rgba(90,59,49,0.35)');
    }
    for (var k = 0; k < 2; k++) {
        var p = frac(t * 1.4 + ph + k * 0.5);
        var ba = Math.sin(Math.PI * p) * 0.55 * dance;
        if (ba < 0.03) continue;
        drawBubbleDot(ctx, f.x - dir * L * (0.2 + p * 0.3), f.y + bob - L * (0.5 + p * 0.5), 1.6 + p * 1.4, ba, '255,255,255', 0.4);
    }
    ctx.restore();
}

/* 饥饿：头顶一滴小汗珠，慢慢往下滑，提醒该喂了 */
function drawHungryDrop(ctx, f, L, dir, bob, t, ph) {
    var k = frac(t * 0.42 + ph * 0.31);
    var a = Math.sin(Math.PI * k) * 0.85;
    if (a < 0.05) return;
    var x = f.x + dir * L * 0.52;
    var y = f.y + bob - L * 0.68 + k * L * 0.16;
    var r = Math.max(2.0, L * 0.062);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.rotate(0.35);
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.7);
    ctx.bezierCurveTo(r * 1.05, -r * 0.3, r * 1.15, r * 0.55, 0, r);
    ctx.bezierCurveTo(-r * 1.15, r * 0.55, -r * 1.05, -r * 0.3, 0, -r * 1.7);
    ctx.closePath();
    ctx.fillStyle = '#bfe8ff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,59,49,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(-r * 0.28, -r * 0.1, r * 0.3, 0, 6.2832);
    ctx.fill();
    ctx.restore();
}

/* 鱼的软阴影：贴图本身是平涂的，直接叠在亮蓝水面上像贴纸。
 * 在身体正下方补两圈低透明度椭圆（外圈大而淡、内圈小而深），
 * 把鱼「压」进水里，有光影落点，游起来也不再是悬空的纸片。 */
function drawShadow(ctx, f, L, st, bob) {
    /* 0.27 矢量鱼半高约 0.5L（圆胖鱼），阴影落在肚皮正下方 */
    var w = L * 0.66 * (st.sx || 1);
    var h = Math.max(3.4, L * 0.15);
    var cx = f.x - (f._face < 0 ? -1 : 1) * L * 0.05;
    var cy = f.y + L * 0.60 * (st.sy || 1) + bob * 0.45;
    ctx.save();
    ctx.fillStyle = 'rgba(10,48,74,0.10)';
    ctx.beginPath();
    U.ellipse(ctx, cx, cy, w, h, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(10,44,68,0.09)';
    ctx.beginPath();
    U.ellipse(ctx, cx, cy, w * 0.58, h * 0.6, 0);
    ctx.fill();
    ctx.restore();
}

/* 冲刺尾流：鱼突然加速时，尾后拖出一串小水泡，速度越快越明显 */
function drawWake(ctx, f, L, dir, bob, t, ph, speed) {
    if (speed < 52) return;
    var k = Math.min(1, (speed - 52) / 45);
    var Lw = L * 1.55;
    ctx.save();
    for (var i = 0; i < 3; i++) {
        var p = frac(t * 1.8 + ph * 0.37 + i * 0.34);
        var a = Math.sin(Math.PI * p) * 0.36 * k;
        if (a < 0.03) continue;
        var wx = f.x - dir * (Lw * (0.56 + p * 0.50));
        var wy = f.y + bob + Math.sin(p * 5 + ph + i * 1.7) * Lw * 0.10;
        var r = (1.2 + i * 0.5) * (0.6 + p * 0.7);
        ctx.globalAlpha = a;
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(wx, wy, r, 0, 6.2832);
        ctx.stroke();
    }
    ctx.restore();
}

/* 鱼背上的流动水光：一点点会呼吸的湿亮高光，让平涂贴图有「水面反光」 */
function drawSheen(ctx, f, L, dir, st, bob, t, ph, tilt) {
    var sx = st.sx || 1, sy = st.sy || 1;
    var a = 0.075 + 0.035 * Math.sin(t * 1.6 + ph * 1.3);
    if (a < 0.03) return;
    ctx.save();
    ctx.translate(f.x + dir * L * 0.06 * sx, f.y + bob - L * 0.44 * sy);
    ctx.rotate(dir * (tilt || 0) - 0.26);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,252,236,' + a.toFixed(3) + ')';
    ctx.beginPath();
    U.ellipse(ctx, 0, 0, L * 0.22 * sx, Math.max(1.4, L * 0.045), 0);
    ctx.fill();
    ctx.restore();
}

function drawOne(ctx, f, t) {
    var L = fishLib.sizeOf(f);
    var speed = Math.sqrt(f.vx * f.vx + f.vy * f.vy);
    var ph = f.phase || 0;
    var st = art.styleOf(f.speciesId);
    var flip = facingOf(f, t);
    var dir = flip >= 0 ? 1 : -1;
    /* 转身中的时间进度（0→1）：给身体加一点「甩尾打弯」的过渡 */
    var tk = f._turnAt == null ? 1 : (t - f._turnAt) / TURN_SEC;
    var turnAmt = tk > 0 && tk < 1 ? Math.sin(Math.PI * tk) : 0;
    var turnSign = tk < 0.5 ? -1 : 1;

    /* 吃到了没：饱食度比上一帧明显涨了，就记一下时间（只存渲染对象上） */
    var h = f.hunger == null ? 0 : f.hunger;
    if (f._lastHunger != null && h - f._lastHunger > 2) f._eatAt = t;
    f._lastHunger = h;
    var eatT = f._eatAt == null ? -1 : t - f._eatAt;
    var chew = eatT >= 0 && eatT < 0.85 ? Math.max(0, 1 - eatT / 0.85) : 0;

    var hungry = fishLib.isHungry(f);

    /* 撒欢（0.28.0）：每 8.5~14.5 秒跳一小段 1~1.5 秒的转圈舞 —— 纯时间/相位函数。
     * 饿着的鱼没力气跳舞，原地不动。 */
    var dance = 0;
    if (!hungry) {
        var dcyc = 8.5 + (ph % 1) * 6.0;
        var du = (((t + ph * 2.9) % dcyc) + dcyc) % dcyc / dcyc;
        if (du > 0.90) dance = Math.sin((du - 0.90) / 0.10 * Math.PI);
    }
    if (dance > 1) dance = 1;

    /* 浮沉：双频叠加（一快一慢），停着也像悬在水里而不是钉住。
     * 不同物种的浮沉幅度由 st.bob 决定（鲨鱼稳、河豚/金灯更弹）。 */
    var bobAmp = Math.min(3.6, L * 0.052) * (st.bob || 1);
    var bob = (Math.sin(t * 1.55 + ph * 2.3) * 0.72 + Math.sin(t * 0.73 + ph * 1.1) * 0.28) * bobAmp;
    /* 吃食时开心地蹦一下 */
    if (chew > 0) bob += Math.sin(Math.min(1, eatT / 0.3) * Math.PI) * 3 * (st.bob || 1);

    /* 软阴影先落水，再画拖尾、吐泡、鱼身 */
    drawShadow(ctx, f, L, st, bob);
    drawWake(ctx, f, L, dir, bob, t, ph, speed);
    /* 鱼身后的特效先画：专属拖尾、进化星星、吐泡泡 */
    drawTrail(ctx, f, L, dir, bob, t, ph, speed);
    if (fishLib.evoOf(f) >= 2) drawEvoSparkles(ctx, f, L, t, ph);
    drawBubbleStream(ctx, f, L, dir, bob, t, ph);

    /* 摆尾「划水」节奏：慢悠悠巡游时轻摆，冲刺时幅度和频率一起拉满；撒欢时狂甩 */
    var stroke = 0.10 * Math.sin(t * 0.72 + ph * 2.0);
    var wag = 0.36 + Math.min(speed / 95, 1.05) + stroke * 0.8 + dance * 0.35;
    if (wag < 0.30) wag = 0.30;
    if (wag > 1.40) wag = 1.40;

    /* 冲刺强度：平时 0，突然窜出去（速度 > 74）时拉到 1，身体被水流拉长 */
    var dash = U.clamp((speed - 74) / 42, 0, 1);

    var tilt = U.clamp(f.vy / 140, -0.45, 0.45) + Math.sin(t * 1.15 + ph * 0.9) * 0.025;
    var roll = Math.sin(t * 0.86 + ph * 1.3) * 0.05 * (st.roll || 1) +
        Math.sin(t * 0.47 + ph * 0.6) * 0.018 * (st.roll || 1) +
        turnAmt * 0.13 * turnSign +
        Math.sin(t * 5.6 + ph) * 0.20 * dance;

    ctx.save();
    /* 悬停时也有一点前后轻晃；撒欢时走一个小圆圈（只改绘制位置，不干扰点击坐标） */
    var driftX = Math.sin(t * 0.55 + ph * 1.4) * L * 0.028 + Math.cos(t * 5.0 + ph) * L * 0.055 * dance;
    var danceY = Math.sin(t * 6.4 + ph) * L * 0.055 * dance;
    ctx.translate(f.x + driftX, f.y + bob + danceY);
    art.draw(ctx, {
        speciesId: f.speciesId,
        L: L,
        t: t,
        phase: ph,
        dir: dir,
        flip: flip,
        tilt: tilt,
        /* 慢摇：和摆尾、呼吸的频率错开，幅度由物种决定 */
        roll: roll,
        wag: wag,
        dash: dash,
        dance: dance,
        /* 转身时把尾巴向内侧甩一下，别像贴纸直接翻面 */
        turn: turnAmt * turnSign,
        belly: f.belly || 0,
        growth: f.growth,
        hunger: f.hunger,
        chew: chew,
        evo: fishLib.evoOf(f),
        /* 词条等级够了才发光 */
        glow: fishLib.traitSumOf(f) >= 4
    });
    ctx.restore();

    drawSheen(ctx, f, L, dir, st, bob, t, ph, tilt);

    /* 撒欢星星 / 饥饿汗珠 */
    drawDanceFx(ctx, f, L, dir, bob, t, ph, dance);
    if (hungry) drawHungryDrop(ctx, f, L, dir, bob, t, ph);

    /* 吃到东西时嘴边飘出小爱心 */
    if (eatT >= 0 && eatT < 0.85) drawEatHearts(ctx, f, L, dir, bob, eatT);
}

/* 小鱼画在前面，大鱼压后，形成层次 */
function drawAll(ctx, state) {
    /* 一次只渲染一个缸：其他缸的鱼仍在产出，但不在画面上 */
    var act = state.activeTank || 0;
    var list = [];
    for (var k = 0; k < state.fish.length; k++) {
        if ((state.fish[k].tank || 0) === act) list.push(state.fish[k]);
    }
    list.sort(function (a, b) {
        return fishLib.sizeOf(a) - fishLib.sizeOf(b);
    });
    for (var i = 0; i < list.length; i++) drawOne(ctx, list[i], state.t);
}

module.exports = {
    drawAll: drawAll,
    drawOne: drawOne,
    facingOf: facingOf,
    TRAIL: TRAIL,
    paletteOf: function (f) {
        return art.paletteOf(f.speciesId);
    },
    PALETTE: art.PALETTE
};
