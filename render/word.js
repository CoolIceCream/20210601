/* ============================================================
 * render/word.js · 词牌阵 · 词条对战浮层（1.2.0）
 *
 * 暖阳手绘风：整屏手绘木桌背景（bg_wordtable，没有图则回退暖色渐变）。
 * 上方：我方 / 对手总分条 + 胜场圆点；对手词库 5 张小牌；我方牌阵 5 个槽；
 *       当前牌型 / 预估分条；3 张来自自己词条库的待选牌；底部词条库说明。
 * 5 轮后：赢了先弹「抽对手一张词条」浮层 → 结算卡（比分、牌阵、奖励鱼苗）。
 *
 * 只读 session.word 画图，逻辑 / 结算都在 core/word.js 与 ui/touch.js。
 * ============================================================ */

var C = require('./canvas.js');
var U = require('./util.js');
var Th = require('./theme.js');
var TT = Th.T;
var L = require('../ui/layout.js');
var cfg = require('../config/index.js');
var wordCore = require('../core/word.js');
var fishLib = require('../core/fish.js');
var sprite = require('./sprite.js');
var art = require('./fishart.js');

var W = C.W;
var H = C.H;
var WC = cfg.word;

/* 各「路」的暖调配色（与鱼苗页 / 手绘背景同一套奶油 + 蜂蜜黄 + 嫩绿） */
var ROAD_PAL = {
    wealth: { top: '#ffe9ac', bottom: '#f4bd5f', deep: '#b9791f', ink: '#9a6412' },
    grow: { top: '#e3f2c8', bottom: '#b2d88b', deep: '#4a7a30', ink: '#44702c' },
    breed: { top: '#ffe1dd', bottom: '#f5aeaa', deep: '#b85a5c', ink: '#a04c50' },
    war: { top: '#dceefb', bottom: '#9cc9ec', deep: '#2f6a9c', ink: '#336a96' },
    dragon: { top: '#f2e2fb', bottom: '#cfa6ee', deep: '#6b3fa0', ink: '#603a92' }
};

/* 等级文字色（比 cfg.traits.lvColor 深一点，奶油底上更清楚） */
var LV_TXT = ['#7a746a', '#4d8a5b', '#3d7fa8', '#7d55a8', '#a8791a'];

/* ---------------- 基础工具 ---------------- */

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v) {
    return clamp(v, 0, 1);
}

function easeOutCubic(p) {
    var q = 1 - p;
    return 1 - q * q * q;
}

function fmtNum(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fmtMult(m) {
    return (Math.round(m * 100) / 100).toString();
}

function font(ctx, size, weight) {
    ctx.font = (weight || '700') + ' ' + size + 'px ' + TT.font;
}

function text(ctx, str, x, y, size, color, align, weight, maxW) {
    font(ctx, size, weight || '700');
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || TT.text;
    var s = String(str);
    if (maxW != null && U.fitText) s = U.fitText(ctx, s, maxW);
    ctx.fillText(s, x, y);
}

function softOutlined(ctx, str, x, y, size, fill, align, lw) {
    ctx.save();
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    Th.textOutlined(ctx, String(str), x, y, size, fill || TT.text, '#fffdf6', lw || 2.6);
    ctx.restore();
}

/** 中文按字折行（measureText 宽度，调用前需设好 font） */
function wrapLines(ctx, str, maxW) {
    var s = String(str || '');
    var lines = [];
    var cur = '';
    for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i);
        if (cur && ctx.measureText(cur + ch).width > maxW) {
            lines.push(cur);
            cur = ch;
        } else {
            cur += ch;
        }
    }
    if (cur) lines.push(cur);
    return lines;
}

function roadPal(card) {
    return ROAD_PAL[card.road] || ROAD_PAL.wealth;
}

function roadGlyph(card) {
    var road = wordCore.findRoad(card.road);
    return road ? road.glyph : '？';
}

function miniPattern(ev) {
    if (!ev) return '';
    var s = ev.pattern.name + ' ×' + fmtMult(ev.pattern.mult);
    return s;
}

/* ---------------- 背景 / 头部 ---------------- */

function drawFallbackBg(ctx, t) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    U.stop(g, 0, '#fff5e2');
    U.stop(g, 0.55, '#f7e2bd');
    U.stop(g, 1, '#ecd0a2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = '#c99a5c';
    ctx.lineWidth = 2;
    for (var i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(W * 0.5, H * 0.58, 90 + i * 38 + Math.sin((t || 0) * 0.6 + i) * 3, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();
}

function drawBackground(ctx, t) {
    if (!sprite.drawCover(ctx, 'bg_wordtable', 0, 0, W, H)) {
        drawFallbackBg(ctx, t);
    }
    ctx.save();
    ctx.fillStyle = 'rgba(255,249,235,0.16)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
}

function drawCloseBtn(ctx) {
    var r = L.wordCloseRect();
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: TT.greyTop, bottom: TT.greyBottom, deep: TT.greyDeep,
        r: r.w / 2, depth: 2, ink: TT.ink, lw: TT.lineLw, gloss: false
    });
    Th.label(ctx, '✕', r.x + r.w / 2, r.y + r.h / 2, 15, 'onLight');
}

