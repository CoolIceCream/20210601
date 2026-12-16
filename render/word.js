/* ============================================================
 * render/word.js · 词牌阵浮层（1.1.0，简单版小丑牌）
 *
 * 暖阳手绘风：整屏手绘木桌背景（bg_wordtable，没有图则回退暖色渐变），
 * 上方 5 个牌阵槽 + 当前牌型/预估分条 + 3 张可选的词条牌 + 牌型小抄 + 底部换牌。
 * 选满 5 张后盖结算卡：5 张牌、总分、筹码/牌型/词条/奖励拆解、再来一局/回鱼塘。
 *
 * 只读 session.word 画图，逻辑/结算都在 core/word.js 与 ui/touch.js。
 * ============================================================ */

var C = require('./canvas.js');
var U = require('./util.js');
var Th = require('./theme.js');
var TT = Th.T;
var L = require('../ui/layout.js');
var cfg = require('../config/index.js');
var wordCore = require('../core/word.js');
var sprite = require('./sprite.js');

var W = C.W;
var H = C.H;
var WC = cfg.word;

/* 各「路」的暖调配色（与鱼苗页/手绘背景同一套奶油 + 蜂蜜黄 + 嫩绿） */
var ROAD_PAL = {
    wealth: { top: '#ffe9ac', bottom: '#f4bd5f', deep: '#b9791f', ink: '#9a6412' },
    grow: { top: '#e3f2c8', bottom: '#b2d88b', deep: '#4a7a30', ink: '#44702c' },
    breed: { top: '#ffe1dd', bottom: '#f5aeaa', deep: '#b85a5c', ink: '#a04c50' },
    war: { top: '#dceefb', bottom: '#9cc9ec', deep: '#2f6a9c', ink: '#336a96' },
    dragon: { top: '#f2e2fb', bottom: '#cfa6ee', deep: '#6b3fa0', ink: '#603a92' }
};

/* 等级文字色（比 cfg.traits.lvColor 深一点，奶油底上更清楚） */
var LV_TXT = ['#7a746a', '#4d8a5b', '#3d7fa8', '#7d55a8', '#a8791a'];

var TIER_PAL = {
    rainbow: { top: '#ffd1e8', bottom: '#ffb35c', deep: 'rgba(160,60,120,0.26)', ink: '#a24a7a', text: '#c0508a' },
    gold: { top: '#ffe38a', bottom: '#ffb02e', deep: 'rgba(162,102,26,0.30)', ink: '#a2661a', text: '#c07f2a' },
    silver: { top: '#eef2f6', bottom: '#b9c5d1', deep: 'rgba(107,120,134,0.25)', ink: '#5f6f80', text: '#5f6f80' },
    bronze: { top: '#f6c79a', bottom: '#d38a4e', deep: 'rgba(138,79,34,0.28)', ink: '#8a4f22', text: '#9a5a1f' }
};

var HELP_ITEMS = [
    '五连 ×6', '四条 ×4.5', '同花 ×3.8', '葫芦 ×3.2', '三条 ×2.4',
    '五色 ×2.2', '两对 ×1.8', '对子 ×1.4', '三才 ×1.5', '龙鳞 百搭'
];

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

/* ---------------- 背景 / 头部 ---------------- */

function drawFallbackBg(ctx, t) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    U.stop(g, 0, '#fff5e2');
    U.stop(g, 0.55, '#f7e2bd');
    U.stop(g, 1, '#ecd0a2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    /* 几个柔和的木纹圆环与草叶点，别让回退画面太空 */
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
    /* 很淡的一层暖白，保证小字压在木纹上也够清楚 */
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
    softOutlined(ctx, '词牌阵', tx, L.WD_TOP + 14, 20, TT.text, 'left', 3.2);

    var left = wordCore.attemptsLeft(state, Date.now());
    var limit = WC.dailyLimit || 3;
    var sub = run.phase === 'done'
        ? '本局已结算 · 今日剩余 ' + left + '/' + limit
        : '第 ' + Math.min(WC.picks || 5, run.round + 1) + '/' + (WC.picks || 5) + ' 轮 · 今日剩余 ' + left + '/' + limit;
    softOutlined(ctx, sub, tx + 1, L.WD_TOP + 34, 10.5, TT.textSoft, 'left', 2.2);

    drawCloseBtn(ctx);
}

