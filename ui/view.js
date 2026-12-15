/* ============================================================
 * ui/view.js · 宽鱼缸相机：缩放 / 滑动
 *
 * 只改变「看」的方式，不改鱼的坐标、成长和碰撞：
 *   screen = center + (world - center) * zoom + offset
 *   world  = center + (screen - center - offset) / zoom
 *
 * 0.24.0 起鱼缸世界宽 = 3 屏（C.WORLD_W），屏幕只是架在
 * 世界上的一只相机：
 *   单指左右滑动  → 1× 就能沿着缸横向滑动，抬手带惯性
 *   双指捏合      → 连续缩放（1× ~ 2×），放大后上下左右都能滑
 *   双击          → 还原 1× 并回到最左端
 *
 * 变换只作用在玻璃里的那一层（水、水草、鱼、飘字、选中圈），
 * 顶部信息行和底部按钮永远保持原尺寸 —— 它们不是缸里的东西。
 * ============================================================ */

var C = require('../render/canvas.js');

var MIN_ZOOM = 1;
var MAX_ZOOM = 2;

/* 惯性：抬手时的速度（px/s），按指数衰减；低于阈值直接停 */
var FRICTION = 6.2;
var MIN_SPEED = 6;

var X0 = C.FRAME_X;
var X1 = C.W - C.FRAME_X;
var Y0 = C.TANK_TOP;
var Y1 = C.TANK_BOTTOM;
var CX = (X0 + X1) / 2;
var CY = (Y0 + Y1) / 2;
var GLASS_W = X1 - X0;
var GLASS_H = Y1 - Y0;

var SCREEN_W = C.W;
var WORLD_W = C.WORLD_W;

var state = {
    zoom: 1,
    x: 0,
    y: 0
};

/* 滑动惯性速度，只存在于内存，不进存档 */
var vel = { x: 0, y: 0 };

/* 浏览器自动化读状态用；小游戏里 window 不存在，这行自然跳过 */
if (typeof window !== 'undefined') window.__zoomState = state;

/* 某一缩放倍数下，相机 offset 的合法范围：
 * 相机左缘在世界里必须落在 [0, WORLD_W - 屏宽/zoom] 之间。
 * 1× 时纵向没有可移空间（y 夹到 0），横向可在一整条宽鱼缸里滑。 */
function boundsOf(z) {
    var xMax = CX * (z - 1);
    var xMin = (z - 1) * CX + SCREEN_W - z * WORLD_W;
    var yMax = (z - 1) * GLASS_H / 2;
    return { xMin: xMin, xMax: xMax, yMin: -yMax, yMax: yMax };
}

function clamp() {
    if (!(state.zoom > 0) || !isFinite(state.zoom)) state.zoom = 1;
    if (state.zoom < MIN_ZOOM) state.zoom = MIN_ZOOM;
    if (state.zoom > MAX_ZOOM) state.zoom = MAX_ZOOM;

    var b = boundsOf(state.zoom);
    if (state.x > b.xMax) { state.x = b.xMax; if (vel.x > 0) vel.x = 0; }
    if (state.x < b.xMin) { state.x = b.xMin; if (vel.x < 0) vel.x = 0; }
    if (state.y > b.yMax) { state.y = b.yMax; if (vel.y > 0) vel.y = 0; }
    if (state.y < b.yMin) { state.y = b.yMin; if (vel.y < 0) vel.y = 0; }
}

function setZoom(z) {
    state.zoom = z;
    clamp();
    return state.zoom;
}

/* 双指捏合：连续缩放，不受档位限制 */
function pinch(ratio) {
    if (!(ratio > 0) || !isFinite(ratio)) return state.zoom;
    state.zoom *= ratio;
    clamp();
    return state.zoom;
}

/* 直接平移（拖动 / 双指移动都走这里），不产生惯性 */
function pan(dx, dy) {
    if (!(dx === dx) || !(dy === dy)) return;
    state.x += dx;
    state.y += dy;
    clamp();
}

