/* ============================================================
 * render/fish.js · 缸里游动的鱼
 *
 * 只负责「把一条鱼的数据翻译成绘制参数」，
 * 具体长什么样在 render/fishart.js（Q 版矢量 + 卡通贴图）。
 *
 * 动画层（纯视觉，不进存档）：
 *   · 游动摆尾 / 呼吸 / 转身挤压 / 浮沉慢摇（fishart + 本文件）
 *   · 吐泡泡：每隔几秒从嘴边冒一串小气泡
 *   · 吃到了：检测饱食度上涨，触发 0.8 秒的鼓腮咀嚼 + 冒爱心
 *   · 进化阶 ≥2：身边飘金色小星星
 * ============================================================ */

var fishLib = require('../core/fish.js');
var art = require('./fishart.js');
var U = require('../render/util.js');

/* 转身：vx 换向时不要瞬间镜像（像贴纸翻面），
 * 用一个 0.2 秒的横向挤压过渡，看着才像鱼掉了个头。
 * 带一点死区，否则原地悬停时 vx 在 0 附近抖会让鱼一直翻。 */
var TURN_SEC = 0.2;

function facingOf(f, t) {
    var want = f.vx > 10 ? 1 : (f.vx < -10 ? -1 : (f._face || 1));
    if (want !== f._face) {
        f._face = want;
        f._turnAt = t;
    }
    var k = f._turnAt == null ? 1 : (t - f._turnAt) / TURN_SEC;
    if (k < 0) k = 0;
    if (k > 1) k = 1;
    var e = k * k * (3 - 2 * k);           /* smoothstep */
    return f._face * (e * 2 - 1);          /* -1 → 0 → +1 */
}

/* ---- 小特效 ---- */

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

function drawStar4(ctx, x, y, r, alpha) {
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
    ctx.fillStyle = '#ffe27a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,170,50,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
}

/* 吐泡泡：纯时间驱动，不存状态。水面附近的鱼冒得少一点 */
function drawBubbleStream(ctx, f, L, dir, bob, t, ph) {
    var cycle = 3.2 + (ph % 1) * 1.2;
    var ct = ((t + ph * 2.7) % cycle) / 1.5;
    if (ct >= 1) return;
    var mx = f.x + dir * L * 0.5;
    var my = f.y + bob - L * 0.02;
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

function drawOne(ctx, f, t) {
    var L = fishLib.sizeOf(f);
    var speed = Math.sqrt(f.vx * f.vx + f.vy * f.vy);
    var ph = f.phase || 0;
    var flip = facingOf(f, t);
    var dir = flip >= 0 ? 1 : -1;

    /* 吃到了没：饱食度比上一帧明显涨了，就记一下时间（只存渲染对象上） */
    var h = f.hunger == null ? 0 : f.hunger;
    if (f._lastHunger != null && h - f._lastHunger > 2) f._eatAt = t;
    f._lastHunger = h;
    var eatT = f._eatAt == null ? -1 : t - f._eatAt;
    var chew = eatT >= 0 && eatT < 0.85 ? Math.max(0, 1 - eatT / 0.85) : 0;

    /* 浮沉：鱼停在原地也要有一点上下漂，不然像贴纸钉在水里。
     * 只改绘制位置，不动 f.y，点击判定/喂食逻辑都不受影响。 */
    var bob = Math.sin(t * 1.55 + ph * 2.3) * Math.min(3.4, L * 0.05);
    /* 吃食时开心地蹦一下 */
    if (chew > 0) bob += Math.sin(Math.min(1, eatT / 0.3) * Math.PI) * 3;

    /* 鱼身后的特效先画：进化星星、吐泡泡 */
    if (fishLib.evoOf(f) >= 2) drawEvoSparkles(ctx, f, L, t, ph);
    drawBubbleStream(ctx, f, L, dir, bob, t, ph);

    ctx.save();
    ctx.translate(f.x, f.y + bob);
    art.draw(ctx, {
        speciesId: f.speciesId,
        L: L,
        t: t,
        phase: ph,
        dir: dir,
        flip: flip,
        tilt: U.clamp(f.vy / 130, -0.42, 0.42),
        /* 慢摇：绕着身体中心轻轻晃，和摆尾、呼吸三个频率错开 */
        roll: Math.sin(t * 0.86 + ph * 1.3) * 0.045,
        /* 游得越快摆尾越开，停住时轻轻晃 */
        wag: 0.45 + Math.min(speed / 140, 0.85),
        belly: f.belly || 0,
        growth: f.growth,
        hunger: f.hunger,
        /* 吃食咀嚼：鼓腮 + 摆动幅度变化 */
        chew: chew,
        /* 进化阶：金鲤鱼 → 金纹鲤 → 蛟 → 真龙，外形在 fishart 里按它加分 */
        evo: fishLib.evoOf(f),
        /* 词条等级够了才发光：现在每条鱼都有词条，
         * 还用「有词条就发光」等于全场都亮，等于没有提示。 */
        glow: fishLib.traitSumOf(f) >= 4
    });
    ctx.restore();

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
    paletteOf: function (f) {
        return art.paletteOf(f.speciesId);
    },
    PALETTE: art.PALETTE
};
