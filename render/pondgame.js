/* ============================================================
 * render/pondgame.js · 抛竿钓鱼浮层（0.32.0，参考百鬼夜行）
 *
 * 暖阳手绘风，和鱼缸 / 鱼塘 / 运动会同一套语言：
 *   奶油底 + 大池塘（手绘池塘图铺底，没有图回退水波荷叶）
 *   鱼从右往左游过，按稀有度带一圈柔和光环
 *   点水面抛竿：鱼竿从池边甩出弧线，落点溅起水花
 *     - 空竿 / 脱钩 / 鱼苗 都在落点上方飘字（珍珠贝只从运动会拿，不在这里出）
 *   底部信息条：剩余抛竿 / 倒计时 / 已钓到 + 最近结果
 *   结算：战利品卡（鱼苗列表 + 再钓一次 / 回鱼塘）
 *
 * 只读 session.pondGame 画图，逻辑全在 core/pondgame.js。
 * ============================================================ */

var C = require('./canvas.js');
var U = require('./util.js');
var Th = require('./theme.js');
var TT = Th.T;
var L = require('../ui/layout.js');
var cfg = require('../config/index.js');
var pondCore = require('../core/pond.js');
var pondGame = require('../core/pondgame.js');
var fishLib = require('../core/fish.js');
var art = require('./fishart.js');
var sprite = require('./sprite.js');

var W = C.W;
var H = C.H;
var FG = cfg.pond.game || {};
var RATE_COL = { R: '#8fd0b4', SR: '#f0c66a', SSR: '#f29a7c' };

/* ---------------- 基础绘制工具 ---------------- */

function rr(ctx, x, y, w, h, r) {
    Th.rr(ctx, x, y, w, h, r);
}

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function font(ctx, size, weight) {
    ctx.font = (weight || '700') + ' ' + size + 'px ' + TT.font;
}

function text(ctx, str, x, y, size, color, align, weight, maxW) {
    font(ctx, size, weight || '700');
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || TT.text;
    var s = str;
    if (maxW != null && U.fitText) s = U.fitText(ctx, String(str), maxW);
    ctx.fillText(s, x, y);
}

function outlined(ctx, str, x, y, size, fill, ink, lw, align) {
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    Th.textOutlined(ctx, str, x, y, size, fill || TT.textOnDark, ink || TT.ink, lw || 2.4);
}

function circleFill(ctx, cx, cy, r, fill) {
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(0, r), 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
}

function drawFishAt(ctx, speciesId, growth, x, y, size, o) {
    o = o || {};
    ctx.save();
    ctx.translate(x, y);
    if (o.scale) ctx.scale(o.scale, o.scale);
    if (o.alpha != null) ctx.globalAlpha *= o.alpha;
    art.draw(ctx, {
        speciesId: speciesId,
        L: size,
        t: o.t || 0,
        phase: o.phase || 0,
        dir: o.dir || 1,
        tilt: o.tilt || 0,
        roll: o.roll || 0,
        wag: o.wag == null ? 0.7 : o.wag,
        dash: o.dash || 0,
        dance: o.dance || 0,
        chew: o.chew || 0,
        belly: 0.6,
        growth: growth == null ? 60 : growth,
        evo: 0,
        detail: true,
        noBlink: !!o.noBlink
    });
    ctx.restore();
}

/* ---------------- 背景 ---------------- */

function drawBackdrop(ctx, t) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    U.stop(g, 0, '#fdf3d9');
    U.stop(g, 0.45, '#eaf2d6');
    U.stop(g, 1, '#c6dfae');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    /* 缓慢上浮的泡泡 */
    ctx.save();
    for (var i = 0; i < 12; i++) {
        var bx = (i * 83 + 17) % W;
        var span = H + 60;
        var by = H + 30 - ((i * 101 + t * (8 + (i % 4) * 4)) % span);
        var br = 2.5 + (i % 4) * 1.7;
        ctx.beginPath();
        ctx.arc(bx + Math.sin(t * 0.8 + i) * 8, by, br, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
    }
    ctx.restore();
}

