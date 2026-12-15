/* ============================================================
 * tools/anim-scene.js · 鱼类动作与外形核对页（只在浏览器里跑）
 *
 * 默认：动作谱 —— 4 条代表鱼 × 5 个动作（巡游 / 冲刺 / 吃食 / 撒欢 / 饥饿）
 * ?all=1：14 种鱼 × 3 个时间点，检查摆尾相位与外形差异
 * ?grid=1：12 帧摆成 4x3（给 tools/anim-gif.py 截一张图后切成 GIF）
 *
 * 生成：PREVIEW_ENTRY=tools/anim-scene.js PREVIEW_OUT=anim.bundle.js node tools/build-preview.js
 * 打开：tools/anim-scene.html
 * ============================================================ */

var art = require('../render/fishart.js');
var lib = require('../core/fish.js');

var Q = new URLSearchParams(location.search);
var GRID = Q.get('grid') === '1';
var ALL = Q.get('all') === '1';

var dpr = 2;
var cv = document.createElement('canvas');
document.body.appendChild(cv);
var ctx = cv.getContext('2d');

var W = 1000, H = 800;
var CELL_W = 200, CELL_H = 200;

var ACTIONS = [
    { key: 'idle', label: '悠闲巡游', o: { wag: 0.62 } },
    { key: 'dash', label: '冲刺', o: { wag: 1.36, dash: 1 } },
    { key: 'eat', label: '吃食', o: { wag: 0.66, chew: 0.9, belly: 0.8 } },
    { key: 'dance', label: '撒欢转圈', o: { wag: 1.15, dance: 1 } },
    { key: 'hungry', label: '饿了', o: { wag: 0.46, hunger: 10 } }
];
var HEROES = ['gold_fish', 'honey_puffer', 'moon_butterfly', 'crimson_lion'];

if (GRID) {
    W = 1040; H = 720;
    CELL_W = 260; CELL_H = 240;
} else if (ALL) {
    W = 1040; H = 14 * 150 + 20;
    CELL_W = 260; CELL_H = 150;
} else {
    W = ACTIONS.length * CELL_W;
    H = HEROES.length * CELL_H + 24;
}

cv.width = W * dpr;
cv.height = H * dpr;
cv.style.width = W + 'px';
cv.style.height = H + 'px';
ctx.scale(dpr, dpr);

function water(bgH) {
    var bg = ctx.createLinearGradient(0, 0, 0, bgH);
    bg.addColorStop(0, '#a8e2f2');
    bg.addColorStop(1, '#5fb6d8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, bgH);
}

function label(text, x, y, size, color) {
    ctx.fillStyle = color || '#24505f';
    ctx.font = '700 ' + (size || 13) + 'px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(text, x, y);
}

function render() {
    ctx.clearRect(0, 0, W, H);
    water(H);

    if (GRID) {
        for (var g = 0; g < 12; g++) {
            ctx.save();
            ctx.translate((g % 4) * CELL_W + CELL_W / 2, Math.floor(g / 4) * CELL_H + CELL_H / 2);
            art.draw(ctx, {
                speciesId: 'gold_fish', L: 110, t: 20 + g * 0.08, phase: 0, dir: 1,
                tilt: 0, roll: 0, wag: 1.1, belly: 0.5, growth: 100, detail: true
            });
            ctx.restore();
        }
        return;
    }

    if (ALL) {
        var list = lib.all;
        for (var i = 0; i < list.length; i++) {
            var sp = list[i];
            var y0 = 12 + i * 150;
            label(sp.name + '  ' + sp.rarity + ' · ' + sp.id, 8, y0 + 2, 12);
            for (var k = 0; k < 3; k++) {
                ctx.save();
                ctx.translate(150 + k * 300, y0 + 86);
                art.draw(ctx, {
                    speciesId: sp.id, L: 72, t: 20 + k * 0.10, phase: 0.4, dir: 1,
                    tilt: 0, roll: 0, wag: 0.9, belly: 0.6, growth: 100, detail: true,
                    glow: sp.rarity === 'SSR'
                });
                ctx.restore();
            }
        }
        return;
    }

    for (var r = 0; r < HEROES.length; r++) {
        var id = HEROES[r];
        var sp2 = lib.speciesById(id);
        label(sp2.name + ' · ' + id, 8, 6 + r * CELL_H, 12);
        for (var c = 0; c < ACTIONS.length; c++) {
            var act = ACTIONS[c];
            var cx = c * CELL_W + CELL_W / 2;
            var cy = r * CELL_H + CELL_H / 2 + 12;
            ctx.save();
            ctx.translate(cx, cy);
            var opt = {
                speciesId: id, L: 66, t: 20.3, phase: 0.6, dir: 1, tilt: 0, roll: 0,
                belly: 0.5, growth: 100, detail: true
            };
            for (var key in act.o) opt[key] = act.o[key];
            art.draw(ctx, opt);
            ctx.restore();
            if (r === 0) label(act.label, c * CELL_W + 8, 6, 12, '#1d4452');
        }
    }
}

render();
setTimeout(render, 400);