/* ---------------- 词条牌 ---------------- */

/** 路徽：奶油圆底 + 路的单字 */
function drawRoadBadge(ctx, cx, cy, rad, card) {
    var pal = roadPal(card);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    var g = ctx.createLinearGradient(0, cy - rad, 0, cy + rad);
    U.stop(g, 0, '#fffdf6');
    U.stop(g, 1, pal.top);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = Math.max(1.9, rad * 0.16);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    font(ctx, Math.round(rad * 1.06), '800');
    ctx.fillStyle = pal.ink;
    ctx.fillText(roadGlyph(card), cx, cy + 1);
    ctx.restore();
}

/** 牌面顶部色带（按圆角裁剪，不压到描边） */
function drawCardBand(ctx, r, card, bandH, rad) {
    var pal = roadPal(card);
    ctx.save();
    Th.rr(ctx, r.x + 1.6, r.y + 1.6, r.w - 3.2, bandH, Math.max(0, rad - 1.6));
    ctx.clip();
    var g = ctx.createLinearGradient(0, r.y, 0, r.y + bandH);
    U.stop(g, 0, pal.top);
    U.stop(g, 1, pal.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, bandH);
    /* 右上角一抹柔光 + 两颗小泡泡 */
    ctx.beginPath();
    ctx.arc(r.x + r.w - 6, r.y + 4, 22, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r.x + 17, r.y + bandH - 14, 3, 0, Math.PI * 2);
    ctx.arc(r.x + 26, r.y + bandH - 22, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fill();
    ctx.restore();
    /* 重新描一遍卡片外框，保证色带边缘干净 */
    ctx.save();
    Th.rr(ctx, r.x, r.y, r.w, r.h, rad);
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = TT.lineLw;
    ctx.stroke();
    ctx.restore();
}

/** 牌阵槽里的小牌 */
function drawMiniCard(ctx, r, card, t, idx) {
    var pal = roadPal(card);
    var lv = card.lv;
    var rad = Math.max(10, Math.round(r.h * 0.13));
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: '#fffdf7', bottom: '#fbeed6', deep: TT.cardDeep,
        r: rad, depth: 3, ink: TT.ink, lw: 2.2, gloss: false
    });

    var bandH = Math.round(r.h * 0.40);
    drawCardBand(ctx, r, card, bandH, rad);

    /* 路徽 */
    var cx = r.x + r.w / 2;
    var gy = r.y + r.h * 0.20;
    drawRoadBadge(ctx, cx, gy, Math.max(8.5, r.h * 0.115), card);

    /* 词条名 */
    var nameY = r.y + r.h * 0.56;
    text(ctx, wordCore.traitName(card.traitId), cx, nameY, Math.max(11, Math.min(13.5, r.w * 0.19)),
        TT.text, 'center', '800', r.w - 8);

    /* 等级小胶囊 */
    var capW = Math.min(r.w - 8, 38);
    var capH = 16;
    var capY = r.y + r.h - capH - Math.max(5, Math.round(r.h * 0.07));
    var lvBg = (cfg.traits.lvBg && cfg.traits.lvBg[lv - 1]) || 'rgba(120,100,88,0.14)';
    var lvCol = (cfg.traits.lvColor && cfg.traits.lvColor[lv - 1]) || '#8a8f9c';
    ctx.save();
    Th.rr(ctx, cx - capW / 2, capY, capW, capH, capH / 2);
    ctx.fillStyle = '#fffdf6';
    ctx.fill();
    ctx.fillStyle = lvBg;
    ctx.fill();
    ctx.strokeStyle = lvCol;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
    text(ctx, wordCore.lvLabel(lv) + ' 级', cx, capY + capH / 2, 9.5, LV_TXT[lv - 1] || TT.text, 'center', '800');
}

