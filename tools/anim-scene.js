/* ============================================================
 * tools/anim-scene.js · 游动动画抽帧对照（只在浏览器里跑）
 *
 * 同一条鱼按不同时间点各画一帧，排成一行，用来核对：
 *   · 摆尾的波是不是从头往尾推
 *   · 片与片之间有没有接缝 / 撕裂
 *   · 幅度是不是合适（太小像没动，太大像果冻）
 *
 * 第一、二行是缸里的实际尺寸（L=80 比缸里略大，方便看）；
 * 第三行放大到 L=150，专门找接缝。
 *
 * 生成：PREVIEW_ENTRY=tools/anim-scene.js PREVIEW_OUT=anim.bundle.js node tools/build-preview.js
 * 打开：tools/anim-scene.html
 * ============================================================ */

var art = require('../render/fishart.js');

var ROWS = [
    { id: 'gold_fish', L: 80, n: 8, cw: 170 },
    { id: 'gold_koi', L: 80, n: 8, cw: 170 },
    { id: 'gold_fish', L: 150, n: 4, cw: 340 }
];
var W = 0;
for (var i = 0; i < ROWS.length; i++) W = Math.max(W, ROWS[i].n * ROWS[i].cw);
var RH = [170, 170, 320];
var H = RH[0] + RH[1] + RH[2];

var dpr = 2;
var cv = document.createElement('canvas');

/* ?grid=1：12 帧摆成 4x3，给 tools/anim-gif.py 截一张图后切成 GIF */
var Q = new URLSearchParams(location.search);
var GRID = Q.get('grid') === '1';
var CELL_W = 260;
var CELL_H = 240;
if (GRID) {
    W = CELL_W * 4;
    H = CELL_H * 3;
}
cv.width = W * dpr;
cv.height = H * dpr;
cv.style.width = W + 'px';
cv.style.height = H + 'px';
document.body.appendChild(cv);
var ctx = cv.getContext('2d');
ctx.scale(dpr, dpr);

function water(bgH) {
    var bg = ctx.createLinearGradient(0, 0, 0, bgH);
    bg.addColorStop(0, '#a8e2f2');
    bg.addColorStop(1, '#5fb6d8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, bgH);
}

function render() {
    ctx.clearRect(0, 0, W, H);
    water(H);

    if (GRID) {
        for (var g = 0; g < 12; g++) {
            ctx.save();
            ctx.translate((g % 4) * CELL_W + CELL_W / 2, Math.floor(g / 4) * CELL_H + CELL_H / 2);
            art.draw(ctx, {
                speciesId: 'gold_fish',
                L: 120,
                t: 20 + g * 0.08,
                phase: 0,
                dir: 1,
                tilt: 0,
                roll: 0,
                wag: 1.1,
                belly: 0.5,
                growth: 100,
                detail: true
            });
            ctx.restore();
        }
        return;
    }

    var top = 0;
    for (var r = 0; r < ROWS.length; r++) {
        var row = ROWS[r];
        for (var i = 0; i < row.n; i++) {
            ctx.save();
            ctx.translate(i * row.cw + row.cw / 2, top + RH[r] / 2);
            art.draw(ctx, {
                speciesId: row.id,
                L: row.L,
                t: 20 + i * 0.06,
                phase: 0,
                dir: 1,
                tilt: 0,
                roll: 0,
                wag: 0.9,
                belly: 0.5,
                growth: 100,
                detail: true
            });
            ctx.restore();
        }
        ctx.fillStyle = '#24505f';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(row.id + '  L=' + row.L, 6, top + 14);
        top += RH[r];
    }
}

render();
setTimeout(render, 800);