function drawHeader(ctx, state, run) {
    var hasEmblem = sprite.drawFit(ctx, 'bg_wordemblem', 10, L.WD_TOP - 1, 42, 42);
    var tx = hasEmblem ? 58 : 20;
    softOutlined(ctx, '词牌阵 · 词条对战', tx, L.WD_TOP + 13, 19, TT.text, 'left', 3.2);

    var left = wordCore.attemptsLeft(state, Date.now());
    var limit = WC.dailyLimit || 3;
    var sub;
    if (run.phase === 'done') sub = '本局已结算 · 今日剩余 ' + left + '/' + limit;
    else if (run.phase === 'steal') sub = '5 轮结束 · 胜利抽牌中';
    else sub = '第 ' + Math.min(WC.picks || 5, run.round + 1) + '/' + (WC.picks || 5) + ' 轮 · 今日剩余 ' + left + '/' + limit;
    softOutlined(ctx, sub, tx + 1, L.WD_TOP + 34, 10.5, TT.textSoft, 'left', 2.2);

    drawCloseBtn(ctx);
}

/* ---------------- 总分条 ---------------- */

function drawWinDot(ctx, cx, cy, state, t, idx) {
    /* state: 'win' | 'lose' | 'todo' */
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 4.6, 0, Math.PI * 2);
    if (state === 'win') {
        ctx.fillStyle = '#f0b03a';
        ctx.fill();
        ctx.strokeStyle = TT.ink;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx - 1.2, cy - 1.2, 1.3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fill();
    } else if (state === 'lose') {
        ctx.fillStyle = TT.inkSoft;
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,59,49,0.45)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
    } else {
        ctx.fillStyle = 'rgba(255,253,246,0.55)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,59,49,0.32)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
    }
    ctx.restore();
}

function drawScoreboard(ctx, state, run, t) {
    var r = L.wordScoreRect();
    var cx = r.x + r.w / 2;
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: 'rgba(255,252,244,0.95)', bottom: 'rgba(250,235,206,0.95)',
        deep: 'rgba(120,70,40,0.16)', r: 16, depth: 2, ink: TT.inkSoft, lw: 2, gloss: false
    });

    var evP = run.hand.length ? wordCore.evaluate(run.hand) : null;
    var evN = run.npcHand.length ? wordCore.evaluate(run.npcHand) : null;
    var pScore = evP ? evP.score : 0;
    var nScore = evN ? evN.score : 0;

    /* 左：我方 */
    text(ctx, '我方', r.x + 14, r.y + 15, 10, TT.textSoft, 'left', '700');
    text(ctx, fmtNum(pScore), r.x + 14, r.y + 37, 20, TT.text, 'left', '800', r.w / 2 - 35);
    /* 右：对手 */
    var npcName = (run.npc && run.npc.name) || '对手';
    text(ctx, '对手 · ' + npcName, r.x + r.w - 14, r.y + 15, 10, TT.textSoft, 'right', '700', r.w / 2 - 35);
    text(ctx, fmtNum(nScore), r.x + r.w - 14, r.y + 37, 20, TT.coral, 'right', '800', r.w / 2 - 35);

    /* 中：轮次 + 胜场圆点 */
    var roundNo = Math.min(WC.picks || 5, run.hand.length);
    var midTop = run.phase === 'pick'
        ? '第 ' + (run.round + 1) + '/' + (WC.picks || 5) + ' 轮 · 胜场 ' + (run.wins || 0)
        : (run.phase === 'steal' ? '5 轮结束 · 胜场 ' + (run.wins || 0) : '对局结束 · 胜场 ' + (run.wins || 0));
    text(ctx, midTop, cx, r.y + 15, 10, TT.textSoft, 'center', '700', r.w * 0.44);

    var hist = run.history || [];
    var dotGap = 13;
    var startX = cx - dotGap * 2;
    for (var i = 0; i < 5; i++) {
        var st = i < hist.length ? (hist[i].win ? 'win' : 'lose') : 'todo';
        drawWinDot(ctx, startX + i * dotGap, r.y + 38, st, t, i);
    }
}

/* ---------------- 小牌 / 迷你牌 ---------------- */

