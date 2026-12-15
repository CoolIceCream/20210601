/* ============================================================
 * render/chest.js · 开宝箱特效（买鱼苗抽到鱼的全屏演出）
 *
 * 买鱼苗前脚刚扣钱、鱼已经进缸，这里补一段「开箱」演出：
 *   0.00–0.45  宝箱从天上掉下来，落地弹两下
 *   0.45–1.00  箱体左右抖动蓄力，箱缝漏出金光
 *   1.00–1.50  盖子「啵」地弹开：光束 + 闪屏 + 星星彩带炸开
 *   1.20–1.90  抽到的鱼从箱子里跳出来，绕一圈停在光晕里
 *   1.55 起    品质横幅弹出（普通 / 稀有 / 传说 / 传奇）
 *   3.60       自动关闭；期间点一下屏幕可提前跳过
 *
 * 状态挂在 session.chest，不进存档；渲染层只读不改。
 * ============================================================ */

var C = require('./canvas.js');
var U = require('./util.js');
var Th = require('./theme.js');
var TT = Th.T;
var art = require('./fishart.js');
var fishLib = require('../core/fish.js');

var W = C.W;
var H = C.H;

var DUR = 3.6;
var T_LAND = 0.45;
var T_SHAKE_END = 1.0;
var T_OPEN = 1.0;
var T_REVEAL = 1.18;   /* 点早了直接跳到这里 */
var T_BANNER = 1.55;

var RARITY = {
    R: { name: '普通鱼苗', top: '#9fe8cb', bottom: '#4fc59a', deep: '#237a5c', glow: '140,230,180', stars: 1 },
    SR: { name: '稀有鱼苗', top: '#a8d8ff', bottom: '#5aa8f0', deep: '#22608f', glow: '140,205,255', stars: 2 },
    SSR: { name: '传说鱼苗', top: '#ffc08a', bottom: '#ff8a4a', deep: '#a8481c', glow: '255,190,120', stars: 3 },
    LEGEND: { name: '传奇鱼苗', top: '#ffe38a', bottom: '#ffb32e', deep: '#9a6412', glow: '255,225,130', stars: 4 }
};

/* 彩带粒子：固定种子，逐帧按 t 算位置，不用存数组 */
var PARTS = (function () {
    var out = [];
    var cols = ['#ffd95e', '#ff8fa6', '#7fe0c0', '#8fd0ff', '#ffffff', '#ffb36b'];
    for (var i = 0; i < 28; i++) {
        var spread = (i - 13.5) / 13.5;
        out.push({
            ang: -Math.PI / 2 + spread * 1.25 + (((i * 37) % 11) - 5) * 0.018,
            spd: 78 + (i % 5) * 26,
            r: 3 + (i % 3) * 1.9,
            col: cols[i % cols.length],
            rot: i * 0.83,
            sq: i % 2 === 0
        });
    }
    return out;
})();

function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
function lerp(a, b, p) { return a + (b - a) * p; }
function easeOutCubic(p) { var q = 1 - p; return 1 - q * q * q; }
function easeOutBack(p) {
    var c1 = 1.70158, c3 = c1 + 1;
    var q = p - 1;
    return 1 + c3 * q * q * q + c1 * q * q;
}
function easeInOut(p) { return p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p); }

/* ---------------- 宝箱本体 ---------------- */

