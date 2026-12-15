/* ============================================================
 * render/sprite.js · 卡通贴图的加载与绘制
 *
 * 素材是 AI 生成后切成的高分辨率透明 PNG（192 / 96），
 * 画到屏幕上是缩小，所以默认开平滑；需要放大的 UI 图标
 * 也保持平滑，卡通风格不该出现锯齿。
 *
 * Node 测试环境没有图片解码能力，ready() 返回 false，
 * 调用方自行降级到矢量画法。
 * ============================================================ */

var platform = require('../platform.js');
var assets = require('./art-assets.js');

var cache = {};

function record(name) {
    var rec = cache[name];
    if (rec) return rec;
    if (!assets.has(name)) {
        cache[name] = { fail: true };
        return cache[name];
    }
    var img = platform.createImage();
    if (!img) {
        cache[name] = { fail: true };
        return cache[name];
    }
    img.src = assets.get(name);
    rec = cache[name] = { img: img };
    return rec;
}

function ready(name) {
    var rec = record(name);
    if (!rec || rec.fail) return false;
    var img = rec.img;
    return !!(img && (img.naturalWidth || img.width) > 0);
}

function size(name) {
    var rec = record(name);
    if (!rec || rec.fail) return null;
    var img = rec.img;
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    return w && h ? { w: w, h: h } : null;
}

/* 在 (cx, cy) 按 scale 画，锚点居中；flip 水平镜像 */
function drawAt(ctx, name, cx, cy, scale, alpha, flip) {
    if (!ready(name)) return false;
    var rec = record(name);
    var img = rec.img;
    var w = (img.naturalWidth || img.width) * scale;
    var h = (img.naturalHeight || img.height) * scale;

    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    if (flip) {
        ctx.translate(cx, cy);
        ctx.scale(-1, 1);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else {
        ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    }
    ctx.restore();
    return true;
}

/* 横条序列帧：一图 frames 帧等宽横排，按 frame 索引画一帧（居中于 cx,cy） */
function drawFrame(ctx, name, frame, frames, cx, cy, dw, dh, alpha) {
    if (!ready(name)) return false;
    var rec = record(name);
    var img = rec.img;
    var iw = img.naturalWidth || img.width;
    var ih = img.naturalHeight || img.height;
    var sw = iw / frames;
    var i = ((frame % frames) + frames) % frames;
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, i * sw, 0, sw, ih, cx - dw / 2, cy - dh / 2, dw, dh);
    ctx.restore();
    return true;
}

/* 在给定框内等比缩放并居中（放大或缩小都行） */
function drawFit(ctx, name, x, y, w, h, alpha) {
    if (!ready(name)) return false;
    var s = size(name);
    var scale = Math.min(w / s.w, h / s.h);
    return drawAt(ctx, name, x + w / 2, y + h / 2, scale, alpha);
}

/* 按给定宽高拉伸：背景装饰用，仍保持平滑 */
function drawStretch(ctx, name, x, y, w, h, alpha) {
    if (!ready(name)) return false;
    var rec = record(name);
    var img = rec.img;
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, x, y, w, h);
    ctx.restore();
    return true;
}

/* 等比铺满（cover）：裁掉溢出部分，用于场景背景 */
function drawCover(ctx, name, x, y, w, h, alpha) {
    if (!ready(name)) return false;
    var s = size(name);
    if (!s) return false;
    var rec = record(name);
    var img = rec.img;
    var sc = Math.max(w / s.w, h / s.h);
    var dw = s.w * sc, dh = s.h * sc;
    var dx = x + (w - dw) / 2, dy = y + (h - dh) / 2;
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
    return true;
}

module.exports = {
    ready: ready,
    size: size,
    drawAt: drawAt,
    drawFrame: drawFrame,
    drawFit: drawFit,
    drawStretch: drawStretch,
    drawCover: drawCover
};