/** 紧凑小牌（对手词库 / 结算双排用）：44x54 左右 */
function drawTinyCard(ctx, r, card, t, idx, opt) {
    opt = opt || {};
    var pal = roadPal(card);
    var lv = card.lv;
    var rad = Math.max(8, Math.round(r.h * 0.16));
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: '#fffdf7', bottom: '#fbeed6', deep: TT.cardDeep,
        r: rad, depth: 2, ink: TT.ink, lw: 2, gloss: false
    });

    var bandH = Math.round(r.h * 0.42);
    ctx.save();
    Th.rr(ctx, r.x + 1.4, r.y + 1.4, r.w - 2.8, bandH, Math.max(0, rad - 1.4));
    ctx.clip();
    var g = ctx.createLinearGradient(0, r.y, 0, r.y + bandH);
    U.stop(g, 0, pal.top);
    U.stop(g, 1, pal.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, bandH);
    ctx.restore();
    ctx.save();
    Th.rr(ctx, r.x, r.y, r.w, r.h, rad);
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    var cx = r.x + r.w / 2;
    /* 路字 */
    var gr = Math.min(8.5, r.w * 0.19);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, r.y + bandH * 0.5, gr, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf6';
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    text(ctx, roadGlyph(card), cx, r.y + bandH * 0.5 + 0.5, Math.max(8.5, gr * 1.15), pal.ink, 'center', '800');

    /* 词条名 */
    text(ctx, wordCore.traitName(card.traitId), cx, r.y + r.h * 0.66, Math.max(9, Math.min(11, r.w * 0.23)),
        TT.text, 'center', '800', r.w - 5);

    /* 等级 */
    var lvCol = (cfg.traits.lvColor && cfg.traits.lvColor[lv - 1]) || '#8a8f9c';
    text(ctx, wordCore.lvLabel(lv), cx, r.y + r.h - 8.5, 8.5, LV_TXT[lv - 1] || lvCol, 'center', '800');

    if (opt.highlight) {
        var pulse = 0.55 + 0.45 * Math.sin((t || 0) * 4.2);
        ctx.save();
        ctx.globalAlpha = 0.35 + 0.35 * pulse;
        Th.rr(ctx, r.x - 1.5, r.y - 1.5, r.w + 3, r.h + 3, rad + 2);
        ctx.strokeStyle = '#f0a63a';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
    }
}

/** 牌阵槽里的小牌（玩家 5 槽） */
function drawMiniCard(ctx, r, card, t, idx) {
    var pal = roadPal(card);
    var lv = card.lv;
    var rad = Math.max(10, Math.round(r.h * 0.13));
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: '#fffdf7', bottom: '#fbeed6', deep: TT.cardDeep,
        r: rad, depth: 3, ink: TT.ink, lw: 2.2, gloss: false
    });

    var bandH = Math.round(r.h * 0.40);
    ctx.save();
    Th.rr(ctx, r.x + 1.4, r.y + 1.4, r.w - 2.8, bandH, Math.max(0, rad - 1.4));
    ctx.clip();
    var g = ctx.createLinearGradient(0, r.y, 0, r.y + bandH);
    U.stop(g, 0, pal.top);
    U.stop(g, 1, pal.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, bandH);
    ctx.restore();
    ctx.save();
    Th.rr(ctx, r.x, r.y, r.w, r.h, rad);
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    /* 路徽 */
    var cx = r.x + r.w / 2;
    var gy = r.y + r.h * 0.20;
    var gr = Math.max(8.5, r.h * 0.115);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, gy, gr, 0, Math.PI * 2);
    var gg = ctx.createLinearGradient(0, gy - gr, 0, gy + gr);
    U.stop(gg, 0, '#fffdf6');
    U.stop(gg, 1, pal.top);
    ctx.fillStyle = gg;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = Math.max(1.7, gr * 0.16);
    ctx.stroke();
    ctx.restore();
    text(ctx, roadGlyph(card), cx, gy + 0.5, Math.round(gr * 1.08), pal.ink, 'center', '800');

    /* 词条名 */
    var nameY = r.y + r.h * 0.57;
    text(ctx, wordCore.traitName(card.traitId), cx, nameY, Math.max(10.5, Math.min(12.5, r.w * 0.18)),
        TT.text, 'center', '800', r.w - 6);

    /* 等级小胶囊 */
    var capW = Math.min(r.w - 8, 34);
    var capH = 15;
    var capY = r.y + r.h - capH - Math.max(4, Math.round(r.h * 0.06));
    var lvBg = (cfg.traits.lvBg && cfg.traits.lvBg[lv - 1]) || 'rgba(120,100,88,0.14)';
    var lvCol = (cfg.traits.lvColor && cfg.traits.lvColor[lv - 1]) || '#8a8f9c';
    ctx.save();
    Th.rr(ctx, cx - capW / 2, capY, capW, capH, capH / 2);
    ctx.fillStyle = '#fffdf6';
    ctx.fill();
    ctx.fillStyle = lvBg;
    ctx.fill();
    ctx.strokeStyle = lvCol;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();
    text(ctx, wordCore.lvLabel(lv) + '级', cx, capY + capH / 2, 8.5, LV_TXT[lv - 1] || TT.text, 'center', '800');
}

/* ---------------- 对手词库行 ---------------- */