/* 抬手：把最后一帧的速度交给惯性。速度单位是 px/s */
function fling(vx, vy) {
    if (!(vx === vx) || !(vy === vy)) { vel.x = vel.y = 0; return; }
    vel.x = vx;
    vel.y = vy;
    /* 既没放大、鱼缸也只有一屏宽时才无处可移 */
    if (!pannable()) { vel.x = vel.y = 0; return; }
    /* 1× 时纵向不可移，别让竖向余速做无意义的抖动 */
    if (state.zoom <= 1.001) vel.y = 0;
}

function stop() {
    vel.x = vel.y = 0;
}

/* 每帧推进惯性，由 render/index.js 的 stepSession 调用 */
function update(dt) {
    if (!(dt > 0)) return;
    if (!vel.x && !vel.y) return;

    state.x += vel.x * dt;
    state.y += vel.y * dt;

    /* 指数衰减：一秒后只剩 e^-6.2 ≈ 0.2% */
    var k = Math.exp(-FRICTION * dt);
    vel.x *= k;
    vel.y *= k;

    if (Math.abs(vel.x) < MIN_SPEED) vel.x = 0;
    if (Math.abs(vel.y) < MIN_SPEED) vel.y = 0;
    clamp();
}

/* 把相机横向移到某条鱼（世界 x）附近，让它出现在当前屏幕中间。
 * 新鱼入缸 / 买苗开箱后用，免得鱼随机落在屏幕外看不见。 */
function focusOn(worldX) {
    if (!(worldX === worldX)) return;
    var z = state.zoom;
    var b = boundsOf(z);
    var want = -(worldX - CX) * z;
    if (want < b.xMin) want = b.xMin;
    if (want > b.xMax) want = b.xMax;
    state.x = want;
    stop();
}

/* 回到默认视角：1×，相机停在鱼缸最左端 */
function reset() {
    state.zoom = 1;
    state.x = 0;
    state.y = 0;
    stop();
}

function inGlass(x, y) {
    return x >= X0 && x <= X1 && y >= Y0 && y <= Y1;
}

/* 画布变换：调用方先 clip 到玻璃，再调这个 */
function apply(ctx) {
    if (!ctx || !ctx.save) return;
    ctx.translate(CX + state.x, CY + state.y);
    ctx.scale(state.zoom, state.zoom);
    ctx.translate(-CX, -CY);
}

function toWorld(x, y) {
    return {
        x: CX + (x - CX - state.x) / state.zoom,
        y: CY + (y - CY - state.y) / state.zoom
    };
}

function label() {
    return state.zoom === 1 ? '1×' : (Math.round(state.zoom * 100) / 100) + '×';
}

/* 是否处于「可滑动」的状态（鱼缸比屏幕宽，或放大后） */
function pannable() {
    return WORLD_W > SCREEN_W + 0.5 || state.zoom > 1.001;
}

/* 相机在世界里的横向进度：0 = 最左端，1 = 最右端（给滑动位置指示用） */
function progress() {
    var z = state.zoom;
    var b = boundsOf(z);
    var left = CX - CX / z - state.x / z;
    var maxLeft = Math.max(0.001, WORLD_W - SCREEN_W / z);
    var f = left / maxLeft;
    if (!(f === f)) f = 0;
    if (f < 0) f = 0;
    if (f > 1) f = 1;
    return f;
}

module.exports = {
    state: state,
    vel: vel,
    setZoom: setZoom,
    pinch: pinch,
    pan: pan,
    fling: fling,
    stop: stop,
    update: update,
    reset: reset,
    inGlass: inGlass,
    apply: apply,
    toWorld: toWorld,
    label: label,
    pannable: pannable,
    progress: progress,
    focusOn: focusOn,
    bounds: function () { return boundsOf(state.zoom); },
    glass: { x0: X0, x1: X1, y0: Y0, y1: Y1, cx: CX, cy: CY },
    world: { w: WORLD_W, screenW: SCREEN_W, screens: C.WORLD_SCREENS }
};
