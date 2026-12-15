/* ============================================================
 * render/scene.js · 水下场景绘制
 *
 * 只读 state，不修改任何游戏数据（气泡/食物/飘字的位置
 * 在逻辑层更新，这里只负责画）。
 * ============================================================ */

var C = require('./canvas.js');
var U = require('./util.js');
var fishRender = require('./fish.js');
var sprite = require('./sprite.js');

var W = C.W;
var WW = C.WORLD_W;      /* 鱼缸横向世界宽（0.24.0：屏幕的 3 倍） */
var H = C.H;
var ground = C.ground;
var TOP = C.TANK_TOP;
var BOT = C.TANK_BOTTOM;

/* 水面贴着缸盖下沿，不再从屏幕顶端 0 开始 */
function drawSurface(ctx, t) {
    var h = 30;
    var g = ctx.createLinearGradient(0, TOP, 0, TOP + h * 1.9);
    U.stop(g, 0, 'rgba(255,255,255,0.34)');
    U.stop(g, 0.45, 'rgba(255,255,255,0.13)');
    U.stop(g, 1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, TOP - 2);
    ctx.lineTo(WW, TOP - 2);
    ctx.lineTo(WW, TOP + h);
    for (var x = WW; x >= 0; x -= 16) {
        ctx.lineTo(x, TOP + h + Math.sin(x * 0.021 + t * 1.7) * 4.5 + Math.sin(x * 0.047 - t * 1.15) * 2.4);
    }
    ctx.closePath();
    ctx.fill();

    /* 波峰那条亮线：没有它，水像是直接糊在缸盖上 */
    ctx.save();
    ctx.beginPath();
    for (var x2 = 0; x2 <= WW; x2 += 12) {
        var y2 = TOP + h + Math.sin(x2 * 0.021 + t * 1.7) * 4.5 + Math.sin(x2 * 0.047 - t * 1.15) * 2.4;
        if (x2 === 0) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    for (var i = 0; i < 9; i++) {
        var y = TOP + 5 + i * 3.4;
        var x0 = ((i * 137 + t * (14 + i * 3)) % (WW + 120)) - 60;
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + 26 + (i % 3) * 10, y);
        ctx.stroke();
    }
    ctx.restore();
}

function drawLightBeams(ctx, t) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    /* 光柱按世界宽铺开：滑到屏幕外的那两屏也有同样的水下光 */
    var cols = Math.max(3, Math.round(WW / W * 3));
    var span = WW / cols;
    for (var i = 0; i < cols; i++) {
        var cx = (i + 0.5) * span + Math.sin(t * 0.14 + i * 1.9) * 30;
        for (var k = -2; k <= 2; k++) {
            var width = 30;
            var fade = 1 - Math.abs(k) * 0.34;
            var x = cx + k * width * 0.9;
            var g = ctx.createLinearGradient(x, TOP, x + 110, BOT);
            U.stop(g, 0, 'rgba(226,248,255,' + 0.12 * fade + ')');
            U.stop(g, 0.5, 'rgba(226,248,255,' + 0.05 * fade + ')');
            U.stop(g, 1, 'rgba(226,248,255,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(x - width * 0.6, TOP);
            ctx.lineTo(x + width * 0.6, TOP);
            ctx.lineTo(x + 110 + width * 0.6, BOT + 20);
            ctx.lineTo(x + 110 - width * 0.6, BOT + 20);
            ctx.closePath();
            ctx.fill();
        }
    }
    ctx.restore();
}

function drawMotes(ctx, decor) {
    ctx.save();
    ctx.fillStyle = '#fff6dc';
    for (var i = 0; i < decor.motes.length; i++) {
        var m = decor.motes[i];
        ctx.globalAlpha = m.a;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, 6.2832);
        ctx.fill();
    }
    ctx.restore();
}