function drawNpcRow(ctx, state, run, t) {
    var ly = L.WD_NPC_LABEL_Y;
    text(ctx, '对手词库', 16, ly + 7, 10.5, TT.textSoft, 'left', '800');
    var rc = wordCore.roundCfg(run.phase === 'pick' ? run.round : 4);
    var tag = rc && rc.tag ? '难度 · ' + rc.tag : '';
    var cnt = (run.npcHand || []).length;
    text(ctx, tag + ' · 已出 ' + cnt + '/5', W - 16, ly + 7, 10, TT.textSoft, 'right', '700');

    for (var i = 0; i < 5; i++) {
        var r = L.wordNpcCardRect(i);
        var card = run.npcHand[i];
        if (card) {
            var isLast = run.lastRound && i === run.npcHand.length - 1 && run.phase === 'pick' && (run.t || 0) < 1.2;
            drawTinyCard(ctx, r, card, t, i, { highlight: isLast });
            continue;
        }
        ctx.save();
        Th.rr(ctx, r.x, r.y, r.w, r.h, 9);
        ctx.fillStyle = 'rgba(255,250,236,0.28)';
        ctx.fill();
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = TT.inkSoft;
        ctx.stroke();
        ctx.restore();
        text(ctx, '?', r.x + r.w / 2, r.y + r.h / 2, 13, TT.inkSoft, 'center', '800');
    }
}

/* ---------------- 我方牌阵槽 ---------------- */

function drawSlots(ctx, run, t) {
    for (var i = 0; i < (WC.picks || 5); i++) {
        var r = L.wordSlotRect(i);
        var card = run.hand[i];
        if (card) {
            var isLast = run.lastRound && run.phase === 'pick' && i === run.hand.length - 1 && (run.t || 0) < 1.0;
            if (isLast) {
                ctx.save();
                var pulse = 0.5 + 0.5 * Math.sin((t || 0) * 4.2);
                ctx.globalAlpha = 0.30 + 0.35 * pulse;
                Th.rr(ctx, r.x - 1.5, r.y - 1.5, r.w + 3, r.h + 3, Math.max(10, Math.round(r.h * 0.13)) + 2);
                ctx.strokeStyle = '#f0a63a';
                ctx.lineWidth = 2.4;
                ctx.stroke();
                ctx.restore();
            }
            drawMiniCard(ctx, r, card, t, i);
            continue;
        }
        var isNext = run.phase === 'pick' && i === run.hand.length;
        ctx.save();
        Th.rr(ctx, r.x, r.y, r.w, r.h, Math.max(10, Math.round(r.h * 0.13)));
        ctx.fillStyle = isNext ? 'rgba(255,250,236,0.42)' : 'rgba(255,250,236,0.22)';
        ctx.fill();
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = isNext ? 2.2 : 1.5;
        var pulse2 = 0.65 + 0.25 * Math.sin((t || 0) * 4.2);
        ctx.strokeStyle = isNext ? 'rgba(224,162,60,' + pulse2.toFixed(2) + ')' : TT.inkSoft;
        ctx.stroke();
        ctx.restore();
        var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        if (isNext) {
            ctx.save();
            ctx.globalAlpha = 0.55 + 0.25 * Math.sin((t || 0) * 4.2);
            ctx.beginPath();
            ctx.arc(cx, cy, Math.min(13, r.w * 0.21), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(224,162,60,0.26)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(160,110,40,0.65)';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.restore();
            text(ctx, '+', cx, cy + 0.5, 17, TT.goldDeep, 'center', '800');
        } else {
            text(ctx, String(i + 1), cx, cy, 11, TT.inkSoft, 'center', '800');
        }
    }
}

/* ---------------- 当前牌型条 / 待选牌 ---------------- */

function comboSub(run, preview) {
    if (!preview) {
        return '每轮 3 选 1 · 当前牌阵总分实时和对手比较';
    }
    var parts = [];
    if (preview.goldLv > 0) parts.push('金鳞 +' + Math.round((preview.goldMult - 1) * 100) + '%');
    if (preview.sanCai) parts.push('三才 ×' + preview.sanCaiMult);
    if (preview.dragonCount > 0) parts.push('化龙 ×' + preview.dragonMult);
    if (preview.twinCopies > 0) parts.push('双生 +' + preview.twinCopies + ' 张');
    if (!parts.length) return '筹码 ' + preview.chips + ' · 倍率 ×' + fmtMult(preview.mult);
    return parts.join(' · ');
}

function drawCombo(ctx, state, run, t) {
    var r = L.wordComboRect();
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: 'rgba(255,251,240,0.94)', bottom: 'rgba(250,235,206,0.94)',
        deep: 'rgba(120,70,40,0.16)', r: 16, depth: 2, ink: TT.inkSoft, lw: 2, gloss: false
    });

    var evP = run.hand.length ? wordCore.evaluate(run.hand) : null;
    var evN = run.npcHand.length ? wordCore.evaluate(run.npcHand) : null;

    if (run.phase !== 'pick') {
        text(ctx, '五轮已结束 · 最终分 我方 ' + fmtNum(evP ? evP.score : 0) +
            ' : 对手 ' + fmtNum(evN ? evN.score : 0),
            r.x + 14, r.y + r.h / 2, 12, TT.text, 'left', '800', r.w - 28);
        return;
    }

    if (evP) {
        text(ctx, '牌型 ' + evP.pattern.name + ' ×' + fmtMult(evP.pattern.mult),
            r.x + 14, r.y + 14, 13, TT.text, 'left', '800', r.w * 0.58);
        text(ctx, '当前 ' + fmtNum(evP.score) + ' 分',
            r.x + r.w - 14, r.y + 14, 12.5, TT.goldDeep, 'right', '800');
        text(ctx, comboSub(run, evP), r.x + 14, r.y + 30, 10, TT.textSoft, 'left', '600', r.w * 0.62);
        text(ctx, '对手 ' + fmtNum(evN ? evN.score : 0) + ' 分', r.x + r.w - 14, r.y + 30, 10, TT.coral, 'right', '700');
    } else {
        text(ctx, '五轮对战 · 比最终总分', r.x + 14, r.y + 14, 13, TT.text, 'left', '800', r.w - 28);
        text(ctx, comboSub(run, null), r.x + 14, r.y + 30, 10, TT.textSoft, 'left', '600', r.w - 28);
    }
}