/** 待选的词条大牌 */
function drawOfferCard(ctx, r, card, idx, t) {
    var lv = card.lv;
    var cx = r.x + r.w / 2;
    var rad = 16;

    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: '#fffdf8', bottom: '#fbeed5', deep: TT.cardDeep,
        r: rad, depth: 5, ink: TT.ink, lw: TT.lineLw, gloss: false
    });

    var bandH = Math.round(r.h * 0.335);
    drawCardBand(ctx, r, card, bandH, rad);

    /* 路徽 */
    var badgeR = Math.min(16, r.w * 0.145);
    drawRoadBadge(ctx, cx, r.y + r.h * 0.095, badgeR, card);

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

    /* 轻微的呼吸高光：轻轻提示可以点 */
    var glow = 0.5 + 0.5 * Math.sin((t || 0) * 2.2 + idx * 1.3);
    ctx.save();
    ctx.globalAlpha = 0.10 + 0.06 * glow;
    Th.rr(ctx, r.x + 5, r.y + 5, r.w - 10, r.h - 10, rad - 4);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
}

/* ---------------- 选牌阶段 ---------------- */

function drawSlots(ctx, run, t) {
    for (var i = 0; i < (WC.picks || 5); i++) {
        var r = L.wordSlotRect(i);
        var card = run.cards[i];
        if (card) {
            drawMiniCard(ctx, r, card, t, i);
            continue;
        }
        var isNext = run.phase === 'pick' && i === run.cards.length;
        ctx.save();
        Th.rr(ctx, r.x, r.y, r.w, r.h, Math.max(10, Math.round(r.h * 0.13)));
        ctx.fillStyle = isNext ? 'rgba(255,250,236,0.42)' : 'rgba(255,250,236,0.22)';
        ctx.fill();
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = isNext ? 2.2 : 1.5;
        var pulse = 0.65 + 0.25 * Math.sin((t || 0) * 4.2);
        ctx.strokeStyle = isNext ? 'rgba(224,162,60,' + pulse.toFixed(2) + ')' : TT.inkSoft;
        ctx.stroke();
        ctx.restore();
        var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        if (isNext) {
            ctx.save();
            ctx.globalAlpha = 0.55 + 0.25 * Math.sin((t || 0) * 4.2);
            ctx.beginPath();
            ctx.arc(cx, cy, Math.min(14, r.w * 0.22), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(224,162,60,0.26)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(160,110,40,0.65)';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.restore();
            text(ctx, '+', cx, cy + 0.5, 18, TT.goldDeep, 'center', '800');
        } else {
            text(ctx, String(i + 1), cx, cy, 11, TT.inkSoft, 'center', '800');
        }
    }
}

/** 当前牌型条的副文案 */
function comboSub(run, preview) {
    if (!preview) {
        var names = (run.mainRoads || []).map(function (id) {
            var r = wordCore.findRoad(id);
            return r ? r.name : id;
        });
        return '本局主路：' + names.join(' · ') + '（对应词条出现率翻倍）';
    }
    var parts = [];
    if (preview.goldLv > 0) parts.push('金鳞 +' + Math.round((preview.goldMult - 1) * 100) + '%');
    if (preview.sanCai) parts.push('三才 ×' + preview.sanCaiMult);
    if (preview.dragonCount > 0) parts.push('化龙 ×' + preview.dragonMult);
    if (preview.twinCopies > 0) parts.push('双生 +' + preview.twinCopies + ' 张');
    if (!parts.length) {
        return '筹码 ' + preview.chips + ' · 倍率 ×' + fmtMult(preview.mult);
    }
    return parts.join(' · ');
}

function drawCombo(ctx, state, run, t) {
    var r = L.wordComboRect();
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: 'rgba(255,251,240,0.94)', bottom: 'rgba(250,235,206,0.94)',
        deep: 'rgba(120,70,40,0.16)', r: 16, depth: 2, ink: TT.inkSoft, lw: 2, gloss: false
    });
    if (run.phase === 'done') {
        text(ctx, '五张牌已收入牌阵', r.x + 14, r.y + r.h / 2, 12, TT.textSoft, 'left', '700', r.w - 28);
        return;
    }
    var preview = run.cards.length ? wordCore.evaluate(run.cards) : null;
    if (preview) {
        text(ctx, '牌型 ' + preview.pattern.name + ' ×' + fmtMult(preview.pattern.mult),
            r.x + 14, r.y + 14, 13.5, TT.text, 'left', '800', r.w * 0.60);
        text(ctx, '预估 ' + fmtNum(preview.score) + ' 分',
            r.x + r.w - 14, r.y + 14, 13, TT.goldDeep, 'right', '800');
    } else {
        text(ctx, '五轮选牌 · 凑成牌型拿高分', r.x + 14, r.y + 14, 13, TT.text, 'left', '800', r.w - 28);
    }
    text(ctx, comboSub(run, preview), r.x + 14, r.y + 31, 10, TT.textSoft, 'left', '600', r.w - 28);
}