function drawCloseBtn(ctx) {
    var r = L.pondGameCloseRect();
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: TT.greyTop, bottom: TT.greyBottom, deep: TT.greyDeep,
        r: r.w / 2, depth: 2, ink: TT.ink, lw: 2.2, gloss: false
    });
    text(ctx, '✕', r.x + r.w / 2, r.y + r.h / 2 + 2, 15, TT.text, 'center', '800');
}

function drawButton(ctx, r, label, sub, opt) {
    opt = opt || {};
    var on = opt.enabled !== false;
    var pal = opt.pal || (on ? 'yellow' : 'grey');
    var top, bottom, deep, ink, fill, inkTxt;
    if (!on) {
        top = TT.greyTop; bottom = TT.greyBottom; deep = TT.greyDeep;
        ink = 'rgba(90,59,49,0.35)'; fill = TT.textSoft; inkTxt = TT.textSoft;
    } else if (pal === 'green') {
        top = TT.greenTop; bottom = TT.greenBottom; deep = TT.greenDeep;
        ink = '#2b6b55'; fill = '#fffdf6'; inkTxt = '#2b6b55';
    } else if (pal === 'sky') {
        top = '#b0d99b'; bottom = '#6ea95c'; deep = 'rgba(44,84,36,0.28)';
        ink = '#3f6a2e'; fill = '#fffdf6'; inkTxt = '#3f6a2e';
    } else if (pal === 'card') {
        top = TT.cardTop; bottom = TT.cardBottom; deep = TT.cardDeep;
        ink = TT.ink; fill = TT.text; inkTxt = TT.text;
    } else {
        top = TT.yellowTop; bottom = TT.yellowBottom; deep = TT.yellowDeep;
        ink = '#5f1e18'; fill = '#fffdf6'; inkTxt = '#5f1e18';
    }
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: top, bottom: bottom, deep: deep,
        r: Math.min(20, r.h * 0.42), depth: on ? 4 : 3,
        ink: ink, lw: on ? 2.4 : 2, gloss: on
    });
    var cy = r.y + r.h / 2;
    if (sub) {
        if (fill === TT.text) text(ctx, label, r.x + r.w / 2, cy - 8, 15, fill, 'center', '800', r.w - 12);
        else outlined(ctx, label, r.x + r.w / 2, cy - 8, 15, fill, inkTxt, 2.2);
        text(ctx, sub, r.x + r.w / 2, cy + 11, 9.5,
            fill === TT.text ? TT.textSoft : (on ? 'rgba(255,255,255,0.92)' : TT.textSoft),
            'center', '600', r.w - 10);
    } else {
        if (fill === TT.text) text(ctx, label, r.x + r.w / 2, cy + 1, 15, fill, 'center', '800', r.w - 12);
        else outlined(ctx, label, r.x + r.w / 2, cy + 1, 16, fill, inkTxt, 2.4);
    }
}

/* ---------------- 池塘 ---------------- */