/** 待选的词条大牌（来自自己的词条库） */
function drawOfferCard(ctx, r, card, idx, t) {
    var lv = card.lv;
    var cx = r.x + r.w / 2;
    var rad = 16;
    var pal = roadPal(card);

    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: '#fffdf8', bottom: '#fbeed5', deep: TT.cardDeep,
        r: rad, depth: 5, ink: TT.ink, lw: TT.lineLw, gloss: false
    });

    var bandH = Math.round(r.h * 0.335);
    ctx.save();
    Th.rr(ctx, r.x + 1.6, r.y + 1.6, r.w - 3.2, bandH, Math.max(0, rad - 1.6));
    ctx.clip();
    var g = ctx.createLinearGradient(0, r.y, 0, r.y + bandH);
    U.stop(g, 0, pal.top);
    U.stop(g, 1, pal.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, bandH);
    ctx.beginPath();
    ctx.arc(r.x + r.w - 6, r.y + 4, 22, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.fill();
    ctx.restore();
    ctx.save();
    Th.rr(ctx, r.x, r.y, r.w, r.h, rad);
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = TT.lineLw;
    ctx.stroke();
    ctx.restore();

    /* 路徽 */
    var badgeR = Math.min(16, r.w * 0.145);
    var by = r.y + r.h * 0.095;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, by, badgeR, 0, Math.PI * 2);
    var gg = ctx.createLinearGradient(0, by - badgeR, 0, by + badgeR);
    U.stop(gg, 0, '#fffdf6');
    U.stop(gg, 1, pal.top);
    ctx.fillStyle = gg;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = Math.max(1.9, badgeR * 0.16);
    ctx.stroke();
    ctx.restore();
    text(ctx, roadGlyph(card), cx, by + 0.5, Math.round(badgeR * 1.06), pal.ink, 'center', '800');

    /* 词条名 */
    var nameY = r.y + bandH - 14;
    text(ctx, wordCore.traitName(card.traitId), cx, nameY, Math.min(21, r.w * 0.19),
        TT.text, 'center', '800', r.w - 12);

    /* 等级胶囊 */
    var capW = 60, capH = 22;
    var capY = r.y + bandH + 10;
    var lvBg = (cfg.traits.lvBg && cfg.traits.lvBg[lv - 1]) || 'rgba(120,100,88,0.14)';
    var lvCol = (cfg.traits.lvColor && cfg.traits.lvColor[lv - 1]) || '#8a8f9c';
    ctx.save();
    Th.rr(ctx, cx - capW / 2, capY, capW, capH, capH / 2);
    ctx.fillStyle = lvBg;
    ctx.fill();
    ctx.strokeStyle = lvCol;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
    text(ctx, '等级 ' + wordCore.lvLabel(lv), cx, capY + capH / 2, 11, LV_TXT[lv - 1] || TT.text, 'center', '800');

    /* 分隔线 */
    var dy = capY + capH + 12;
    ctx.save();
    ctx.strokeStyle = 'rgba(90,59,49,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r.x + 16, dy);
    ctx.lineTo(r.x + r.w - 16, dy);
    ctx.stroke();
    ctx.restore();

    /* 效果文案（按字数折行，最多 3 行） */
    var desc = wordCore.cardDesc(card.traitId, lv);
    font(ctx, 11, '700');
    var lines = wrapLines(ctx, desc, r.w - 18);
    if (lines.length > 3) {
        lines = lines.slice(0, 3);
        lines[2] = U.fitText ? U.fitText(ctx, lines[2] + '…', r.w - 18) : lines[2];
    }
    var lineH = 15.5;
    var ly = dy + 16;
    for (var i = 0; i < lines.length; i++) {
        text(ctx, lines[i], cx, ly + i * lineH, 11, TT.text, 'center', '700', r.w - 16);
    }

    /* 牌底：等级筹码 */
    text(ctx, '等级筹码 +' + (lv * (WC.levelChip || 20)), cx, r.y + r.h - 19, 10, TT.textSoft, 'center', '700');

    /* 呼吸高光 */
    var glow = 0.5 + 0.5 * Math.sin((t || 0) * 2.2 + idx * 1.3);
    ctx.save();
    ctx.globalAlpha = 0.10 + 0.06 * glow;
    Th.rr(ctx, r.x + 5, r.y + 5, r.w - 10, r.h - 10, rad - 4);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
}