function drawChest(ctx, cx, cy, s, openK, t) {
    var ink = '#5a3b31';

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);

    /* 落地的影子 */
    ctx.beginPath();
    U.ellipse(ctx, 0, 52, 62, 12, 0);
    ctx.fillStyle = 'rgba(60,40,30,0.22)';
    ctx.fill();

    /* 箱内金光（开盖后透出来） */
    if (openK > 0.05) {
        var ig = ctx.createRadialGradient(0, -10, 2, 0, -10, 96);
        U.stop(ig, 0, 'rgba(255,244,190,' + (0.85 * openK) + ')');
        U.stop(ig, 0.55, 'rgba(255,214,110,' + (0.35 * openK) + ')');
        U.stop(ig, 1, 'rgba(255,214,110,0)');
        ctx.fillStyle = ig;
        ctx.beginPath();
        ctx.arc(0, -10, 96, 0, 6.2832);
        ctx.fill();
    }

    /* ---- 箱体 ---- */
    var bg = ctx.createLinearGradient(0, -8, 0, 46);
    U.stop(bg, 0, '#f2a660');
    U.stop(bg, 1, '#cb7838');
    Th.rr(ctx, -58, -8, 116, 54, 14);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    /* 木纹竖线 */
    ctx.save();
    Th.rr(ctx, -58, -8, 116, 54, 14);
    ctx.clip();
    ctx.strokeStyle = 'rgba(120,62,24,0.24)';
    ctx.lineWidth = 2;
    for (var i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 26, -8);
        ctx.lineTo(i * 26, 46);
        ctx.stroke();
    }
    /* 底边暗部 */
    ctx.fillStyle = 'rgba(120,62,24,0.20)';
    ctx.fillRect(-60, 34, 120, 14);
    ctx.restore();

    /* 两条金属包边 */
    for (var b = 0; b < 2; b++) {
        var bx = b === 0 ? -58 : 42;
        var gg = ctx.createLinearGradient(bx, 0, bx + 16, 0);
        U.stop(gg, 0, '#ffe27e');
        U.stop(gg, 0.5, '#ffcb4b');
        U.stop(gg, 1, '#e39b24');
        Th.rr(ctx, bx, -8, 16, 54, 4);
        ctx.fillStyle = gg;
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.4;
        ctx.stroke();
    }

    /* ---- 打开时的箱口内壁 ---- */
    if (openK > 0.1) {
        ctx.save();
        ctx.globalAlpha = clamp01((openK - 0.1) / 0.4);
        ctx.beginPath();
        U.ellipse(ctx, 0, -6, 52, 13, 0);
        ctx.fillStyle = '#8a4b22';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.beginPath();
        U.ellipse(ctx, 0, -5, 44, 9, 0);
        var inG = ctx.createLinearGradient(0, -14, 0, 4);
        U.stop(inG, 0, '#fff2b0');
        U.stop(inG, 1, '#ffc24d');
        ctx.fillStyle = inG;
        ctx.fill();
        ctx.restore();
    }

    /* ---- 箱盖（绕后沿铰链转开） ---- */
    ctx.save();
    ctx.translate(0, -8);
    ctx.rotate(-openK * 0.58);
    ctx.translate(0, -openK * 14);
    ctx.translate(0, 8);

    var lg = ctx.createLinearGradient(0, -48, 0, -6);
    U.stop(lg, 0, '#ffb873');
    U.stop(1, '#e08b46');
    ctx.beginPath();
    ctx.moveTo(-60, -8);
    ctx.lineTo(-60, -24);
    ctx.quadraticCurveTo(-58, -48, -28, -49);
    ctx.lineTo(28, -49);
    ctx.quadraticCurveTo(58, -48, 60, -24);
    ctx.lineTo(60, -8);
    ctx.closePath();
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    /* 箱盖上的高光条 */
    ctx.beginPath();
    ctx.moveTo(-42, -38);
    ctx.quadraticCurveTo(-22, -44, 6, -44);
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();

    /* 箱盖金边 */
    var lg2 = ctx.createLinearGradient(0, -20, 0, -8);
    U.stop(lg2, 0, '#ffe27e');
    U.stop(lg2, 1, '#e8a02e');
    Th.rr(ctx, -60, -19, 120, 11, 4);
    ctx.fillStyle = lg2;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();

    /* ---- 锁扣：开盖时弹走 ---- */
    var lockP = clamp01(openK * 1.6);
    ctx.save();
    ctx.translate(0, lerp(0, -6, lockP));
    ctx.rotate(lockP * 0.5);
    ctx.globalAlpha = 1 - lockP * 0.55;
    var kg = ctx.createLinearGradient(0, -18, 0, 10);
    U.stop(kg, 0, '#ffe27e');
    U.stop(1, '#e8a02e');
    Th.rr(ctx, -13, -15, 26, 26, 7);
    ctx.fillStyle = kg;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.8;
    ctx.stroke();
    /* 锁孔：一颗小爱心，可爱一点 */
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(-6, -1, -3.4, -6, 0, -2.6);
    ctx.bezierCurveTo(3.4, -6, 6, -1, 0, 4);
    ctx.closePath();
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.restore();

    ctx.restore();
}