function drawHelp(ctx) {
    var r = L.wordHelpRect();
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: 'rgba(255,252,244,0.72)', bottom: 'rgba(250,238,214,0.72)',
        deep: 'rgba(120,70,40,0.12)', r: 14, depth: 2, ink: TT.inkSoft, lw: 1.8, gloss: false
    });
    font(ctx, 9.5, '700');
    var padX = 10, gap = 5, pillH = 18, rowH = 22;
    var maxW = r.w - padX * 2;
    var rows = [], cur = [], curW = 0;
    for (var i = 0; i < HELP_ITEMS.length; i++) {
        var tw = ctx.measureText(HELP_ITEMS[i]).width + 12;
        if (cur.length && curW + gap + tw > maxW) {
            rows.push({ items: cur, width: curW });
            cur = [];
            curW = 0;
        }
        cur.push({ txt: HELP_ITEMS[i], w: tw });
        curW += (cur.length > 1 ? gap : 0) + tw;
    }
    if (cur.length) rows.push({ items: cur, width: curW });

    var totalH = rows.length * pillH + (rows.length - 1) * (rowH - pillH);
    var y0 = r.y + (r.h - totalH) / 2;
    for (var ri = 0; ri < rows.length; ri++) {
        var row = rows[ri];
        var x = r.x + (r.w - row.width) / 2;
        var y = y0 + ri * rowH;
        for (var k = 0; k < row.items.length; k++) {
            var it = row.items[k];
            ctx.save();
            Th.rr(ctx, x, y, it.w, pillH, pillH / 2);
            ctx.fillStyle = 'rgba(255,253,246,0.86)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(160,120,70,0.34)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.restore();
            text(ctx, it.txt, x + it.w / 2, y + pillH / 2, 9.5, TT.text, 'center', '700');
            x += it.w + gap;
        }
    }
}

function drawFooter(ctx, state, run, t) {
    var rr = L.wordRerollRect();
    var left = run.rerollsLeft || 0;
    var on = left > 0;
    Th.button(ctx, rr, on ? '换一批' : '换牌已用完', on ? '本局剩余 ' + left + ' 次' : '每局只能换 1 次', {
        pal: on ? 'green' : 'grey', enabled: on, r: 14, depth: 3, size: 15, subSize: 9.5
    });

    var tr = L.wordFootTipRect();
    Th.jelly(ctx, tr.x, tr.y, tr.w, tr.h, {
        top: 'rgba(255,251,240,0.86)', bottom: 'rgba(250,236,208,0.86)',
        deep: 'rgba(120,70,40,0.14)', r: 14, depth: 2, ink: TT.inkSoft, lw: 1.8, gloss: false
    });
    text(ctx, '选满 5 张自动开牌', tr.x + 12, tr.y + 15, 12, TT.text, 'left', '800', tr.w - 22);
    text(ctx, '点牌即收入牌阵 · 不可更换', tr.x + 12, tr.y + 31, 9.5, TT.textSoft, 'left', '600', tr.w - 22);
}

/* ---------------- 结算卡 ---------------- */