function drawWater(ctx, r, t) {
    ctx.save();
    rr(ctx, r.x, r.y, r.w, r.h, 22);
    ctx.clip();

    /* 优先用「空池塘」手绘图铺底（无鱼，给游动的鱼精灵留位置）；没有图时回退到水波 + 荷叶 */
    if (!sprite.drawCover(ctx, 'bg_pondplay', r.x, r.y, r.w, r.h)) {
        var g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
        U.stop(g, 0, '#b6e9df');
        U.stop(g, 0.5, '#7acdd2');
        U.stop(g, 1, '#3f9ab5');
        ctx.fillStyle = g;
        ctx.fillRect(r.x, r.y, r.w, r.h);

        /* 水波 */
        ctx.strokeStyle = 'rgba(255,255,255,0.32)';
        ctx.lineWidth = 1.6;
        for (var w = 0; w < 5; w++) {
            var wy = r.y + 46 + w * 80;
            ctx.beginPath();
            for (var x = 0; x <= r.w; x += 10) {
                var yy = wy + Math.sin(x / r.w * 9.4 + t * 1.1 + w) * 5;
                if (x === 0) ctx.moveTo(r.x + x, yy);
                else ctx.lineTo(r.x + x, yy);
            }
            ctx.stroke();
        }
        /* 荷叶 */
        var pads = [[0.14, 0.18, 24], [0.84, 0.36, 18], [0.36, 0.86, 20], [0.72, 0.78, 15]];
        for (var p = 0; p < pads.length; p++) {
            var px = r.x + r.w * pads[p][0];
            var py = r.y + r.h * pads[p][1];
            var pr = pads[p][2];
            ctx.beginPath();
            U.ellipse(ctx, px, py, pr, pr * 0.52, -0.15);
            ctx.fillStyle = 'rgba(86,168,116,0.92)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(208,244,220,0.7)';
            ctx.lineWidth = 1.4;
            ctx.stroke();
        }
    }

    /* 让水面更通透：一层淡淡的水色 + 流动的暖阳波光 */
    ctx.fillStyle = 'rgba(140,220,226,0.10)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#fffdf0';
    ctx.lineWidth = 3;
    for (var k = 0; k < 4; k++) {
        var rx = r.x + r.w * (0.14 + k * 0.23) + Math.sin(t * 0.7 + k * 1.7) * 12;
        ctx.beginPath();
        ctx.moveTo(rx, r.y + 14);
        ctx.lineTo(rx + 26, r.y + r.h * 0.55);
        ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
}

function drawPondFrame(ctx, r) {
    /* 圆角外框 + 内高光 */
    rr(ctx, r.x, r.y, r.w, r.h, 22);
    ctx.strokeStyle = 'rgba(90,59,49,0.22)';
    ctx.lineWidth = 5;
    ctx.stroke();
    rr(ctx, r.x, r.y, r.w, r.h, 22);
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    rr(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 19);
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
}

/* 鱼在塘里的视觉：稀有度光环 + 鱼身 + 受惊 / 被钓走姿态 */
function drawFish(ctx, state, game, f, t) {
    var r = game.area;
    if (f.x < r.x - 36 || f.x > r.x + r.w + 36) return;
    var size = clamp(32 + f.growth * 0.16, 36, 52);
    var caught = f.state === 'caught';
    var flee = f.state === 'flee';
    var alpha = 1;
    var lift = 0;
    if (caught) {
        lift = Math.max(0, 0.5 - f.stateT) * 90;
        alpha = clamp(f.stateT / 0.5, 0, 1);
    }

    ctx.save();
    /* 水里的一圈柔和投影 */
    if (!caught) {
        ctx.beginPath();
        U.ellipse(ctx, f.x, f.baseY + size * 0.42, size * 0.56, size * 0.20, 0);
        ctx.fillStyle = 'rgba(24,74,96,0.16)';
        ctx.fill();
    }
    /* 稀有度光环：R 淡绿 / SR 金 / SSR 珊瑚 */
    var rc = RATE_COL[f.rarity] || RATE_COL.R;
    ctx.beginPath();
    ctx.arc(f.x, f.y - lift, size * 0.72 + Math.sin(t * 3 + f.bob) * 1.5, 0, Math.PI * 2);
    ctx.fillStyle = rc;
    ctx.globalAlpha = (f.rarity === 'R' ? 0.16 : 0.26) * alpha;
    ctx.fill();
    ctx.globalAlpha = 1;

    drawFishAt(ctx, f.speciesId, f.growth, f.x, f.y - lift, size, {
        t: t + f.bob,
        phase: f.bob,
        dir: f.dir,
        tilt: flee ? -0.14 : caught ? 0.22 : 0,
        wag: flee ? 1.25 : 0.9,
        dash: flee ? 0.5 : 0,
        alpha: alpha,
        scale: caught ? 1 + Math.max(0, 0.5 - f.stateT) * 0.5 : 1
    });
    /* 脱钩受惊：鱼身后两条速度线 */
    if (flee) {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        for (var k = 0; k < 2; k++) {
            var ly = f.y - 5 + k * 10;
            ctx.beginPath();
            ctx.moveTo(f.x + 16 + k * 5, ly);
            ctx.lineTo(f.x + 34 + k * 7, ly);
            ctx.stroke();
        }
    }
    ctx.restore();
}

/* 抛竿：鱼竿从池塘底边中间甩向落点，落水后激起涟漪 + 飘字 */
function drawShots(ctx, state, game, t) {
    var r = game.area;
    var originX = r.x + r.w / 2;
    var originY = r.y + r.h - 4;

    for (var i = 0; i < game.shots.length; i++) {
        var s = game.shots[i];
        if (!s.done) {
            var p = clamp(s.t / s.dur, 0, 1);
            /* 弧线：起点在池底，落点 s.x/s.y，中间拱起 */
            var arc = Math.sin(p * Math.PI) * 72;
            var bx = originX + (s.x - originX) * p;
            var by = originY + (s.y - originY) * p - arc;
            /* 鱼线 */
            ctx.save();
            ctx.strokeStyle = 'rgba(255,253,240,0.85)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(originX, originY);
            ctx.quadraticCurveTo(originX + (s.x - originX) * p * 0.4, originY - 26, bx, by);
            ctx.stroke();
            /* 竿尖一小段 */
            ctx.strokeStyle = '#8a5a36';
            ctx.lineWidth = 3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(originX + 28, originY + 6);
            ctx.lineTo(originX + 6, originY - 12);
            ctx.stroke();
            /* 浮漂（红白小球） */
            circleFill(ctx, bx, by, 6.5, '#fffdf6');
            circleFill(ctx, bx, by - 2.2, 4.2, '#ff7a6b');
            ctx.strokeStyle = TT.ink;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(bx, by, 6.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            continue;
        }

        /* 落水涟漪 */
        var age = s.age || 0;
        if (age < 1.1) {
            var k = age / 1.1;
            ctx.save();
            for (var w = 0; w < 2; w++) {
                var rr2 = 10 + k * 44 + w * 12;
                ctx.beginPath();
                U.ellipse(ctx, s.x, s.y, rr2, rr2 * 0.42, 0);
                ctx.strokeStyle = 'rgba(255,255,255,' + (0.7 * (1 - k) * (w ? 0.6 : 1)).toFixed(3) + ')';
                ctx.lineWidth = 2;
                ctx.stroke();
            }
            ctx.restore();
        }
        drawShotResult(ctx, s, age, state, game, t);
    }
}

function drawShotResult(ctx, s, age, state, game, t) {
    var res = s.result;
    if (!res) return;
    if (age > 1.1) return;
    var fade = clamp((1.1 - age) / 0.35, 0, 1);
    var py = s.y - 30 - age * 26;
    ctx.save();
    ctx.globalAlpha = fade;
    if (res.kind === 'fish') {
        /* 金色小星星 */
        for (var i = 0; i < 4; i++) {
            var ang = t * 2 + i * 1.57;
            var sx = s.x + Math.cos(ang) * (20 + age * 22);
            var sy = py + Math.sin(ang) * (12 + age * 14);
            circleFill(ctx, sx, sy, 2.6, i % 2 ? '#ffe38a' : '#fffdf0');
        }
        outlined(ctx, '钓到 ' + res.name + '鱼苗!', s.x, py - 12, 14, '#fffdf6', '#3f6a2e', 2.4);
        text(ctx, '成长 ' + Math.round(res.growth) + '%', s.x, py + 6, 10, '#fffdf6', 'center', '800');
    } else if (res.kind === 'escape') {
        outlined(ctx, '脱钩了…', s.x, py, 13, '#fffdf6', '#6a4a3a', 2.2);
    } else if (res.kind === 'bag_full') {
        outlined(ctx, '鱼篓满了!', s.x, py, 13, '#fffdf6', '#a04a32', 2.2);
    } else {
        outlined(ctx, '空竿', s.x, py, 13, '#fffdf6', '#6a5a4a', 2.2);
    }
    ctx.restore();
}

function drawPond(ctx, state, game, t) {
    var r = game.area;
    /* 池塘投影 */
    ctx.save();
    ctx.shadowColor = 'rgba(90,70,40,0.18)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    rr(ctx, r.x, r.y, r.w, r.h, 22);
    ctx.fillStyle = '#8fd3d8';
    ctx.fill();
    ctx.restore();

    drawWater(ctx, r, t);

    /* 鱼与抛竿都裁剪在池内（浮漂弧线在池内，飘字在池内上方） */
    ctx.save();
    rr(ctx, r.x, r.y, r.w, r.h, 22);
    ctx.clip();
    var i;
    for (i = 0; i < game.fish.length; i++) drawFish(ctx, state, game, game.fish[i], t);
    drawShots(ctx, state, game, t);
    ctx.restore();

    drawPondFrame(ctx, r);

    /* 池顶操作提示条（半透明小胶囊） */
    if (game.phase === 'play') {
        var tip = '点水面抛竿 · 预判鱼游到的位置 · 命中后 ' +
            Math.round(((FG.captureRate && FG.captureRate.R) || 0.28) * 100) + '% 上钩';
        ctx.save();
        var tw = Math.min(r.w - 36, 262);
        var tx = r.x + (r.w - tw) / 2;
        var ty = r.y + 12;
        rr(ctx, tx, ty, tw, 26, 13);
        ctx.fillStyle = 'rgba(255,251,240,0.90)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,59,49,0.35)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        text(ctx, tip, tx + tw / 2, ty + 13, 9.5, TT.text, 'center', '700', tw - 16);
        ctx.restore();
    }
}

/* ---------------- 底部信息条 ---------------- */

function drawInfo(ctx, state, game, t) {
    var r = L.pondGameInfoRect();
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: TT.cardTop, bottom: TT.cardBottom, deep: TT.cardDeep,
        r: 18, depth: 3, ink: TT.ink, lw: 2.2, gloss: false
    });

    var tLeft = Math.max(0, game.duration - game.t);
    var fishN = game.caught.length;
    var colW = (r.w - 24) / 3;
    var y0 = r.y + 19;
    var vals = [
        { k: '剩余抛竿', v: game.castsLeft + ' / ' + (FG.castsPerRun || 20), c: game.castsLeft <= 3 ? TT.coral : TT.text },
        { k: '剩余时间', v: tLeft.toFixed(1) + 's', c: tLeft <= 5 ? TT.coral : TT.text },
        { k: '已钓到', v: fishN + ' 条鱼苗', c: fishN > 0 ? TT.goldDeep : TT.text }
    ];
    for (var k = 0; k < vals.length; k++) {
        var cx = r.x + 12 + colW * (k + 0.5);
        text(ctx, vals[k].k, cx, y0, 9.5, TT.textSoft, 'center', '700');
        text(ctx, vals[k].v, cx, y0 + 16, 13, vals[k].c, 'center', '800', colW - 10);
        if (k > 0) {
            ctx.strokeStyle = 'rgba(90,59,49,0.16)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(r.x + 12 + colW * k, r.y + 10);
            ctx.lineTo(r.x + 12 + colW * k, r.y + 42);
            ctx.stroke();
        }
    }

    /* 最近一次结果 / 默认提示 */
    var last = game.last;
    var msg, mc;
    if (last) {
        msg = last.text;
        mc = last.kind === 'fish' ? '#2f8f68' : TT.textSoft;
    } else {
        msg = '空竿 / 脱钩也扣 1 个鱼饵 · 时间到或 20 竿抛完自动收竿';
        mc = TT.textSoft;
    }
    text(ctx, msg, r.x + r.w / 2, r.y + r.h - 13, 10, mc, 'center', '700', r.w - 24);
}

