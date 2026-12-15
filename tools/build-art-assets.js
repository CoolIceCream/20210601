/* ============================================================
 * tools/build-art-assets.js · 生成 render/art-assets.js
 *
 * 素材：AI 生成的卡通素材图，经 tools/slice-sheet.py 切好的
 * 独立透明 PNG（tools/assets/cartoon/）。
 *
 *   鱼：fish-01 .. fish-11（与 config/species.js 的 id 一一对应）
 *   图标：icon-XX（按下面的 MAP 命名）
 *   珊瑚：coral-01 .. coral-04（鱼缸装饰摆件）
 *
 * 运行：node tools/build-art-assets.js
 * ============================================================ */

var fs = require('fs');
var path = require('path');

var BASE = path.join(__dirname, 'assets', 'cartoon');
var OUT = path.join(__dirname, '..', 'render', 'art-assets.js');

/* 鱼：0.27.0 起整条鱼改用纯矢量绘制（render/fishart.js），
 * 不再打包 fish-XX 贴图，省掉约 100KB base64 包体。 */
var FISH = {};

/* 图标：编号 → 名称 */
var ICONS = {
    1: 'shop',
    2: 'warehouse',
    3: 'tank',
    4: 'book',
    5: 'menu',
    6: 'feed',
    8: 'bait',
    9: 'shell',
    10: 'oyster',
    11: 'pearl',
    12: 'coin',
    13: 'auto',
    15: 'coral'
};

/* 珊瑚摆件（鱼缸装饰）：4 种造型，编号 → 名称 */
var CORALS = {
    1: 'pink',
    2: 'orange',
    3: 'violet',
    4: 'mint'
};

function dataUrl(p) {
    return 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
}

var images = {};

Object.keys(FISH).forEach(function (n) {
    var p = path.join(BASE, 'fish', 'fish-' + (n < 10 ? '0' : '') + n + '.png');
    if (!fs.existsSync(p)) throw new Error('缺少素材：' + p);
    images['fish_' + FISH[n]] = dataUrl(p);
});

Object.keys(ICONS).forEach(function (n) {
    var p = path.join(BASE, 'icons', 'icon-' + (n < 10 ? '0' : '') + n + '.png');
    if (!fs.existsSync(p)) throw new Error('缺少素材：' + p);
    images['icon_' + ICONS[n]] = dataUrl(p);
});

Object.keys(CORALS).forEach(function (n) {
    var p = path.join(BASE, 'coral', 'coral-' + (n < 10 ? '0' : '') + n + '.png');
    if (!fs.existsSync(p)) throw new Error('缺少素材：' + p);
    images['coral_' + CORALS[n]] = dataUrl(p);
});

/* 手绘风鱼精灵（0.31.0）：tools/assets/cartoon/fish-hp/<物种id>.png
 * 每个文件是 4 帧横条（4*224 x 224），按文件名自动登记为 fishhp_<id> */
var FISHP_DIR = path.join(BASE, 'fish-hp');
if (fs.existsSync(FISHP_DIR)) {
    fs.readdirSync(FISHP_DIR).sort().forEach(function (fn) {
        if (!/\.png$/i.test(fn)) return;
        var id = fn.replace(/\.png$/i, '');
        images['fishhp_' + id] = dataUrl(path.join(FISHP_DIR, fn));
    });
}

/* 手绘风场景背景（0.31.0）：tools/assets/cartoon/handpaint/<名>.jpg|png → bg_<名> */
var HPBG_DIR = path.join(BASE, 'handpaint');
if (fs.existsSync(HPBG_DIR)) {
    fs.readdirSync(HPBG_DIR).sort().forEach(function (fn) {
        var m = /^(.+)\.(png|jpe?g)$/i.exec(fn);
        if (!m) return;
        var p = path.join(HPBG_DIR, fn);
        var mime = /\.png$/i.test(fn) ? 'image/png' : 'image/jpeg';
        images['bg_' + m[1]] = 'data:' + mime + ';base64,' + fs.readFileSync(p).toString('base64');
    });
}

var lines = [];
lines.push('/* ============================================================');
lines.push(' * render/art-assets.js · 自动生成，请勿手改');
lines.push(' *');
lines.push(' * 卡通素材：AI 生成 → tools/slice-sheet.py 切图去底');
lines.push(' * 生成：node tools/build-art-assets.js');
lines.push(' * ============================================================ */');
lines.push('');
lines.push('var IMAGES = {');
var keys = Object.keys(images);
keys.forEach(function (name, idx) {
    lines.push("    '" + name + "': '" + images[name] + "'" + (idx < keys.length - 1 ? ',' : ''));
});
lines.push('};');
lines.push('');
lines.push('module.exports = {');
lines.push('    images: IMAGES,');
lines.push('    has: function (name) { return !!IMAGES[name]; },');
lines.push('    get: function (name) { return IMAGES[name] || null; }');
lines.push('};');
lines.push('');

fs.writeFileSync(OUT, lines.join('\n'), 'utf8');

var total = 0;
keys.forEach(function (k) { total += images[k].length; });
console.log('卡通素材 → render/art-assets.js（' + keys.length + ' 张，' +
    (total / 1024).toFixed(1) + ' KB base64）');