function drawResult(ctx, state, run, t) {
    var res = run.result;
    if (!res || !res.evaluate) return;
    var ev = res.evaluate;
    var tier = res.tier || { key: 'bronze', name: '铜牌' };
    var tp = TIER_PAL[tier.key] || TIER_PAL.bronze;
    var c = L.wordResultCardRect();
    var cx = c.x + c.w / 2;

    /* 遮罩 */
    ctx.save();
    ctx.fillStyle = 'rgba(58,36,22,0.48)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    /* 弹入动画 */
    var p = clamp01((run.doneAnim || 0) / 0.24);
    var e = easeOutCubic(p);
    ctx.save();
    ctx.globalAlpha = 0.25 + 0.75 * e;
    ctx.translate(0, (1 - e) * 18);

    Th.jelly(ctx, c.x, c.y, c.w, c.h, {
        top: '#fffdf7', bottom: '#fbe9c9', deep: TT.cardDeep,
        r: 22, depth: 6, ink: TT.ink, lw: TT.lineLw, gloss: false
    });

    /* 标题 + 新纪录角标 */
    text(ctx, '收牌结算', cx, c.y + 26, 18, TT.text, 'center', '800');
    if (res.isBest) {
        var nrW = 54, nrH = 20;
        ctx.save();
        Th.rr(ctx, c.x + c.w - nrW - 14, c.y + 16, nrW, nrH, nrH / 2);
        var ng = ctx.createLinearGradient(0, c.y + 16, 0, c.y + 16 + nrH);
        U.stop(ng, 0, '#ffb36b');
        U.stop(ng, 1, '#ff8a5a');
        ctx.fillStyle = ng;
        ctx.fill();
        ctx.strokeStyle = TT.ink;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
        Th.label(ctx, '新纪录', c.x + c.w - nrW / 2 - 14, c.y + 16 + nrH / 2, 10.5, 'onColor');
    }

    /* 档位胶囊 */
    var pillW = 96, pillH = 26, pillX = cx - pillW / 2, pillY = c.y + 42;
    Th.jelly(ctx, pillX, pillY, pillW, pillH, {
        top: tp.top, bottom: tp.bottom, deep: tp.deep,
        r: 13, depth: 2, ink: TT.ink, lw: 2.2, gloss: true
    });
    Th.label(ctx, tier.name, cx, pillY + pillH / 2, 13, tier.key === 'silver' ? 'onColor' : 'onColor');

    /* 五张牌 */
    var cardW = 58, cardH = 76, cardGap = 5;
    var rowW = cardW * 5 + cardGap * 4;
    var x0 = cx - rowW / 2;
    var cy0 = c.y + 78;
    for (var i = 0; i < 5; i++) {
        var r = { x: x0 + i * (cardW + cardGap), y: cy0, w: cardW, h: cardH };
        if (ev.cards[i]) drawMiniCard(ctx, r, ev.cards[i], t, i);
    }

    /* 牌型/词条一行摘要 */
    var summary = ev.pattern.name + ' ×' + fmtMult(ev.pattern.mult);
    if (ev.sanCai) summary += ' · 三才 ×' + ev.sanCaiMult;
    if (ev.goldLv > 0) summary += ' · 金鳞 +' + Math.round((ev.goldMult - 1) * 100) + '%';
    if (ev.dragonCount > 0) summary += ' · 化龙 ×' + ev.dragonMult;
    if (ev.twinCopies > 0) summary += ' · 双生 +' + ev.twinCopies + ' 张';
    text(ctx, summary, cx, c.y + 170, 11.5, TT.textSoft, 'center', '700', c.w - 36);

    /* 得分 */
    text(ctx, '总分', cx, c.y + 190, 10.5, TT.textSoft, 'center', '600');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    var scoreTxt = fmtNum(ev.score);
    font(ctx, 40, '800');
    ctx.strokeStyle = '#fffdf6';
    ctx.lineWidth = 6;
    ctx.strokeText(scoreTxt, cx, c.y + 220);
    ctx.fillStyle = tp.text;
    ctx.fillText(scoreTxt, cx, c.y + 220);
    ctx.restore();

    /* 拆解框 */
    var bx = c.x + 14, by = c.y + 244, bw = c.w - 28, bh = 94;
    ctx.save();
    Th.rr(ctx, bx, by, bw, bh, 14);
    ctx.fillStyle = 'rgba(255,250,238,0.86)';
    ctx.fill();
    ctx.strokeStyle = TT.inkSoft;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    var extras = [];
    if (ev.goldLv > 0) extras.push('金鳞 ×' + fmtMult(ev.goldMult));
    if (ev.sanCai) extras.push('三才 ×' + ev.sanCaiMult);
    if (ev.dragonCount > 0) extras.push('化龙 ×' + ev.dragonMult);
    if (ev.twinCopies > 0) extras.push('双生复制 +' + ev.twinCopies + ' 张');
    var rw = res.reward || tier;
    var rewardTxt = '金币 +' + fmtNum(rw.coins || 0) +
        (rw.bait ? ' · 鱼饵 +' + rw.bait : '') +
        (rw.oyster ? ' · 珍珠贝 +' + rw.oyster : '');

    var rows = [
        ['筹码', ev.baseChip + ' + 等级 ' + ev.levelChips + ' = ' + ev.chips],
        ['牌型', ev.pattern.name + ' ×' + fmtMult(ev.pattern.mult)],
        ['词条', extras.length ? extras.join(' · ') : '无额外倍率'],
        ['奖励', rewardTxt]
    ];
    for (var rIdx = 0; rIdx < rows.length; rIdx++) {
        var ly = by + 16 + rIdx * 21;
        text(ctx, rows[rIdx][0], bx + 12, ly, 10.5, TT.textSoft, 'left', '700');
        text(ctx, rows[rIdx][1], bx + 48, ly, 10.5, rIdx === 3 ? TT.goldDeep : TT.text, 'left', '700', bw - 58);
    }

    /* 今日剩余 + 按钮 */
    var left = wordCore.attemptsLeft(state, Date.now());
    text(ctx, '今日剩余 ' + left + '/' + (WC.dailyLimit || 3) + ' 次', cx, c.y + c.h - 76, 10.5, TT.textSoft, 'center', '600');

    var b0 = L.wordResultBtnRect(0);
    var canAgain = left > 0;
    Th.button(ctx, b0, canAgain ? '再来一局' : '今日已用完', canAgain ? '再抽五张牌' : '明日 0 点重置', {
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
    drawSlots(ctx, run, t);

    if (run.phase === 'pick') {
        drawCombo(ctx, state, run, t);

        /* 「第 N 轮」小标题 */
        var tip = '第 ' + Math.min(WC.picks || 5, run.round + 1) + ' 轮 · 选一张词条牌收入牌阵';
        softOutlined(ctx, tip, W / 2, L.WD_CARD_Y - 13, 12.5, TT.text, 'center', 2.4);

        /* 3 张牌：依次滑入 */
        for (var i = 0; i < run.offer.length; i++) {
            var r = L.wordOfferRect(i);
            var p = clamp01(((run.offerAnim || 0) - i * 0.055) / 0.20);
            var e = easeOutCubic(p);
            ctx.save();
            ctx.globalAlpha = 0.15 + 0.85 * e;
            ctx.translate(0, (1 - e) * 16);
            drawOfferCard(ctx, r, run.offer[i], i, t);
            ctx.restore();
        }

        drawHelp(ctx);
        drawFooter(ctx, state, run, t);

        /* 高屏留白处放一枚淡淡的徽章水印 + 一行小提示 */
        var helpBottom = L.WD_HELP_Y + 62;
        if (L.WD_FOOT_Y - helpBottom > 96) {
            var midY = (helpBottom + L.WD_FOOT_Y) / 2;
            ctx.save();
            ctx.globalAlpha = 0.22;
            sprite.drawFit(ctx, 'bg_wordemblem', W / 2 - 60, midY - 84, 120, 120);
            ctx.restore();
            softOutlined(ctx, '同路 5 张 = 同花 ×3.8', W / 2, midY + 40, 11.5, TT.textSoft, 'center', 2.4);
            softOutlined(ctx, '神行 + 扶摇 + 拔山 = 三才 ×1.5', W / 2, midY + 58, 11.5, TT.textSoft, 'center', 2.4);
        }
    } else {
        drawResult(ctx, state, run, t);
    }
}

module.exports = {
    draw: draw
};