/* ---------------- 结算卡 ---------------- */

function drawResult(ctx, state, game, t) {
    /* 半透明遮罩 */
    ctx.fillStyle = 'rgba(46,34,22,0.44)';
    ctx.fillRect(0, 0, W, H);

    var c = L.pondGameEndCardRect();
    ctx.save();
    ctx.shadowColor = 'rgba(60,40,20,0.28)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
    rr(ctx, c.x, c.y, c.w, c.h, 24);
    ctx.fillStyle = '#fffbf0';
    ctx.fill();
    ctx.restore();
    rr(ctx, c.x, c.y, c.w, c.h, 24);
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    var fishN = game.caught.length;

    /* 标题 */
    outlined(ctx, game.ended === 'bag' ? '鱼篓满了' : '收竿啦!', c.x + c.w / 2, c.y + 34, 22, TT.text, '#fffdf6', 2.8);
    var sub = game.ended === 'time' ? '时间到了 · 没抛完的鱼饵留在背包里'
        : game.ended === 'bag' ? '鱼篓装不下了 · 先回仓库放缸或卖几条'
            : '这一场的 ' + (FG.castsPerRun || 20) + ' 竿抛完了';
    text(ctx, sub, c.x + c.w / 2, c.y + 58, 10.5, TT.textSoft, 'center', '600', c.w - 40);

    /* 统计三格 */
    var sy = c.y + 78;
    var stats = [
        { k: '抛竿', v: String(game.casts) },
        { k: '命中', v: String(game.hits) },
        { k: '钓到鱼苗', v: fishN + ' 条' }
    ];
    var sw = (c.w - 40) / 3;
    for (var s = 0; s < stats.length; s++) {
        var sx = c.x + 20 + sw * (s + 0.5);
        text(ctx, stats[s].k, sx, sy, 9.5, TT.textSoft, 'center', '700');
        text(ctx, stats[s].v, sx, sy + 18, 15, TT.text, 'center', '800');
    }

    /* 分隔线 */
    ctx.strokeStyle = 'rgba(90,59,49,0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(c.x + 20, c.y + 112);
    ctx.lineTo(c.x + c.w - 20, c.y + 112);
    ctx.stroke();

    /* 战利品列表 */
    var listTop = c.y + 122;
    var btnTop = c.y + c.h - 16 - 46;
    var room = btnTop - 26 - listTop;
    var rowH = 38;
    var maxRows = Math.max(2, Math.floor(room / rowH));
    var list = game.caught || [];
    var shown = list.slice(0, list.length > maxRows ? maxRows - 1 : maxRows);
    if (!shown.length) {
        text(ctx, '这次一条也没钓到…', c.x + c.w / 2, listTop + 46, 13, TT.text, 'center', '800');
        text(ctx, '等鱼游到落点附近再抛竿，别让饵白费', c.x + c.w / 2, listTop + 68, 10.5, TT.textSoft, 'center', '600', c.w - 44);
    } else {
        for (var k = 0; k < shown.length; k++) {
            var it = shown[k];
            var ry = listTop + k * rowH;
            rr(ctx, c.x + 18, ry, c.w - 36, rowH - 6, 12);
            ctx.fillStyle = k % 2 ? 'rgba(255,244,214,0.75)' : 'rgba(236,246,228,0.75)';
            ctx.fill();
            art.drawThumb(ctx, it.speciesId, c.x + 26, ry + 2, 34, rowH - 10, { t: t, phase: k, growth: 30 });
            text(ctx, it.name + ' · 鱼苗', c.x + 68, ry + (rowH - 6) / 2 - 1, 12.5, TT.text, 'left', '800');
            text(ctx, Math.round(it.growth) + '%', c.x + c.w - 32, ry + (rowH - 6) / 2, 11.5,
                (RATE_COL[it.rarity] || TT.textSoft), 'right', '800');
        }
        if (list.length > shown.length) {
            text(ctx, '…还有 ' + (list.length - shown.length) + ' 件，都已放进仓库',
                c.x + c.w / 2, listTop + shown.length * rowH + 8, 10, TT.textSoft, 'center', '600');
        } else {
            /* 战利品少的时候卡片下半截偏空：挂一枚「首件战利品」小徽章，顺便点题 */
            var listBottom = listTop + shown.length * rowH;
            var freeH = (btnTop - 28) - listBottom;
            if (freeH >= 76) {
                var first = shown[0];
                var iy = listBottom + freeH / 2;
                circleFill(ctx, c.x + c.w / 2, iy, 38, 'rgba(255,234,184,0.62)');
                circleFill(ctx, c.x + c.w / 2, iy, 31, 'rgba(255,249,232,0.92)');
                ctx.strokeStyle = 'rgba(90,59,49,0.28)';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(c.x + c.w / 2, iy, 38, 0, Math.PI * 2);
                ctx.stroke();
                art.drawThumb(ctx, first.speciesId, c.x + c.w / 2 - 34, iy - 32, 68, 64,
                    { t: t, phase: 0.2, growth: 30 });
                /* 小星星点缀 */
                circleFill(ctx, c.x + c.w / 2 - 52, iy - 26, 3, '#ffe38a');
                circleFill(ctx, c.x + c.w / 2 + 50, iy + 22, 2.6, '#ffd27a');
                circleFill(ctx, c.x + c.w / 2 + 42, iy - 34, 2.2, '#fff0b8');
            }
        }
    }

    /* 按钮上方小提示 */
    text(ctx, '鱼苗已放进仓库，放缸养大或卖掉都行', c.x + c.w / 2, btnTop - 14, 9.5,
        TT.textSoft, 'center', '600', c.w - 44);

    /* 按钮 */
    var b0 = L.pondGameEndBtnRect(0);
    var b1 = L.pondGameEndBtnRect(1);
    var canGo = pondGame.canEnter(state).ok;
    drawButton(ctx, b0, '再钓一次', canGo ? '再下场抛 ' + (FG.castsPerRun || 20) + ' 竿' : '鱼饵不足 ' + (FG.minBait || 20) + ' 个',
        { pal: 'green', enabled: canGo });
    drawButton(ctx, b1, '回鱼塘', '', { pal: 'yellow' });
}

/* ---------------- 入口 ---------------- */

function draw(ctx, state, session) {
    var g = session && session.pondGame;
    if (!g || !g.open) return;
    var t = (state && state.t) || 0;

    ctx.save();
    ctx.globalAlpha = 1;
    drawBackdrop(ctx, t);

    var bait = pondCore.baitOf(state);
    var tLeft = Math.max(0, g.duration - g.t);
    outlined(ctx, '抛竿钓鱼', 18, L.FG_TOP + 12, 19, TT.text, '#fffdf6', 2.6, 'left');
    text(ctx, '鱼饵 ×' + bait + ' · 剩余 ' + g.castsLeft + ' 竿 · ' + tLeft.toFixed(1) + 's',
        18, L.FG_TOP + 32, 10.5, TT.textSoft, 'left', '600');
    drawCloseBtn(ctx);

    drawPond(ctx, state, g, t);
    if (g.phase === 'play') drawInfo(ctx, state, g, t);
    else drawResult(ctx, state, g, t);

    ctx.restore();
}

module.exports = {
    draw: draw
};