/* ---------------- 光束 ---------------- */

function drawRays(ctx, cx, cy, t, k, rgb) {
    if (k <= 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var R = Math.min(W, H) * 0.86;
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.35);
    var n = 9;
    for (var i = 0; i < n; i++) {
        var a = i * Math.PI * 2 / n;
        var w = 0.16 + (i % 2) * 0.07;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a - w) * R, Math.sin(a - w) * R);
        ctx.lineTo(Math.cos(a + w) * R, Math.sin(a + w) * R);
        ctx.closePath();
        var g = ctx.createRadialGradient(0, 0, 8, 0, 0, R);
        U.stop(g, 0, 'rgba(' + rgb + ',' + (0.34 * k) + ')');
        U.stop(g, 0.45, 'rgba(' + rgb + ',' + (0.09 * k) + ')');
        U.stop(g, 0.85, 'rgba(' + rgb + ',0)');
        ctx.fillStyle = g;
        ctx.fill();
    }
    ctx.restore();
}

/* ---------------- 彩带与星星 ---------------- */

function drawConfetti(ctx, cx, cy, t, since) {
    var p = clamp01((t - since) / 1.25);
    if (p <= 0) return;
    var e = easeOutCubic(p);
    var fade = 1 - p * p;
    ctx.save();
    for (var i = 0; i < PARTS.length; i++) {
        var c = PARTS[i];
        var dist = c.spd * e * (1 + (i % 3) * 0.16);
        var x = cx + Math.cos(c.ang) * dist * 1.55;
        var y = cy - 6 + Math.sin(c.ang) * dist * 1.35 + 100 * p * p;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(c.rot + t * (5 + i % 4));
        ctx.globalAlpha = fade;
        ctx.fillStyle = c.col;
        if (c.sq) {
            U.roundRect(ctx, -c.r, -c.r * 0.55, c.r * 2, c.r * 1.1, c.r * 0.4);
            ctx.fill();
        } else {
            ctx.beginPath();
            ctx.arc(0, 0, c.r * 0.85, 0, 6.2832);
            ctx.fill();
        }
        ctx.restore();
    }
    ctx.restore();
}

function drawSparkStar(ctx, x, y, r, alpha, color) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
        var ang = -Math.PI / 2 + i * Math.PI / 4 + 0.35;
        var rr = i % 2 === 0 ? r : r * 0.32;
        var px = Math.cos(ang) * rr;
        var py = Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color || '#fff3b0';
    ctx.fill();
    ctx.restore();
}

/* ---------------- 入口 ---------------- */

/* 发起一次开箱演出 */
function start(rarity, speciesId, speciesName) {
    return {
        rarity: rarity,
        speciesId: speciesId,
        speciesName: speciesName || '',
        t: 0,
        dur: DUR
    };
}