function drawFooter(ctx, state, run) {
    var tr = L.wordFootTipRect();
    Th.jelly(ctx, tr.x, tr.y, tr.w, tr.h, {
        top: 'rgba(255,251,240,0.90)', bottom: 'rgba(250,236,208,0.90)',
        deep: 'rgba(120,70,40,0.14)', r: 14, depth: 2, ink: TT.inkSoft, lw: 1.8, gloss: false
    });
    var libN = run.libCount || 0;
    text(ctx, '你的词条库 ' + libN + ' 张 · 来自已养小鱼的词条', tr.x + 12, tr.y + 14, 11.5, TT.text, 'left', '800', tr.w - 22);
    text(ctx, '每轮 3 选 1 · 赢了抽对手 1 张 · 奖励鱼苗按胜场定稀有度', tr.x + 12, tr.y + 30, 9.5, TT.textSoft, 'left', '600', tr.w - 22);
}

function drawGapHelp(ctx, run) {
    var bottom = L.WD_CARD_Y + L.WD_CARD_H;
    var gap = L.WD_FOOT_Y - bottom;
    if (gap < 96) return;
    var midY = (bottom + L.WD_FOOT_Y) / 2;
    ctx.save();
    ctx.globalAlpha = 0.20;
    sprite.drawFit(ctx, 'bg_wordemblem', W / 2 - 46, midY - 78, 92, 92);
    ctx.restore();
    softOutlined(ctx, '每轮比当前牌阵总分 · 5 轮后比最终总分', W / 2, midY + 28, 11, TT.textSoft, 'center', 2.4);
    softOutlined(ctx, '胜场 0-2 得 R 鱼苗 · 3-4 得 SR · 5 胜得 SSR', W / 2, midY + 46, 11, TT.textSoft, 'center', 2.4);
}

/* ---------------- 胜利抽牌浮层 ---------------- */

function drawSteal(ctx, state, run, t) {
    var c = L.wordStealCardBoxRect();
    var cx = c.x + c.w / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(58,36,22,0.52)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    var p = clamp01((run.stealAnim || 0) / 0.24);
    var e = easeOutCubic(p);
    ctx.save();
    ctx.globalAlpha = 0.25 + 0.75 * e;
    ctx.translate(0, (1 - e) * 16);

    Th.jelly(ctx, c.x, c.y, c.w, c.h, {
        top: '#fffdf7', bottom: '#fbe9c9', deep: TT.cardDeep,
        r: 22, depth: 6, ink: TT.ink, lw: TT.lineLw, gloss: false
    });

    text(ctx, '胜利！抽一张对手的词条', cx, c.y + 28, 17, TT.goldDeep, 'center', '800', c.w - 30);
    text(ctx, '对手牌阵的 5 张牌 · 选 1 张加入你的词条库', cx, c.y + 50, 10, TT.textSoft, 'center', '600', c.w - 30);

    for (var i = 0; i < 5; i++) {
        var r = L.wordStealCardRect(i);
        var card = run.npcHand[i];
        if (!card) continue;
        drawMiniCard(ctx, r, card, t, i);
        /* 轻微呼吸高光，提示可点 */
        var glow = 0.5 + 0.5 * Math.sin((t || 0) * 2.4 + i * 0.9);
        ctx.save();
        ctx.globalAlpha = 0.16 + 0.22 * glow;
        Th.rr(ctx, r.x + 4, r.y + 4, r.w - 8, r.h - 8, 10);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
    }

    var skip = L.wordStealSkipRect();
    Th.button(ctx, skip, '不要了，直接结算', '', {
        pal: 'grey', enabled: true, r: 18, depth: 2, size: 12.5
    });

    ctx.restore();
}

/* ---------------- 结算卡 ---------------- */

function drawTraitChip(ctx, x, y, id, lv) {
    var def = wordCore.findTrait(id);
    var name = def ? def.name : id;
    var label = name + ' ' + wordCore.lvLabel(lv);
    font(ctx, 9.5, '800');
    var w = ctx.measureText(label).width + 14;
    var h = 18;
    var lvBg = (cfg.traits.lvBg && cfg.traits.lvBg[lv - 1]) || 'rgba(120,100,88,0.14)';
    var lvCol = (cfg.traits.lvColor && cfg.traits.lvColor[lv - 1]) || '#8a8f9c';
    ctx.save();
    Th.rr(ctx, x, y, w, h, 9);
    ctx.fillStyle = lvBg;
    ctx.fill();
    ctx.strokeStyle = lvCol;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    text(ctx, label, x + w / 2, y + h / 2 + 0.5, 9.5, LV_TXT[lv - 1] || TT.text, 'center', '800');
    return w;
}

