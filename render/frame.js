/* ============================================================
 * render/frame.js · 鱼缸的缸体（可爱卡通玻璃缸）
 *
 * 统一卡通风格后，缸体外圈从深蓝墨换成浅浅的天空蓝，
 * 缸沿画一圈奶白厚玻璃 + 可可棕描边，像一个圆润的玩具鱼缸。
 * 顶部仍放读数卡，底部水面一路延伸到屏幕底，按钮浮在沙地上。
 *
 * 时间轴（见 render/canvas.js）：
 *   12 .. TANK_TOP      读数带
 *   TANK_TOP .. BOTTOM  水体（scene.js 负责，这里只补缸壁与暗影）
 * ============================================================ */

var C = require('./canvas.js');
var U = require('./util.js');

var W = C.W;
var H = C.H;
var TOP = C.TANK_TOP;
var BOT = C.TANK_BOTTOM;
var FX = C.FRAME_X;

var INK = '#5a3b31';
var CARD_X = 5;

/* ---------------- 外轮廓 ---------------- */

function drawCard(ctx, t) {
    var r = 24;
    ctx.beginPath();
    ctx.moveTo(CARD_X, H);
    ctx.lineTo(CARD_X, 12 + r);
    ctx.arcTo(CARD_X, 12, CARD_X + r, 12, r);
    ctx.lineTo(W - CARD_X - r, 12);
    ctx.arcTo(W - CARD_X, 12, W - CARD_X, 12 + r, r);
    ctx.lineTo(W - CARD_X, H);
    ctx.closePath();

    var g = ctx.createLinearGradient(0, 0, 0, H);
    U.stop(g, 0, '#c9f1ff');
    U.stop(g, 0.35, '#a8e4fa');
    U.stop(g, 1, '#8ad9f5');
    ctx.fillStyle = g;
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();

    /* 顶部空出来的那一小段：画几枚半透明泡泡当装饰，
     * 顶栏卡片压在上面时像漂在气泡里，不显得空 */
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    var bub = [[0.5, 16, 5], [0.56, 28, 3], [0.66, 12, 7], [0.73, 34, 4]];
    for (var i = 0; i < bub.length; i++) {
        var bx = W * bub[i][0] + Math.sin((t || 0) * 0.5 + i) * 3;
        var by = bub[i][1];
        ctx.beginPath();
        ctx.arc(bx, by, bub[i][2], 0, 6.2832);
        ctx.stroke();
    }
    ctx.restore();
}

/* ---------------- 缸壁（奶白厚玻璃 + 可可棕描边） ---------------- */

function drawWalls(ctx) {
    for (var s = 0; s < 2; s++) {
        var x = s === 0 ? FX : W - FX;
        ctx.beginPath();
        ctx.moveTo(x, TOP);
        ctx.lineTo(x, BOT);
        ctx.strokeStyle = 'rgba(255,253,246,0.85)';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(90,59,49,0.5)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
    }
}

/* ---------------- 玻璃里的暗影 ---------------- */

/* 水面被缸盖压住、沙底被缸底托住，两道影让水看着是「装在里面」的 */
function drawGlassShade(ctx) {
    var g = ctx.createLinearGradient(0, TOP, 0, TOP + 14);
    U.stop(g, 0, 'rgba(40,30,50,0.16)');
    U.stop(g, 1, 'rgba(40,30,50,0)');
    ctx.fillStyle = g;
    ctx.fillRect(FX, TOP, W - FX * 2, 14);

    var g2 = ctx.createLinearGradient(0, BOT - 16, 0, BOT);
    U.stop(g2, 0, 'rgba(40,30,50,0)');
    U.stop(g2, 1, 'rgba(40,30,50,0.12)');
    ctx.fillStyle = g2;
    ctx.fillRect(FX, BOT - 16, W - FX * 2, 16);
}

/* 一道很淡的斜反光：像卡通玻璃上的高光 */
function drawGlare(ctx) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(FX + 16, TOP);
    ctx.lineTo(FX + 44, TOP);
    ctx.lineTo(FX + 6, BOT);
    ctx.lineTo(FX - 22, BOT);
    ctx.closePath();
    var g = ctx.createLinearGradient(FX + 16, 0, FX + 44, 0);
    U.stop(g, 0, 'rgba(255,255,255,0)');
    U.stop(g, 0.5, 'rgba(255,255,255,0.18)');
    U.stop(g, 1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
}

/* 缸沿：玻璃四周一圈奶白厚边，再压一条可可棕细线，圆润像玩具缸 */
function drawRim(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,253,246,0.92)';
    ctx.lineWidth = 5;
    ctx.strokeRect(FX + 1, TOP + 1, W - FX * 2 - 2, BOT - TOP - 2);
    ctx.strokeStyle = 'rgba(90,59,49,0.55)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(FX + 3.5, TOP + 2.5, W - FX * 2 - 7, BOT - TOP - 5);
    ctx.restore();
}

/* 底色要先铺：水画在它上面，所以分成 base / draw 两步。 */
function base(ctx, t) {
    var wall = ctx.createLinearGradient(0, 0, 0, H);
    U.stop(wall, 0, '#bfeeff');
    U.stop(wall, 1, '#8bdaf4');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, H);

    drawCard(ctx, t);
}

function draw(ctx) {
    drawGlassShade(ctx);
    drawGlare(ctx);
    drawWalls(ctx);
    drawRim(ctx);
}

module.exports = {
    base: base,
    draw: draw
};