function draw(ctx, state, session) {
    var c = session && session.chest;
    if (!c || c.t == null) return;

    var t = c.t;
    var info = RARITY[c.rarity] || RARITY.R;
    var cx = W / 2;
    var cy = H * 0.47;

    var fadeIn = clamp01(t / 0.22);
    ctx.save();

    /* 暖棕遮罩：压暗到只剩轮廓，让宝箱和光束跳出来 */
    ctx.fillStyle = 'rgba(46,32,26,' + (0.88 * fadeIn) + ')';
    ctx.fillRect(0, 0, W, H);

    /* 开盖瞬间全屏闪一下 */
    if (t >= T_OPEN && t < T_OPEN + 0.28) {
        var fp = 1 - (t - T_OPEN) / 0.28;
        ctx.fillStyle = 'rgba(255,247,214,' + (0.55 * fp) + ')';
        ctx.fillRect(0, 0, W, H);
    }

    /* 光晕 */
    var glowK = clamp01((t - 0.15) / 0.4) * (t > T_OPEN ? 1 : 0.45);
    if (glowK > 0) {
        var gg = ctx.createRadialGradient(cx, cy - 8, 10, cx, cy - 8, 230);
        U.stop(gg, 0, 'rgba(' + info.glow + ',' + (0.30 * glowK) + ')');
        U.stop(gg, 1, 'rgba(' + info.glow + ',0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(cx, cy - 8, 230, 0, 6.2832);
        ctx.fill();
    }

    /* 开盖之后：光束 + 彩带（画在箱子底下） */
    var openK = clamp01((t - T_OPEN) / 0.45);
    var openEase = easeOutBack(openK);
    var openVisual = clamp01(openEase);
    if (t >= T_OPEN) {
        drawRays(ctx, cx, cy - 10, t, clamp01((t - T_OPEN) / 0.35), info.glow);
    }
    drawConfetti(ctx, cx, cy - 8, t, T_OPEN + 0.06);

    /* 箱子落下的位置 */
    var dropP = clamp01(t / T_LAND);
    var dropY = lerp(-H * 0.28, 0, easeOutBack(dropP));
    /* 落地后的 squash */
    var landT = t - T_LAND;
    var squash = 0;
    if (landT > 0 && landT < 0.35) {
        squash = Math.sin(landT / 0.35 * Math.PI * 2) * 0.06 * (1 - landT / 0.35);
    }
    /* 蓄力抖动 */
    var shake = 0;
    if (t > T_LAND && t < T_SHAKE_END) {
        var sp = (t - T_LAND) / (T_SHAKE_END - T_LAND);
        shake = Math.sin(t * 46) * (2.5 + 5 * sp);
    }
    var shakeRot = (t > T_LAND && t < T_SHAKE_END) ? Math.sin(t * 38) * 0.035 * (0.4 + (t - T_LAND) * 1.4) : 0;

    /* 开盖瞬间的震屏 */
    var shakeY = 0;
    if (t >= T_OPEN && t < T_OPEN + 0.25) {
        shakeY = Math.sin(t * 70) * 3.5 * (1 - (t - T_OPEN) / 0.25);
    }

    /* 箱缝金光：蓄力时越来越亮 */
    if (t > T_LAND && t < T_OPEN) {
        var leak = clamp01((t - T_LAND) / (T_SHAKE_END - T_LAND));
        var lx = cx + shake;
        var lg2 = ctx.createLinearGradient(0, cy - 16, 0, cy - 2);
        U.stop(lg2, 0, 'rgba(255,240,170,0)');
        U.stop(lg2, 0.5, 'rgba(255,240,170,' + (0.8 * leak) + ')');
        U.stop(lg2, 1, 'rgba(255,240,170,0)');
        ctx.fillStyle = lg2;
        ctx.fillRect(lx - 58, cy - 18, 116, 14);
    }

    /* 宝箱本体 */
    var chestScale = 1 + squash;
    ctx.save();
    ctx.translate(cx + shake * 0.6, cy + dropY + shakeY);
    ctx.rotate(shakeRot);
    ctx.scale(chestScale, 1 - squash * 0.7);
    drawChest(ctx, 0, 0, 1, openVisual, t);
    ctx.restore();

    /* ---- 鱼从箱子里跳出来 ---- */
    if (t >= T_REVEAL - 0.05) {
        var rp = clamp01((t - (T_REVEAL - 0.05)) / 0.62);
        var re = easeOutBack(rp);
        var fishX = cx + Math.sin(t * 1.6) * 8 * clamp01((t - T_REVEAL) / 0.4);
        var fishY = lerp(cy - 14, cy - 108, easeOutCubic(rp)) + Math.sin(t * 2.2) * 5;
        var fishScale = 0.25 + 0.75 * re;

        /* 鱼身后的光环 */
        var halo = ctx.createRadialGradient(fishX, fishY, 4, fishX, fishY, 78);
        U.stop(halo, 0, 'rgba(255,246,200,0.75)');
        U.stop(halo, 0.55, 'rgba(' + info.glow + ',0.35)');
        U.stop(halo, 1, 'rgba(' + info.glow + ',0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(fishX, fishY, 78, 0, 6.2832);
        ctx.fill();

        ctx.save();
        ctx.translate(fishX, fishY);
        ctx.scale(fishScale, fishScale);
        art.draw(ctx, {
            speciesId: c.speciesId,
            L: 88,
            t: t,
            phase: 0.5,
            dir: 1,
            tilt: Math.sin(t * 2.2) * 0.08,
            wag: 0.95,
            belly: 0.85,
            growth: 100,
            evo: 0,
            detail: true
        });
        ctx.restore();

        /* 绕鱼转的小星星 */
        if (t > T_REVEAL) {
            for (var si = 0; si < 5; si++) {
                var sa = t * 1.5 + si * 1.256;
                var sr = 58 + 6 * Math.sin(t * 2 + si);
                var tw = 0.4 + 0.45 * Math.sin(t * 4 + si * 1.3);
                if (tw > 0.1) {
                    drawSparkStar(ctx, fishX + Math.cos(sa) * sr, fishY + Math.sin(sa) * sr * 0.72,
                        3 + tw * 3.2, tw, '#fff4b8');
                }
            }
        }
    }

    /* ---- 品质横幅 ---- */
    if (t >= T_BANNER) {
        var bp = clamp01((t - T_BANNER) / 0.32);
        var be = easeOutBack(bp);
        var sp = fishLib.speciesById(c.speciesId);
        var name = c.speciesName || (sp && sp.name) || '';
        var label = name + ' · ' + info.name;

        ctx.save();
        ctx.translate(cx, cy + 134);
        ctx.scale(be, be);

        ctx.font = '800 16px ' + TT.font;
        var tw2 = ctx.measureText(label).width;
        var bw = Math.max(170, tw2 + 56);

        /* 星星行 */
        for (var st = 0; st < info.stars; st++) {
            var sx = (st - (info.stars - 1) / 2) * 18;
            drawSparkStar(ctx, sx, -42, 7, 1, '#ffd95e');
        }

        Th.jelly(ctx, -bw / 2, -19, bw, 40, {
            top: info.top, bottom: info.bottom, deep: 'rgba(90,59,49,0.30)',
            r: 20, depth: 4, ink: TT.ink, lw: TT.lineLw
        });
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        Th.textOutlined(ctx, label, 0, 1.5, 16, TT.textOnDark, TT.ink, 3.4);
        ctx.restore();
    }

    /* ---- 底部提示 ---- */
    if (t > 0.9) {
        var ha = clamp01((t - 0.9) / 0.4) * (0.65 + 0.35 * Math.sin(t * 4));
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 13px ' + TT.font;
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(46,32,26,0.85)';
        var hintTxt = t < T_REVEAL ? '点击跳过' : '点击继续';
        ctx.strokeText(hintTxt, cx, H - 96);
        ctx.fillStyle = 'rgba(255,246,225,' + ha + ')';
        ctx.fillText(hintTxt, cx, H - 96);
    }

    ctx.restore();
}

/* 点击处理：返回 true 表示已消费（由触摸层调用） */
function tap(session) {
    var c = session.chest;
    if (!c) return false;
    if (c.t < T_REVEAL) {
        c.t = T_REVEAL;
    } else {
        session.chest = null;
    }
    return true;
}

module.exports = {
    DUR: DUR,
    T_REVEAL: T_REVEAL,
    start: start,
    draw: draw,
    tap: tap
};