function drawResult(ctx, state, run, t) {
    var res = run.result;
    if (!res || !res.evaluate) return;
    var c = L.wordResultCardRect();
    var cx = c.x + c.w / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(58,36,22,0.48)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    var p = clamp01((run.doneAnim || 0) / 0.24);
    var e = easeOutCubic(p);
    ctx.save();
    ctx.globalAlpha = 0.25 + 0.75 * e;
    ctx.translate(0, (1 - e) * 18);

    Th.jelly(ctx, c.x, c.y, c.w, c.h, {
        top: '#fffdf7', bottom: '#fbe9c9', deep: TT.cardDeep,
        r: 22, depth: 6, ink: TT.ink, lw: TT.lineLw, gloss: false
    });

    /* 标题 */
    var title = res.win ? '对战胜利！' : '惜败…';
    text(ctx, title, cx, c.y + 25, 19, res.win ? TT.goldDeep : TT.coral, 'center', '800');
    if (res.isBest) {
        var nrW = 54, nrH = 20;
        ctx.save();
        Th.rr(ctx, c.x + c.w - nrW - 14, c.y + 15, nrW, nrH, nrH / 2);
        var ng = ctx.createLinearGradient(0, c.y + 15, 0, c.y + 15 + nrH);
        U.stop(ng, 0, '#ffb36b');
        U.stop(ng, 1, '#ff8a5a');
        ctx.fillStyle = ng;
        ctx.fill();
        ctx.strokeStyle = TT.ink;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
        Th.label(ctx, '新纪录', c.x + c.w - nrW / 2 - 14, c.y + 15 + nrH / 2, 10.5, 'onColor');
    }

    /* 比分框：我方 vs 对手 */
    var bw = (c.w - 32 - 10) / 2;
    var by = c.y + 40;
    var boxes = [
        { x: c.x + 16, label: '我方', score: res.pScore, color: TT.text },
        { x: c.x + 16 + bw + 10, label: '对手', score: res.nScore, color: TT.coral }
    ];
    for (var b = 0; b < boxes.length; b++) {
        var bx = boxes[b];
        ctx.save();
        Th.rr(ctx, bx.x, by, bw, 52, 14);
        ctx.fillStyle = 'rgba(255,250,238,0.88)';
        ctx.fill();
        ctx.strokeStyle = TT.inkSoft;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
        text(ctx, bx.label, bx.x + bw / 2, by + 14, 10, TT.textSoft, 'center', '700');
        text(ctx, fmtNum(bx.score), bx.x + bw / 2, by + 34, 20, bx.color, 'center', '800', bw - 12);
    }

    /* 牌型一行摘要 */
    var evP = res.evaluate;
    var sumTxt = '我方 ' + miniPattern(evP) + (evP.sanCai ? ' · 三才' : '') +
        (evP.goldLv > 0 ? ' · 金鳞' : '') + (evP.dragonCount > 0 ? ' · 化龙' : '');
    var evN = res.npcEvaluate;
    var sumTxtN = evN ? '对手 ' + miniPattern(evN) : '';
    text(ctx, sumTxt + '  |  ' + sumTxtN, cx, c.y + 108, 9.5, TT.textSoft, 'center', '700', c.w - 36);

    /* 胜场圆点 + 文字 */
    var hist = run.history || [];
    var dotGap = 12;
    var startX = cx - 44;
    for (var i = 0; i < 5; i++) {
        var st = i < hist.length ? (hist[i].win ? 'win' : 'lose') : 'todo';
        drawWinDot(ctx, startX + i * dotGap, c.y + 128, st, t, i);
    }
    text(ctx, '胜场 ' + (res.wins || 0) + '/5', startX + 5 * dotGap + 4, c.y + 128, 10.5, TT.text, 'left', '800');

    /* 双方牌阵两排（紧凑小牌） */
    var cardW = 46, cardH = 52, cardGap = 5;
    var rowW = cardW * 5 + cardGap * 4;
    var x0 = cx - rowW / 2;
    text(ctx, '我方牌阵', c.x + 18, c.y + 150, 10, TT.textSoft, 'left', '800');
    for (var pi = 0; pi < 5; pi++) {
        var pr = { x: x0 + pi * (cardW + cardGap), y: c.y + 160, w: cardW, h: cardH };
        if (run.hand[pi]) drawTinyCard(ctx, pr, run.hand[pi], t, pi, {});
    }
    text(ctx, '对手牌阵', c.x + 18, c.y + 222, 10, TT.textSoft, 'left', '800');
    for (var ni = 0; ni < 5; ni++) {
        var nr = { x: x0 + ni * (cardW + cardGap), y: c.y + 232, w: cardW, h: cardH };
        if (run.npcHand[ni]) drawTinyCard(ctx, nr, run.npcHand[ni], t, ni, {});
    }

    /* 奖励鱼苗面板 */
    var fry = res.fry || {};
    var rx = c.x + 14, ry = c.y + 294, rw = c.w - 28, rh = 92;
    ctx.save();
    Th.rr(ctx, rx, ry, rw, rh, 14);
    ctx.fillStyle = 'rgba(255,250,238,0.90)';
    ctx.fill();
    ctx.strokeStyle = TT.inkSoft;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    if (fry.speciesId) {
        ctx.save();
        art.drawThumb(ctx, fry.speciesId, rx + 10, ry + 12, 66, 68, { t: t, growth: fry.growth || 12 });
        ctx.restore();
        text(ctx, '奖励鱼苗 · ' + fry.name + '（' + fry.rarity + '）', rx + 82, ry + 19, 13, TT.text, 'left', '800', rw - 92);
        text(ctx, '词条从对手词库随机抽 · 最多 3 条', rx + 82, ry + 37, 9.5, TT.textSoft, 'left', '600', rw - 92);
        var traits = fry.traits || [];
        var tx = rx + 82, ty = ry + 55;
        if (traits.length) {
            for (var ti = 0; ti < traits.length && ti < 3; ti++) {
                font(ctx, 9.5, '800');
                var lab = (wordCore.traitName(traits[ti].id)) + ' ' + wordCore.lvLabel(traits[ti].lv);
                var cw = ctx.measureText(lab).width + 14;
                if (tx + cw > rx + rw - 8) break;
                tx += drawTraitChip(ctx, tx, ty, traits[ti].id, traits[ti].lv) + 5;
            }
        } else {
            text(ctx, '无词条', tx, ty + 9, 9.5, TT.textSoft, 'left', '700');
        }
    }

    /* 抽牌 / 胜场说明 */
    var stealTxt;
    if (res.stolen) stealTxt = '已收入词条库：' + wordCore.traitName(res.stolen.traitId) + ' ' + wordCore.lvLabel(res.stolen.lv) + '级';
    else if (res.win) stealTxt = '未抽取对手词条';
    else stealTxt = '未获胜 · 不能抽取对手词条';
    text(ctx, stealTxt, cx, c.y + 402, 10.5, res.stolen ? TT.goldDeep : TT.textSoft, 'center', '800', c.w - 36);

    /* 今日剩余 */
    var left = wordCore.attemptsLeft(state, Date.now());
    var wTotal = (state.word && state.word.wins) || 0;
    text(ctx, '今日剩余 ' + left + '/' + (WC.dailyLimit || 3) + ' 次 · 累计胜利 ' + wTotal + ' 场',
        cx, c.y + 428, 10, TT.textSoft, 'center', '600', c.w - 36);

    var b0 = L.wordResultBtnRect(0);
    var canAgain = left > 0;
    Th.button(ctx, b0, canAgain ? '再来一局' : '今日已用完', canAgain ? '再战一场词条对战' : '明日 0 点重置', {
        pal: 'yellow', enabled: canAgain, r: 16, depth: 4, size: 15, subSize: 9.5
    });
    var b1 = L.wordResultBtnRect(1);
    Th.button(ctx, b1, '回鱼塘', '奖励已入账', {
        pal: 'green', r: 16, depth: 4, size: 15, subSize: 9.5
    });

    ctx.restore();
}