function drawPlants(ctx, decor, t, layer) {
    for (var i = 0; i < decor.plants.length; i++) {
        var p = decor.plants[i];
        if (p.layer !== layer) continue;

        var sway = Math.sin(t * p.spd + p.sway);
        var sway2 = Math.sin(t * p.spd * 0.8 + p.sway + 0.9);
        var tipX = p.x + sway * p.h * 0.34;
        var alpha = layer === 0 ? 0.28 : 0.72;

        ctx.save();
        ctx.globalAlpha = alpha;

        var g = ctx.createLinearGradient(0, ground, 0, ground - p.h);
        U.stop(g, 0, U.hsl(p.hue, 52, 38));
        U.stop(g, 1, U.hsl(p.hue, 64, 54));
        ctx.fillStyle = g || U.hsl(p.hue, 52, 34);

        ctx.beginPath();
        ctx.moveTo(p.x - p.w * 0.5, ground + 2);
        ctx.quadraticCurveTo(p.x - p.w * 0.35 + sway * p.h * 0.12, ground - p.h * 0.55, tipX, ground - p.h);
        ctx.quadraticCurveTo(p.x + p.w * 0.35 + sway * p.h * 0.12, ground - p.h * 0.55, p.x + p.w * 0.5, ground + 2);
        ctx.closePath();
        ctx.fill();
        /* 深绿细描边：卡通风格靠描边立住轮廓 */
        ctx.strokeStyle = 'rgba(22,66,46,0.55)';
        ctx.lineWidth = 1.3;
        ctx.stroke();

        ctx.globalAlpha = alpha * 0.7;
        ctx.beginPath();
        ctx.moveTo(p.x + 1, ground + 2);
        ctx.quadraticCurveTo(p.x + 6 + sway2 * p.h * 0.16, ground - p.h * 0.45, p.x + sway2 * p.h * 0.42 + 6, ground - p.h * 0.86);
        ctx.quadraticCurveTo(p.x + 12 + sway2 * p.h * 0.1, ground - p.h * 0.42, p.x + p.w * 0.4, ground + 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
}

function drawGround(ctx, decor) {
    var g = ctx.createLinearGradient(0, ground - 20, 0, BOT);
    U.stop(g, 0, '#f2dfb0');
    U.stop(g, 0.35, '#e3c992');
    U.stop(g, 1, '#c9a76c');
    ctx.fillStyle = g;

    ctx.beginPath();
    ctx.moveTo(0, ground + 8);
    for (var x = 0; x <= WW; x += 28) {
        ctx.lineTo(x, ground + Math.sin(x * 0.011) * 7 + Math.sin(x * 0.031 + 1.4) * 3);
    }
    ctx.lineTo(WW, BOT + 2);
    ctx.lineTo(0, BOT + 2);
    ctx.closePath();
    ctx.fill();

    for (var i = 0; i < decor.pebbles.length; i++) {
        var p = decor.pebbles[i];
        ctx.save();
        ctx.globalAlpha = 0.85;
        var gg = ctx.createLinearGradient(p.x, ground + p.dy - p.r, p.x, ground + p.dy + p.r);
        U.stop(gg, 0, '#a9b6c4');
        U.stop(gg, 1, '#748497');
        ctx.fillStyle = gg;
        ctx.beginPath();
        U.ellipse(ctx, p.x, ground + p.dy + 3, p.r, p.r * 0.62, 0);
        ctx.fill();

        ctx.globalAlpha = 0.35;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        U.ellipse(ctx, p.x - p.r * 0.24, ground + p.dy - p.r * 0.1, p.r * 0.4, p.r * 0.22, -0.3);
        ctx.fill();
        ctx.restore();
    }
}

/* ---------------- 珊瑚摆件 ----------------
 * 0.22.1 换成 4 张 AI 卡通贴图（椒粉鹿角 / 蜜橘脑 / 葡萄紫管 / 薄荷海葵），
 * 和鱼是同一套粗描边 + 柔光渐变语言。贴图没解码完（或 Node 测试环境）
 * 时走 drawCoralFallback，同样是粗圆头 + 可可棕描边，不会退回旧版细线。 */
var CORAL_SPRITES = ['coral_pink', 'coral_orange', 'coral_violet', 'coral_mint'];
var CORAL_COLORS = [
    { mid: '#f4869c', light: '#ffb6c5', deep: '#c9556f' },
    { mid: '#ffad4b', light: '#ffd27a', deep: '#d9761f' },
    { mid: '#b088e6', light: '#d9c0fb', deep: '#834fc4' },
    { mid: '#79d6bf', light: '#b6f2e3', deep: '#42ad94' }
];
var CORAL_INK = '#5a3b31';

function drawCoralFallback(ctx, c, box) {
    var col = CORAL_COLORS[(c.kind || 0) % CORAL_COLORS.length];
    var br = c.br || [];
    var i, b, ex, ey;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 先统一描粗边，再统一填色：分叉接缝处不会出现内描边 */
    ctx.strokeStyle = CORAL_INK;
    for (i = 0; i < br.length; i++) {
        b = br[i];
        ex = Math.cos(b.a) * b.len * box;
        ey = Math.sin(b.a) * b.len * box - box * 0.05;
        ctx.lineWidth = b.w * box + box * 0.075;
        ctx.beginPath();
        ctx.moveTo(0, -box * 0.06);
        ctx.quadraticCurveTo(ex * 0.42, ey * 0.66, ex, ey);
        ctx.stroke();
    }
    for (i = 0; i < br.length; i++) {
        b = br[i];
        ex = Math.cos(b.a) * b.len * box;
        ey = Math.sin(b.a) * b.len * box - box * 0.05;
        ctx.strokeStyle = col.mid;
        ctx.lineWidth = b.w * box;
        ctx.beginPath();
        ctx.moveTo(0, -box * 0.06);
        ctx.quadraticCurveTo(ex * 0.42, ey * 0.66, ex, ey);
        ctx.stroke();
    }
    /* 圆头高光 */
    for (i = 0; i < br.length; i++) {
        b = br[i];
        ex = Math.cos(b.a) * b.len * box;
        ey = Math.sin(b.a) * b.len * box - box * 0.05;
        ctx.fillStyle = col.light;
        ctx.beginPath();
        ctx.arc(ex - b.w * box * 0.16, ey - b.w * box * 0.2, b.w * box * 0.3, 0, 6.2832);
        ctx.fill();
    }
    /* 底部小沙丘，把枝根收进去 */
    ctx.fillStyle = CORAL_INK;
    ctx.beginPath();
    U.ellipse(ctx, 0, 0, box * 0.2, box * 0.085, 0);
    ctx.fill();
    ctx.fillStyle = col.deep;
    ctx.beginPath();
    U.ellipse(ctx, 0, -1.5, box * 0.14, box * 0.05, 0);
    ctx.fill();
}

/* 珊瑚顶上偶尔冒两颗小泡泡，周期由相位决定，不用存状态 */
function drawCoralBubbles(ctx, c, box, baseY, t) {
    var ph = c.ph || 0;
    var P = 4.2;
    for (var k = 0; k < 2; k++) {
        var local = ((t + ph * 1.9 + k * P * 0.55) % P + P) % P / P;
        if (local > 0.72) continue;
        var p = local / 0.72;
        var bx = c.x + (k ? 0.17 : -0.13) * box + Math.sin(p * 5 + ph + k * 2) * 3;
        var by = baseY - box * 0.9 - p * (box * 0.6);
        var r = (1.6 + k * 0.5) * (0.8 + 0.4 * p);
        var a = Math.sin(Math.PI * Math.min(1, p * 1.1)) * 0.55;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, 6.2832);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(bx - r * 0.32, by - r * 0.34, r * 0.3, 0, 6.2832);
        ctx.fill();
        ctx.restore();
    }
}

function drawCorals(ctx, decor, t) {
    for (var i = 0; i < decor.corals.length; i++) {
        var c = decor.corals[i];
        var box = Math.round(106 * (c.s || 1) * (c.fit || 1));
        var baseY = ground + 10 + (c.dy || 0);
        var ph = c.ph || 0;
        var sway = Math.sin(t * (c.spd || 0.9) + ph);
        var name = CORAL_SPRITES[(c.kind || 0) % CORAL_SPRITES.length];

        /* 底部投影：压在沙面上，不跟着摆 */
        ctx.save();
        ctx.globalAlpha = 0.2;
        ctx.fillStyle = '#5a4636';
        ctx.beginPath();
        U.ellipse(ctx, c.x, baseY + 3, box * 0.32, box * 0.07, 0);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(c.x, baseY);
        /* 以根部为轴做剪切：越靠上摆得越开，像被水流轻轻推着 */
        ctx.transform(1, 0, sway * 0.052, 1, 0, 0);
        var br = 1 + Math.sin(t * 1.25 + ph * 1.6) * 0.018;
        ctx.scale(br, 1);
        if (c.flip) ctx.scale(-1, 1);

        var drawn = false;
        if (sprite.ready(name)) {
            ctx.imageSmoothingEnabled = true;
            /* 贴图底边略埋进沙里一点，根部才不像浮在地面上 */
            drawn = sprite.drawFit(ctx, name, -box / 2, -box + box * 0.05, box, box);
        }
        if (!drawn) drawCoralFallback(ctx, c, box);
        ctx.restore();

        drawCoralBubbles(ctx, c, box, baseY, t);
    }
}

function drawFoods(ctx, state) {
    for (var i = 0; i < state.foods.length; i++) {
        var fd = state.foods[i];
        if (fd.dead) continue;
        var a = fd.settled ? Math.max(0, 1 - fd.fade / 7) : 1;
        ctx.save();
        ctx.globalAlpha = a * 0.95;
        ctx.fillStyle = '#c9873f';
        ctx.beginPath();
        ctx.arc(fd.x, fd.y, fd.r, 0, 6.2832);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,225,175,0.75)';
        ctx.beginPath();
        ctx.arc(fd.x - fd.r * 0.3, fd.y - fd.r * 0.32, fd.r * 0.38, 0, 6.2832);
        ctx.fill();
        ctx.restore();
    }
}