/* ---------------- 主入口 ---------------- */

function draw(ctx, state, session) {
    var run = session && session.word;
    if (!run || !run.open) return;
    var t = state.t || 0;

    drawBackground(ctx, t);
    drawHeader(ctx, state, run);
    drawScoreboard(ctx, state, run, t);
    drawNpcRow(ctx, state, run, t);
    drawSlots(ctx, run, t);
    drawCombo(ctx, state, run, t);

    if (run.phase === 'pick') {
        var roundNo = Math.min(WC.picks || 5, run.round + 1);
        softOutlined(ctx, '第 ' + roundNo + ' 轮 · 从你的词条库选一张（3 选 1）',
            W / 2, L.WD_CARD_Y - 14, 12.5, TT.text, 'center', 2.4);

        for (var i = 0; i < run.offers.length; i++) {
            var r = L.wordOfferRect(i);
            var p = clamp01(((run.offerAnim || 0) - i * 0.055) / 0.20);
            var e = easeOutCubic(p);
            ctx.save();
            ctx.globalAlpha = 0.15 + 0.85 * e;
            ctx.translate(0, (1 - e) * 16);
            drawOfferCard(ctx, r, run.offers[i], i, t);
            ctx.restore();
        }

        drawGapHelp(ctx, run);
        drawFooter(ctx, state, run);
    }

    if (run.phase === 'steal') {
        drawSteal(ctx, state, run, t);
    } else if (run.phase === 'done') {
        drawResult(ctx, state, run, t);
    }
}

module.exports = {
    draw: draw
};