function drawBubbles(ctx, state) {
    ctx.save();
    for (var i = 0; i < state.view.bubbles.length; i++) {
        var b = state.view.bubbles[i];
        var x = b.x + Math.sin(b.sway) * b.amp;
        var alpha = U.clamp((b.y - TOP) / ((BOT - TOP) * 0.35), 0, 1) * 0.5;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(x, b.y, b.r, 0, 6.2832);
        ctx.stroke();

        ctx.globalAlpha = alpha * 0.55;
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath();
        ctx.arc(x - b.r * 0.32, b.y - b.r * 0.34, b.r * 0.3, 0, 6.2832);
        ctx.fill();
    }
    ctx.restore();
}

/* ---------------- 樱花飘落 ----------------
 * 纯视觉：位置由 t 与固定相位算出，不需要逻辑层存状态。
 * 花瓣画成一片带小缺口的椭圆，半透明，缓缓下落并左右摇。 */
var SAKURA_N = 12;
function drawSakura(ctx, t) {
    var n = Math.max(SAKURA_N, Math.round(SAKURA_N * WW / W));
    ctx.save();
    for (var i = 0; i < n; i++) {
        var seed = i * 7.31;
        var speed = 16 + (i % 4) * 6;                    /* 下落速度错开 */
        var span = BOT - TOP + 40;
        var yy = TOP - 20 + ((seed * 11 + t * speed) % span);
        var xx = 18 + ((seed * 37) % (WW - 36)) + Math.sin(t * 0.8 + seed) * 14;
        var scale = 0.7 + (i % 3) * 0.22;
        var spin = t * 0.9 + seed;
        var alpha = 0.30 + (i % 3) * 0.12;

        ctx.save();
        ctx.translate(xx, yy);
        ctx.rotate(spin);
        ctx.scale(scale, scale);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#e8b8c4';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-4.5, -3.2, -4.0, -8.5, 0, -7.0);
        ctx.bezierCurveTo(4.0, -8.5, 4.5, -3.2, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
    ctx.restore();
}

/* 三个缸各自一套背景色调，切缸时一眼能看出换了地方。
 * 差异克制在「同一个水族馆的不同缸」，不做成三个画风。 */
var TANK_THEME = [
    ['#66cfe8', '#4db8d6', '#339fc2', '#2587ac'],  /* 明亮浅海 */
    ['#5fd6c4', '#44c2ad', '#2fae97', '#249a83'],  /* 青绿浅滩 */
    ['#6fc0ee', '#54a9dc', '#3d92c8', '#2f7db0']   /* 湖蓝 */
];

/* 场景总绘：按深度顺序铺一遍 */
function draw(ctx, state, decor) {
    var t = state.t;

    var theme = TANK_THEME[(state.activeTank || 0) % TANK_THEME.length] || TANK_THEME[0];

    /* 只在玻璃里面画水：clip 按整个世界宽来，屏幕外的两屏也要能画出来 */
    ctx.save();
    ctx.beginPath();
    ctx.rect(C.FRAME_X, TOP, WW - C.FRAME_X * 2, BOT - TOP);
    ctx.clip();

    /* 0.31.0 手绘风：有 AI 背景图时铺满整片水域；没有则回退原渐变 */
    var hasBg = sprite.drawCover(ctx, 'bg_tank', C.FRAME_X, TOP, WW - C.FRAME_X * 2, BOT - TOP);
    if (!hasBg) {
        var g = ctx.createLinearGradient(0, TOP, 0, BOT);
        U.stop(g, 0, theme[0]);
        U.stop(g, 0.3, theme[1]);
        U.stop(g, 0.62, theme[2]);
        U.stop(g, 1, theme[3]);
        ctx.fillStyle = g;
        ctx.fillRect(C.FRAME_X, TOP, WW - C.FRAME_X * 2, BOT - TOP);

        drawSurface(ctx, t);
    }
    drawMotes(ctx, decor);
    if (!hasBg) {
        drawPlants(ctx, decor, t, 0);
        drawGround(ctx, decor);
    }
    drawCorals(ctx, decor, t);
    if (!hasBg) drawPlants(ctx, decor, t, 1);
    drawFoods(ctx, state);
    fishRender.drawAll(ctx, state);
    /* 光柱压在鱼身之上：让鱼真的泡在水里受光，
     * 而不是贴在背景前的一张平图（0.26.0） */
    drawLightBeams(ctx, t);
    drawBubbles(ctx, state);
    drawSakura(ctx, t);

    ctx.restore();
}

module.exports = {
    draw: draw,
    drawFoods: drawFoods,
    drawBubbles: drawBubbles
};
