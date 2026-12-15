/* ============================================================
 * render/sports.js · 小鱼运动会浮层（0.30.0）
 *
 * 美术方向照 0.30 设定图（ast_98b5f68e25）：
 *   奶油浅黄 → 浅水蓝的场馆底、糖果色比赛区、可可棕粗描边、
 *   彩旗 / 圆泡 / 珊瑚，全部圆润胖乎乎，和鱼的超萌 Q 版同一套语言。
 *
 * 浮层盖在商店面板之上，分 5 个阶段：
 *   lineup            选鱼 + 分配 3 个项目
 *   race / jump / grapple  三项比赛进行中
 *   eventEnd          单项名次卡
 *   meetEnd           总成绩 + 奖励
 *
 * 逻辑全在 core/sports.js，步进在 ui/touch.js（sportsTick），
 * 这里只读 session.sports 负责画。
 * ============================================================ */

var C = require('./canvas.js');
var U = require('./util.js');
var Th = require('./theme.js');
var TT = Th.T;
var L = require('../ui/layout.js');
var cfg = require('../config/index.js');
var fishLib = require('../core/fish.js');
var art = require('./fishart.js');
var sports = require('../core/sports.js');
var wallet = require('../core/wallet.js');

var W = C.W;
var H = C.H;
var S = cfg.sports;

var EVENTS = S.events;
var RACE = S.race;
var JUMP = S.jump;
var GRAP = S.grapple;

var ENTER_COL = ['#ff8f5a', '#59b9ea', '#b487e0', '#58c99a'];
var MEDAL_COL = {
    gold: { top: '#ffe07a', bottom: '#ffb02e', ink: '#a2661a', text: '#c07f2a' },
    silver: { top: '#eef2f6', bottom: '#b9c5d1', ink: '#6b7886', text: '#5f6f80' },
    bronze: { top: '#f6c79a', bottom: '#d38a4e', ink: '#8a4f22', text: '#9a5a1f' }
};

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

function ellipse(ctx, cx, cy, rx, ry, rot) {
    ctx.beginPath();
    U.ellipse(ctx, cx, cy, rx, ry, rot || 0);
}

function circleFill(ctx, cx, cy, r, fill) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
}

function traitNameOf(type) {
    var list = (cfg.traits && cfg.traits.list) || [];
    for (var i = 0; i < list.length; i++) {
        if (list[i].type === type) return list[i].name;
    }
    return '';
}

function drawFishAt(ctx, speciesId, growth, evo, x, y, size, o) {
    o = o || {};
    ctx.save();
    ctx.translate(x, y);
    if (o.scale) ctx.scale(o.scale, o.scale);
    art.draw(ctx, {
        speciesId: speciesId,
        L: size,
        t: o.t || 0,
        phase: o.phase || 0,
        dir: o.dir || 1,
        tilt: o.tilt || 0,
        roll: o.roll || 0,
        wag: o.wag == null ? 0.6 : o.wag,
        dash: o.dash || 0,
        dance: o.dance || 0,
        chew: o.chew || 0,
        belly: 0.6,
        growth: growth == null ? 100 : growth,
        evo: evo || 0,
        detail: true,
        noBlink: !!o.noBlink
    });
    ctx.restore();
}

/* ---------------- 通用背景 / 头部 ---------------- */

function drawBackdrop(ctx, t) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    U.stop(g, 0, '#fff4d6');
    U.stop(g, 0.42, '#dcf5ff');
    U.stop(g, 1, '#a9e2fb');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    /* 缓慢上浮的泡泡 */
    ctx.save();
    for (var i = 0; i < 14; i++) {
        var bx = (i * 71 + 29) % W;
        var span = H + 60;
        var by = H + 30 - ((i * 97 + t * (9 + (i % 4) * 4)) % span);
        var br = 2.5 + (i % 4) * 1.8;
        ctx.beginPath();
        ctx.arc(bx + Math.sin(t * 0.8 + i) * 8, by, br, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.62)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
    }
    /* 底部两角的糖果海草 */
    drawSeaweed(ctx, 20, H - 8, 1, t, '#7fd7b0');
    drawSeaweed(ctx, W - 22, H - 8, -1, t, '#ffb0c4');
    ctx.restore();
}

function drawSeaweed(ctx, baseX, baseY, dir, t, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.55;
    ctx.lineCap = 'round';
    for (var k = 0; k < 3; k++) {
        var x = baseX + dir * (k * 11 - 10);
        ctx.lineWidth = 7 - k;
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.bezierCurveTo(
            x + dir * 8, baseY - 28 - k * 6,
            x - dir * 10 + Math.sin(t * 1.1 + k) * 5, baseY - 52 - k * 8,
            x + dir * 4 + Math.sin(t * 1.1 + k) * 7, baseY - 74 - k * 6
        );
        ctx.stroke();
    }
    ctx.restore();
}

function drawCloseBtn(ctx) {
    var r = L.sportsCloseRect();
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: TT.greyTop, bottom: TT.greyBottom, deep: TT.greyDeep,
        r: r.w / 2, depth: 2, ink: TT.ink, lw: 2.2, gloss: false
    });
    text(ctx, '✕', r.x + r.w / 2, r.y + r.h / 2 + 1, 15, TT.text, 'center', '800');
}

function drawHeader(ctx, session, title, sub) {
    outlined(ctx, title, 18, L.SP_TOP + 12, 19, TT.text, '#fffdf6', 2.6, 'left');
    if (sub) text(ctx, sub, 18, L.SP_TOP + 32, 10.5, TT.textSoft, 'left', '600');
    drawCloseBtn(ctx);
}

/* ---------------- 糖果按钮 ---------------- */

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
        top = '#9be6ff'; bottom = '#4fb9ee'; deep = 'rgba(12,80,140,0.28)';
        ink = '#2b6b85'; fill = '#fffdf6'; inkTxt = '#2b6b85';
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
    var hasSub = !!sub;
    var cy = r.y + r.h / 2;
    if (hasSub) {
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

/* ---------------- 报名页 ---------------- */

function evColor(id) {
    if (id === 'race') return ['#9be6ff', '#3fb0ea'];
    if (id === 'jump') return ['#ffd76e', '#ff9b40'];
    return ['#ffa3bc', '#ff6a87'];
}

function evGlyph(id) {
    return id === 'race' ? '竞' : id === 'jump' ? '跃' : '搏';
}

function evSub(id) {
    if (id === 'race') return '4 队同场 · 连点冲刺';
    if (id === 'jump') return '4 队各 2 跳 · 蓄力取最高';
    return '4 队淘汰赛 · 连点拔河';
}

function drawEventCard(ctx, state, sp, k, t) {
    var r = L.sportsEventCardRect(k);
    var ev = EVENTS[k];
    var active = sp.eventIdx === k;
    var fid = sp.pick[ev.id];
    var f = fid ? sports.findCaught(state, fid) : null;

    Th.jelly(ctx, r.x, r.y, r.w, r.h, active ? {
        top: '#fffdf7', bottom: '#ffe8c4', deep: TT.cardDeep,
        r: 18, depth: 3, ink: TT.goldDeep, lw: 3
    } : {
        top: TT.cardTop, bottom: TT.cardBottom, deep: TT.cardDeep,
        r: 18, depth: 3, ink: 'rgba(90,59,49,0.45)', lw: 2
    });

    /* 项目徽章 */
    var bx = r.x + 32, by = r.y + r.h / 2, br = 20;
    var col = evColor(ev.id);
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    var g = ctx.createLinearGradient(0, by - br, 0, by + br);
    U.stop(g, 0, col[0]);
    U.stop(g, 1, col[1]);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by - br * 0.24, br * 0.64, Math.PI * 1.1, Math.PI * 1.9);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
    outlined(ctx, evGlyph(ev.id), bx, by + 1, 17, '#fffdf6', TT.ink, 2.2);

    text(ctx, ev.name, r.x + 60, r.y + 22, 15, TT.text, 'left', '800');
    text(ctx, evSub(ev.id), r.x + 60, r.y + 42, 10, TT.textSoft, 'left', '600');

    /* 右侧出战鱼槽 */
    var ax = r.x + r.w - 146;
    var slotW = r.w - (ax - r.x) - 10;
    if (f) {
        art.drawThumb(ctx, f.speciesId, ax - 4, r.y + 8, 46, 46, {
            t: t, phase: k * 1.7, growth: f.growth, evo: fishLib.evoOf(f)
        });
        var nm = fishLib.speciesById(f.speciesId).name;
        var pw = Math.round(sports.powerOf(f, ev.id));
        text(ctx, nm, ax + 46, r.y + 18, 11.5, TT.text, 'left', '800', 80);
        text(ctx, ev.stat + ' ' + pw, ax + 46, r.y + 34, 10.5, TT.goldDeep, 'left', '800');
        var pct = sports.traitPctOf(f, ev.id);
        var fit = sports.fitOf(f, ev.id) > 1;
        var extra = '';
        if (fit) extra += '擅长 ';
        if (pct > 0) extra += traitNameOf(ev.trait) + '+' + pct + '%';
        if (extra) text(ctx, extra, ax + 46, r.y + 49, 9, '#3f9873', 'left', '700', 82);
    } else {
        rr(ctx, ax, r.y + 13, slotW, r.h - 26, 14);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = 'rgba(90,59,49,0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
        text(ctx, '点下方选鱼', ax + slotW / 2, r.y + r.h / 2, 10.5, TT.textSoft, 'center', '600');
    }

    /* 选中的小标签 */
    if (active) {
        var tw = 40;
        rr(ctx, r.x + r.w - tw - 4, r.y - 7, tw, 16, 8);
        ctx.fillStyle = TT.goldDeep;
        ctx.fill();
        text(ctx, '选择中', r.x + r.w - tw / 2 - 4, r.y + 1.5, 8.5, '#fffdf6', 'center', '700');
    }
}

function drawLineup(ctx, state, session, sp, t) {
    var left = sports.attemptsLeft(state, Date.now());
    var list = sports.candidates(state);
    drawBackdrop(ctx, t);
    drawHeader(ctx, session, '小鱼运动会', '仓库挑 3 条鱼 · 每项 4 队同场 · 今日剩余 ' + left + '/' + S.dailyLimit);

    /* 3 个项目卡 */
    for (var k = 0; k < EVENTS.length; k++) drawEventCard(ctx, state, sp, k, t);

    /* 选鱼标题 + 翻页 */
    var curEv = EVENTS[sp.eventIdx];
    var prev = L.sportsPickerPrevRect();
    var next = L.sportsPickerNextRect();
    var pageCount = Math.max(1, Math.ceil(list.length / L.SP_PER_PAGE));
    sp.page = Math.max(0, Math.min(pageCount - 1, sp.page || 0));
    text(ctx, '为「' + curEv.name + '」选鱼（仓库 ' + list.length + ' 条）', 18, prev.y + prev.h / 2 + 1, 11.5,
        TT.text, 'left', '800');
    drawPagerBtn(ctx, prev, '‹', sp.page > 0);
    drawPagerBtn(ctx, next, '›', sp.page < pageCount - 1);
    text(ctx, (sp.page + 1) + '/' + pageCount, (prev.x + prev.w + next.x) / 2, prev.y + 13, 10.5,
        TT.textSoft, 'center', '700');

    /* 鱼格 */
    var base = sp.page * L.SP_PER_PAGE;
    for (var i = 0; i < L.SP_PER_PAGE; i++) {
        var idx = base + i;
        if (idx >= list.length) break;
        drawPickCell(ctx, state, sp, list[idx], i, t);
    }

    /* 提示卡 */
    drawLineupHint(ctx, state, sp, curEv);

    /* 底部两颗按钮 */
    var v = sports.validateLineup(state, sp.pick);
    var missing = countMissing(sp.pick);
    var canStart = v.ok && left > 0;
    var autoR = L.sportsAutoBtnRect();
    drawButton(ctx, autoR, '自动推荐', '', { pal: 'sky', enabled: list.length >= 3 });
    var startR = L.sportsStartBtnRect();
    var sub;
    if (left <= 0) sub = '今日次数已用完 · 明天再来';
    else if (!v.ok) sub = missing > 0 ? ('还差 ' + missing + ' 项没选鱼') : (v.reason === 'dup' ? '同一条鱼不能参加两项' : '有鱼已不在仓库');
    else sub = '三项共 3 场 · 今日剩余 ' + left + ' 次';
    drawButton(ctx, startR, '开始运动会', sub, { pal: canStart ? 'yellow' : 'grey', enabled: canStart });
}

function countMissing(pick) {
    var n = 0;
    for (var i = 0; i < EVENTS.length; i++) if (!pick[EVENTS[i].id]) n += 1;
    return n;
}

function drawPagerBtn(ctx, r, txt, on) {
    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: on ? TT.cardTop : TT.greyTop,
        bottom: on ? TT.cardBottom : TT.greyBottom,
        deep: TT.cardDeep, r: r.w / 2, depth: 2,
        ink: on ? TT.ink : 'rgba(90,59,49,0.3)', lw: 1.8, gloss: false
    });
    text(ctx, txt, r.x + r.w / 2, r.y + r.h / 2 + 1, 16, on ? TT.text : TT.textSoft, 'center', '800');
}

function drawPickCell(ctx, state, sp, item, i, t) {
    var r = L.sportsPickCellRect(i);
    var evId = EVENTS[sp.eventIdx].id;
    var evIdx = sp.eventIdx;
    var assignedTo = -1;
    for (var k = 0; k < EVENTS.length; k++) {
        if (sp.pick[EVENTS[k].id] === item.id) assignedTo = k;
    }
    var on = assignedTo >= 0;
    Th.card(ctx, r.x, r.y, r.w, r.h, {
        r: 14, depth: 2,
        ink: on ? TT.goldDeep : 'rgba(90,59,49,0.4)',
        lw: on ? 2.6 : 1.6
    });
    var thumb = Math.max(30, r.h - 28);
    var tx = r.x + (r.w - thumb) / 2;
    var ty = r.y + 4;
    art.drawThumb(ctx, item.species.id, tx, ty, thumb, thumb, {
        t: t, phase: i * 1.3, growth: item.fish.growth, evo: fishLib.evoOf(item.fish)
    });
    text(ctx, item.name, r.x + r.w / 2, r.y + r.h - 11, 10.5, TT.text, 'center', '800', r.w - 8);

    /* 擅长当前项目：左上角小星 */
    if (item.species.sport === evId) {
        circleFill(ctx, r.x + 11, r.y + 11, 8, '#58c99a');
        ctx.strokeStyle = TT.ink;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(r.x + 11, r.y + 11, 8, 0, Math.PI * 2);
        ctx.stroke();
        text(ctx, '擅', r.x + 11, r.y + 12, 8, '#fffdf6', 'center', '800');
    }
    /* 已上阵：右上角项目小圆标 */
    if (on) {
        var ec = evColor(EVENTS[assignedTo].id);
        ctx.beginPath();
        ctx.arc(r.x + r.w - 11, r.y + 11, 9, 0, Math.PI * 2);
        ctx.fillStyle = ec[1];
        ctx.fill();
        ctx.strokeStyle = TT.ink;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        text(ctx, evGlyph(EVENTS[assignedTo].id), r.x + r.w - 11, r.y + 12, 8.5, '#fffdf6', 'center', '800');
    }
}

function drawLineupHint(ctx, state, sp, curEv) {
    var r = L.sportsHintRect();
    Th.card(ctx, r.x, r.y, r.w, r.h, {
        r: 14, depth: 2, ink: 'rgba(90,59,49,0.35)', lw: 1.6
    });
    var fid = sp.pick[curEv.id];
    var f = fid ? sports.findCaught(state, fid) : null;
    text(ctx, '当前项目：' + curEv.name + '（看「' + curEv.stat + '」）· 每条鱼只能上一项',
        r.x + 12, r.y + 18, 10.5, TT.text, 'left', '800', r.w - 24);
    if (f) {
        var sp2 = fishLib.speciesById(f.speciesId);
        var pct = sports.traitPctOf(f, curEv.id);
        var parts = ['成长 ' + Math.round(f.growth) + '%'];
        if (sp2.sport === curEv.id) parts.push('物种擅长 +15%');
        if (pct > 0) parts.push(traitNameOf(curEv.trait) + ' +' + pct + '%');
        text(ctx, sp2.name + ' · ' + curEv.stat + ' ' + Math.round(sports.powerOf(f, curEv.id)) +
            ' = ' + parts.join(' · '), r.x + 12, r.y + 38, 9.5, '#3f9873', 'left', '700', r.w - 24);
    } else {
        text(ctx, '点上方项目卡切换，再点鱼卡指派；点已上阵的鱼卡可换下', r.x + 12, r.y + 38, 9.5, TT.textSoft, 'left', '600', r.w - 24);
    }
    text(ctx, '对手为 NPC 队伍，按你这条鱼的战力匹配 · 名次 4/3/2/1 分', r.x + 12, r.y + 55, 9, TT.textSoft, 'left', '600', r.w - 24);
}

/* ---------------- 游泳竞速 ---------------- */

function raceLiveOrder(ev) {
    return ev.entrants.slice().sort(function (a, b) {
        if (a.rank && b.rank) return a.rank - b.rank;
        if (a.rank) return -1;
        if (b.rank) return 1;
        return b.dist - a.dist;
    });
}

function drawRace(ctx, state, session, sp, t) {
    var ev = sp.meet.events.race;
    drawBackdrop(ctx, t);
    drawHeader(ctx, session, '第 1/3 项 · 游泳竞速', '4 队同场 · 连点屏幕冲刺');

    var pool = L.sportsRacePoolRect();
    rr(ctx, pool.x, pool.y, pool.w, pool.h, 20);
    var g = ctx.createLinearGradient(0, pool.y, 0, pool.y + pool.h);
    U.stop(g, 0, '#cdf4ff');
    U.stop(g, 0.5, '#8edcf7');
    U.stop(g, 1, '#59c0e8');
    ctx.fillStyle = g;
    ctx.fill();

    ctx.save();
    rr(ctx, pool.x, pool.y, pool.w, pool.h, 20);
    ctx.clip();

    var pad = 6;
    var laneH = (pool.h - pad * 2) / 4;
    var x0 = pool.x + 62;
    var x1 = pool.x + pool.w - 42;

    /* 泳道底 + 水线 */
    for (var li = 0; li < 4; li++) {
        var ly = pool.y + pad + li * laneH;
        if (li === 0) {
            ctx.fillStyle = 'rgba(255,246,196,0.34)';
            ctx.fillRect(pool.x, ly, pool.w, laneH);
        } else if (li % 2 === 1) {
            ctx.fillStyle = 'rgba(255,255,255,0.10)';
            ctx.fillRect(pool.x, ly, pool.w, laneH);
        }
        if (li < 3) {
            ctx.beginPath();
            for (var wx = pool.x; wx <= pool.x + pool.w; wx += 10) {
                var wy = ly + laneH + Math.sin(wx / 22 + t * 1.8 + li) * 2.2;
                if (wx === pool.x) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
            }
            ctx.strokeStyle = 'rgba(255,255,255,0.55)';
            ctx.lineWidth = 2;
            ctx.stroke();
        }
    }

    /* 起点浮标 */
    for (var si = 0; si < 4; si++) {
        var sy = pool.y + pad + si * laneH + laneH / 2;
        circleFill(ctx, pool.x + 50, sy, 3.2, '#ffdf7a');
        ctx.strokeStyle = 'rgba(90,59,49,0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
    }

    /* 终点柱：红白格子 + 小旗 */
    var fx = pool.x + pool.w - 20;
    var fy = pool.y + 8;
    var fh = pool.h - 16;
    var seg = Math.max(6, Math.floor(fh / 8));
    for (var ci = 0; ci * seg < fh; ci++) {
        ctx.fillStyle = ci % 2 === 0 ? '#ff6a5b' : '#fffdf6';
        ctx.fillRect(fx - 5, fy + ci * seg, 10, Math.min(seg, fh - ci * seg));
    }
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(fx - 5, fy, 10, fh);
    ctx.beginPath();
    ctx.moveTo(fx - 4, fy);
    ctx.lineTo(fx - 4, fy - 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(fx - 4, fy - 14);
    ctx.lineTo(fx + 12, fy - 9);
    ctx.lineTo(fx - 4, fy - 4);
    ctx.closePath();
    ctx.fillStyle = '#ffd45c';
    ctx.fill();
    ctx.stroke();

    var live = raceLiveOrder(ev);
    var rankBy = {};
    for (var oi = 0; oi < live.length; oi++) rankBy[live[oi].id] = oi + 1;

    /* 每条鱼 */
    for (var i = 0; i < ev.entrants.length; i++) {
        var e = ev.entrants[i];
        var laneTop = pool.y + pad + i * laneH;
        var cy = laneTop + laneH / 2 + 2;

        /* 队伍标签 */
        rr(ctx, pool.x + 6, cy - 11, 44, 22, 11);
        ctx.fillStyle = e.isPlayer ? 'rgba(255,246,196,0.95)' : 'rgba(255,253,247,0.86)';
        ctx.fill();
        ctx.strokeStyle = e.isPlayer ? TT.goldDeep : 'rgba(90,59,49,0.5)';
        ctx.lineWidth = e.isPlayer ? 1.8 : 1.2;
        ctx.stroke();
        text(ctx, e.team, pool.x + 28, cy + 1, 8.8, TT.text, 'center', '800', 40);

        var prog = clamp(e.dist / ev.track, 0, 1);
        var fishX = x0 + (x1 - x0) * prog;
        var bob = Math.sin(t * 8 + i * 1.7) * 1.8;
        var fast = e.speed > e.power * RACE.baseSpeed * 1.18;

        /* 身后水花 */
        if (!e.rank && ev.t > 0.15) {
            ctx.save();
            ctx.strokeStyle = 'rgba(255,255,255,0.85)';
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            for (var w2 = 0; w2 < 3; w2++) {
                var sx = fishX - 20 - w2 * 7;
                ctx.beginPath();
                ctx.arc(sx, cy + Math.sin(t * 9 + w2 + i) * 4, 5 + w2 * 2, Math.PI * 1.15, Math.PI * 1.85);
                ctx.stroke();
            }
            ctx.restore();
        }

        var fL = clamp(laneH * 0.40, 19, 32);
        drawFishAt(ctx, e.speciesId, e.growth, e.evo || 0, fishX, cy + bob * 0.5, fL, {
            t: t, phase: i * 1.4, dir: 1,
            wag: 0.85 + (fast ? 0.45 : 0),
            dash: fast ? 0.75 : 0.15,
            chew: 0
        });

        /* 名次气泡（压在终点柱上） */
        var rk = e.rank || rankBy[e.id];
        var badgeCol = rk === 1 ? '#ffc94b' : rk === 2 ? '#dfe6ec' : rk === 3 ? '#e8b184' : '#f4ece4';
        circleFill(ctx, fx, cy, 10.5, badgeCol);
        ctx.strokeStyle = TT.ink;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        text(ctx, String(rk), fx, cy + 1, 11, TT.text, 'center', '800');
    }
    ctx.restore();

    rr(ctx, pool.x, pool.y, pool.w, pool.h, 20);
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    /* 底部冲刺板 */
    var padR = L.sportsPadRect();
    Th.card(ctx, padR.x, padR.y, padR.w, padR.h, {
        r: 18, depth: 3, ink: 'rgba(90,59,49,0.5)', lw: 2
    });

    var bx = padR.x + 16, by = padR.y + 22, bw = padR.w - 32, bh = 12;
    var mul = 1 + Math.min(ev.surge, RACE.surgeMax) * RACE.surgeMul;
    text(ctx, '冲刺速度 ×' + mul.toFixed(2), bx, by - 6 + 1, 10.5, TT.text, 'left', '800');
    text(ctx, ev.over ? '已冲线' : '连点蓄力 · 松手会掉速', bx + bw, by - 6 + 1, 9.5, TT.textSoft, 'right', '600');
    rr(ctx, bx, by + 4, bw, bh, bh / 2);
    ctx.fillStyle = 'rgba(90,59,49,0.14)';
    ctx.fill();
    var pct = clamp(ev.surge / RACE.surgeMax, 0, 1);
    if (pct > 0.01) {
        var fw = Math.max(8, (bw - 4) * pct);
        rr(ctx, bx + 2, by + 6, fw, bh - 4, (bh - 4) / 2);
        var sg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
        U.stop(sg, 0, '#7fd7b0');
        U.stop(sg, 0.6, '#ffd45c');
        U.stop(sg, 1, '#ff8f5a');
        ctx.fillStyle = sg;
        ctx.fill();
    }

    var areaY = padR.y + 46;
    var areaH = padR.h - 60;
    var bh = clamp(Math.round(areaH * 0.76), 56, 200);
    var br = { x: padR.x + 14, y: areaY + Math.round((areaH - bh) / 2), w: padR.w - 28, h: bh };
    Th.jelly(ctx, br.x, br.y, br.w, br.h, {
        top: TT.yellowTop, bottom: TT.yellowBottom, deep: TT.yellowDeep,
        r: 22, depth: 5, ink: '#5f1e18', lw: 2.6
    });
    /* 按钮里铺一圈淡淡的点击涟漪，空白大按钮不至于太单调 */
    ctx.save();
    rr(ctx, br.x, br.y, br.w, br.h, 22);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 9;
    var baseR = Math.min(br.w, br.h) * 0.36;
    for (var ring = 0; ring < 3; ring++) {
        ctx.beginPath();
        ctx.arc(br.x + br.w / 2, br.y + br.h / 2, baseR + ring * baseR * 0.62, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();
    var pulse = 1 + Math.sin(t * 7) * 0.012;
    ctx.save();
    ctx.translate(br.x + br.w / 2, br.y + br.h / 2);
    ctx.scale(pulse, pulse);
    outlined(ctx, '连 点 冲 刺 !', 0, -6, Math.min(28, br.h * 0.24), '#fffdf6', '#8a3d12', 3);
    text(ctx, ev.over ? '等待成绩…' : '点屏幕任意位置都算 · 已点 ' + (ev.taps || 0) + ' 下', 0, 22, 10.5, 'rgba(255,255,255,0.94)', 'center', '600');
    ctx.restore();
}

/* ---------------- 鲤跃龙门 ---------------- */

function jumpMaxH(ev) {
    var m = ev.player.power * 1.13;
    for (var i = 0; i < ev.entrants.length; i++) {
        if (ev.entrants[i].best > m) m = ev.entrants[i].best;
    }
    return m * 1.02 || 100;
}

function verdictColor(v) {
    if (v === '完美') return '#e0891f';
    if (v === '不错') return '#2f8f68';
    if (v === '过载') return TT.coral;
    if (v === '不足') return '#7a8aa0';
    return TT.textSoft;
}

function drawJumpGate(ctx, ar, cx, groundY, gateTop) {
    /* 两根糖果红柱 */
    var pillarW = 18;
    var off = 62;
    [-off, off].forEach(function (dx) {
        var px = cx + dx - pillarW / 2;
        var pg = ctx.createLinearGradient(px, 0, px + pillarW, 0);
        U.stop(pg, 0, '#ff8a7a');
        U.stop(pg, 1, '#e8594c');
        rr(ctx, px, gateTop + 8, pillarW, groundY - gateTop - 4, 8);
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.strokeStyle = TT.ink;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        /* 金环 */
        rr(ctx, px - 3, groundY - 16, pillarW + 6, 12, 5);
        ctx.fillStyle = '#ffd45c';
        ctx.fill();
        ctx.stroke();
    });
    /* 圆润门楣 */
    var bw = off * 2 + 44;
    var bx = cx - bw / 2;
    rr(ctx, bx, gateTop - 6, bw, 24, 12);
    var bg = ctx.createLinearGradient(0, gateTop - 6, 0, gateTop + 18);
    U.stop(bg, 0, '#ffb27a');
    U.stop(bg, 1, '#ff7a6b');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    /* 门楣金饰与两侧圆头 */
    rr(ctx, bx + 14, gateTop - 2, bw - 28, 8, 4);
    ctx.fillStyle = 'rgba(255,224,122,0.92)';
    ctx.fill();
    circleFill(ctx, bx + 10, gateTop + 6, 8, '#ffd45c');
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
    circleFill(ctx, bx + bw - 10, gateTop + 6, 8, '#ffd45c');
    ctx.stroke();
    /* 小龙角 */
    ctx.save();
    ctx.strokeStyle = '#ffd45c';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 22, gateTop - 4);
    ctx.quadraticCurveTo(cx - 30, gateTop - 18, cx - 14, gateTop - 20);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 22, gateTop - 4);
    ctx.quadraticCurveTo(cx + 30, gateTop - 18, cx + 14, gateTop - 20);
    ctx.stroke();
    ctx.restore();
}

function drawJump(ctx, state, session, sp, t) {
    var ev = sp.meet.events.jump;
    drawBackdrop(ctx, t);
    drawHeader(ctx, session, '第 2/3 项 · 鲤跃龙门', '每队 2 跳取最高 · 按住蓄力，最佳区松手起跳');

    var ar = L.sportsJumpArenaRect();
    Th.card(ctx, ar.x, ar.y, ar.w, ar.h, {
        r: 20, depth: 3, top: '#fffdf7', bottom: '#ffe9ef',
        ink: 'rgba(90,59,49,0.5)', lw: 2
    });

    var cx = ar.x + ar.w / 2 + 18;
    var groundY = ar.y + ar.h - 34;
    var gateTop = ar.y + 26;
    var maxH = jumpMaxH(ev);
    var topY = ar.y + 16;
    function yOf(h) {
        return groundY - clamp(h / maxH, 0, 1.08) * (groundY - topY);
    }

    /* 云朵软垫 */
    var clouds = [[cx - 70, groundY + 8, 34, 10], [cx - 18, groundY + 12, 44, 12], [cx + 42, groundY + 9, 36, 10], [cx + 86, groundY + 13, 26, 9]];
    for (var c = 0; c < clouds.length; c++) {
        ellipse(ctx, clouds[c][0], clouds[c][1], clouds[c][2], clouds[c][3]);
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,59,49,0.3)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
    }

    drawJumpGate(ctx, ar, cx, groundY, gateTop);

    /* 左侧高度尺 */
    var rx = ar.x + 26;
    ctx.strokeStyle = 'rgba(90,59,49,0.4)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rx, groundY);
    ctx.lineTo(rx, topY + 4);
    ctx.stroke();
    for (var tk = 0; tk <= 4; tk++) {
        var ty = groundY - (groundY - topY - 4) * tk / 4;
        ctx.beginPath();
        ctx.moveTo(rx - 4, ty);
        ctx.lineTo(rx + 4, ty);
        ctx.stroke();
    }

    /* 每条鱼当前最高成绩的横线（颜色和下面榜单圆点一致） */
    for (var bi = 0; bi < ev.entrants.length; bi++) {
        var be = ev.entrants[bi];
        var hh = be.best || 0;
        if (hh <= 0) continue;
        var byy = yOf(hh);
        ctx.save();
        ctx.strokeStyle = ENTER_COL[bi];
        ctx.globalAlpha = be.isPlayer ? 0.95 : 0.55;
        ctx.lineWidth = be.isPlayer ? 2.6 : 1.6;
        if (!be.isPlayer) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(cx - 86, byy);
        ctx.lineTo(cx + 86, byy);
        ctx.stroke();
        ctx.restore();
        if (be.isPlayer) {
            rr(ctx, cx + 90, byy - 9, 52, 18, 9);
            ctx.fillStyle = 'rgba(255,253,247,0.92)';
            ctx.fill();
            ctx.strokeStyle = ENTER_COL[bi];
            ctx.lineWidth = 1.6;
            ctx.stroke();
            text(ctx, hh.toFixed(1), cx + 116, byy + 1, 9.5, TT.text, 'center', '800');
        }
    }

    /* 玩家鱼：待机在龙门左边；起跳走弧线 */
    var me = ev.player;
    var fishL = clamp(ar.h * 0.09, 20, 32);
    if (ev.flying) {
        var p = clamp(ev.flyT / JUMP.animSeconds, 0, 1);
        var apexPx = clamp(ev.flying.height / maxH, 0, 1.08) * (groundY - topY - 8);
        var fx = cx - 96 + p * 172;
        var fy = groundY - 20 - Math.sin(p * Math.PI) * apexPx;
        var tilt = -0.55 + p * 1.1;
        drawFishAt(ctx, me.speciesId, me.growth, me.evo || 0, fx, fy, fishL, {
            t: t, phase: 0.4, dir: 1, tilt: tilt, wag: 1.1, dash: 0.8,
            chew: ev.flying.verdict === '完美' ? 0.8 : 0
        });
        if (ev.flying.verdict) {
            var vx = clamp(fx, ar.x + 46, ar.x + ar.w - 46);
            var vy = Math.max(ar.y + 18, fy - fishL - 14);
            outlined(ctx, ev.flying.verdict + ' ' + ev.flying.height.toFixed(1), vx, vy, 12,
                verdictColor(ev.flying.verdict), '#fffdf6', 2.6);
        }
        /* 脚下水花 */
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2;
        for (var s2 = 0; s2 < 2; s2++) {
            ctx.beginPath();
            ctx.arc(cx - 96, groundY - 8, 10 + s2 * 5 + p * 8, Math.PI * 1.1, Math.PI * 1.9);
            ctx.stroke();
        }
        ctx.restore();
    } else {
        var bob = Math.sin(t * 5.5) * 2;
        var squash = ev.holding ? 1.08 : 1;
        drawFishAt(ctx, me.speciesId, me.growth, me.evo || 0, cx - 98, groundY - 24 + bob, fishL, {
            t: t, phase: 0.4, dir: 1, wag: ev.holding ? 1.2 : 0.7,
            dash: ev.holding ? 0.45 : 0.1, scale: squash, chew: 0
        });
        if (ev.holding) {
            /* 蓄力气泡 */
            for (var b2 = 0; b2 < 3; b2++) {
                var pr = 3 + ((t * 22 + b2 * 9) % 14);
                ctx.beginPath();
                ctx.arc(cx - 98 + 28 + Math.sin(t * 3 + b2) * 4, groundY - 44 - pr * 1.6, pr * 0.5, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(255,255,255,0.85)';
                ctx.lineWidth = 1.6;
                ctx.stroke();
            }
        }
    }

    /* 榜单 */
    drawJumpBoard(ctx, ev);

    /* 蓄力区 */
    drawJumpPad(ctx, ev, t);
}

function drawJumpBoard(ctx, ev) {
    var b = L.sportsJumpBoardRect();
    Th.card(ctx, b.x, b.y, b.w, b.h, {
        r: 16, depth: 2, ink: 'rgba(90,59,49,0.5)', lw: 2
    });
    text(ctx, '队伍', b.x + 12, b.y + 14, 9.5, TT.textSoft, 'left', '700');
    text(ctx, '第 1 跳', b.x + b.w * 0.50, b.y + 14, 9.5, TT.textSoft, 'center', '700');
    text(ctx, '第 2 跳', b.x + b.w * 0.68, b.y + 14, 9.5, TT.textSoft, 'center', '700');
    text(ctx, '最高', b.x + b.w - 14, b.y + 14, 9.5, TT.textSoft, 'right', '700');

    for (var i = 0; i < ev.entrants.length; i++) {
        var e = ev.entrants[i];
        var y = b.y + 34 + i * 22;
        if (e.isPlayer) {
            rr(ctx, b.x + 5, y - 10, b.w - 10, 20, 9);
            ctx.fillStyle = 'rgba(255,201,75,0.22)';
            ctx.fill();
        }
        circleFill(ctx, b.x + 13, y, 4.2, ENTER_COL[i]);
        var nm = e.isPlayer ? '我的鱼' : e.team;
        text(ctx, nm, b.x + 22, y + 1, 10, TT.text, 'left', '800', 80);
        for (var k = 0; k < JUMP.attempts; k++) {
            var a = e.attempts[k];
            var ax = b.x + b.w * (k === 0 ? 0.50 : 0.68);
            text(ctx, a ? a.height.toFixed(1) : '·', ax, y + 1, 9.8,
                a ? TT.text : TT.textSoft, 'center', '700');
        }
        text(ctx, e.best ? e.best.toFixed(1) : '—', b.x + b.w - 14, y + 1, 10.5,
            e.isPlayer ? TT.goldDeep : TT.text, 'right', '800');
    }
}

function drawJumpPad(ctx, ev, t) {
    var pad = L.sportsJumpPadRect();
    Th.card(ctx, pad.x, pad.y, pad.w, pad.h, {
        r: 18, depth: 3, ink: 'rgba(90,59,49,0.5)', lw: 2
    });
    var c = ev.holding ? ev.charge : (ev.lastCharge || 0);
    var verdict = ev.holding ? '' : (ev.lastVerdict || '');

    var status;
    if (ev.over) status = '本项结束';
    else if (ev.flying) status = '起跳！';
    else if (ev.holding) status = '蓄力中 ' + Math.round(ev.charge) + '% · 松手起跳！';
    else if (ev.attemptsLeft > 0) {
        status = '第 ' + (ev.player.attempts.length + 1) + ' / ' + JUMP.attempts + ' 跳 · 按住屏幕蓄力';
    } else status = '等待落地…';
    text(ctx, status, pad.x + 16, pad.y + 20, 12, TT.text, 'left', '800', pad.w - 32);
    if (verdict) {
        text(ctx, verdict + ' · ' + (ev.lastHeight || 0).toFixed(1), pad.x + pad.w - 16, pad.y + 20, 12,
            verdictColor(verdict), 'right', '800');
    }

    /* 蓄力条 */
    var bx = pad.x + 18, bw = pad.w - 36;
    var by = pad.y + 40, bh = 24;
    rr(ctx, bx, by, bw, bh, bh / 2);
    ctx.fillStyle = 'rgba(90,59,49,0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,59,49,0.45)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    var zx0 = bx + bw * (JUMP.perfectMin / JUMP.chargeMax);
    var zx1 = bx + bw * (JUMP.perfectMax / JUMP.chargeMax);
    rr(ctx, zx0, by + 2.5, zx1 - zx0, bh - 5, 9);
    ctx.fillStyle = 'rgba(88,201,154,0.72)';
    ctx.fill();
    var zcx = bx + bw * (JUMP.center / JUMP.chargeMax);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(zcx, by + 4);
    ctx.lineTo(zcx, by + bh - 4);
    ctx.stroke();

    if (c > 0) {
        var cw = Math.max(8, bw * clamp(c / JUMP.chargeMax, 0, 1));
        ctx.save();
        rr(ctx, bx, by, bw, bh, bh / 2);
        ctx.clip();
        rr(ctx, bx + 2, by + 2, cw - 4, bh - 4, 9);
        var fg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
        U.stop(fg, 0, '#ffd76e');
        U.stop(fg, 1, '#ff8f5a');
        ctx.fillStyle = fg;
        ctx.globalAlpha = ev.holding ? 0.92 : 0.55;
        ctx.fill();
        ctx.restore();
        /* 指针 */
        var mx = bx + bw * clamp(c / JUMP.chargeMax, 0, 1);
        ctx.beginPath();
        ctx.moveTo(mx, by - 5);
        ctx.lineTo(mx - 6, by - 13);
        ctx.lineTo(mx + 6, by - 13);
        ctx.closePath();
        ctx.fillStyle = ev.holding ? TT.vermilion : TT.textSoft;
        ctx.fill();
        ctx.strokeStyle = TT.ink;
        ctx.lineWidth = 1.4;
        ctx.stroke();
    }

    text(ctx, '0', bx, by + bh + 11, 8.5, TT.textSoft, 'center', '600');
    text(ctx, '最佳 ' + JUMP.perfectMin + '~' + JUMP.perfectMax + '%', zcx, by + bh + 11, 9, '#2f8f68', 'center', '800');
    text(ctx, '110%', bx + bw, by + bh + 11, 8.5, TT.textSoft, 'center', '600');

    /* 大提示按钮/文字 */
    var hintY = by + bh + 38;
    var room = pad.y + pad.h - hintY - 8;
    if (!ev.over && room > 24) {
        var hint;
        if (ev.holding) hint = '松 手 起 跳 !';
        else if (ev.flying) hint = '飞 起 来 了 …';
        else hint = '按 住 屏 幕 蓄 力';
        var hh = Math.min(64, Math.max(34, Math.round(room * 0.62)));
        var hb = { x: pad.x + 16, y: hintY + Math.round((room - hh) / 2), w: pad.w - 32, h: hh };
        Th.jelly(ctx, hb.x, hb.y, hb.w, hb.h, {
            top: ev.holding ? '#ffd76e' : '#9be6ff',
            bottom: ev.holding ? '#ff9b40' : '#4fb9ee',
            deep: ev.holding ? TT.yellowDeep : 'rgba(12,80,140,0.28)',
            r: 18, depth: 3,
            ink: ev.holding ? '#8a3d12' : '#2b6b85', lw: 2.2
        });
        outlined(ctx, hint, hb.x + hb.w / 2, hb.y + hb.h / 2 + 1, Math.min(19, hb.h * 0.36),
            '#fffdf6', ev.holding ? '#8a3d12' : '#2b6b85', 2.4);
    }
}

/* ---------------- 搏斗 ---------------- */

function shortName(ent) {
    return ent ? (ent.isPlayer ? '我的鱼' : ent.team) : '—';
}

function drawBracket(ctx, ev) {
    var b = L.sportsGrappleBracketRect();
    Th.card(ctx, b.x, b.y, b.w, b.h, {
        r: 16, depth: 2, ink: 'rgba(90,59,49,0.5)', lw: 2
    });
    var B = ev.bracket;
    var E = ev.entrants;
    var half = b.w / 2;

    function col(x, label, match) {
        text(ctx, label, x, b.y + 13, 9, TT.textSoft, 'left', '700');
        var lines = [[match.a, match.winner], [match.b, match.winner]];
        for (var i = 0; i < 2; i++) {
            var id = lines[i][0];
            if (!id) { text(ctx, '待定', x + 12, b.y + 30 + i * 16, 9.5, TT.textSoft, 'left', '600'); continue; }
            var win = match.winner && match.winner === id;
            var lose = match.winner && match.winner !== id;
            if (win) circleFill(ctx, x + 5, b.y + 30 + i * 16, 3.6, '#58c99a');
            text(ctx, shortName(E[id]), x + 12, b.y + 30 + i * 16, 9.8,
                win ? '#2f8f68' : lose ? TT.textSoft : TT.text, 'left', win ? '800' : '700', half - 34);
        }
    }
    col(b.x + 12, '半决赛 1', B.sf1);
    col(b.x + half + 6, '半决赛 2', B.sf2);

    /* 底部一行：当前阶段 / 冠军 */
    var line;
    if (ev.championId) {
        line = '冠军：' + shortName(E[ev.championId]) + ' · 亚军：' + shortName(E[ev.runnerUpId]);
        if (ev.thirdId) line += ' · 季军：' + shortName(E[ev.thirdId]);
    } else if (B.final.a) {
        line = '决赛：' + shortName(E[B.final.a]) + ' VS ' + shortName(E[B.final.b]);
    } else {
        line = '半决赛进行中…';
    }
    rr(ctx, b.x + 8, b.y + 59, b.w - 16, 19, 9.5);
    ctx.fillStyle = 'rgba(255,201,75,0.22)';
    ctx.fill();
    text(ctx, line, b.x + 15, b.y + 69, 9.2, TT.text, 'left', '700', b.w - 30);
}

function drawGrapple(ctx, state, session, sp, t) {
    var ev = sp.meet.events.grapple;
    drawBackdrop(ctx, t);
    drawHeader(ctx, session, '第 3/3 项 · 搏斗', '4 队淘汰赛 · 半决赛 → 决赛 · 连点屏幕拔河');

    drawBracket(ctx, ev);

    var ar = L.sportsGrappleArenaRect();
    Th.card(ctx, ar.x, ar.y, ar.w, ar.h, {
        r: 20, depth: 3, top: '#fffdf7', bottom: '#ffe9d6',
        ink: 'rgba(90,59,49,0.5)', lw: 2
    });

    var cx = ar.x + ar.w / 2;
    var py = ar.y + ar.h * 0.60;
    var rx = Math.min(132, ar.w * 0.36);
    var ry = rx * 0.32;

    /* 顶部小彩旗 + 轮次徽章：把擂台上方的空处填起来，也一眼看清在打哪一轮 */
    ctx.save();
    ctx.strokeStyle = 'rgba(90,59,49,0.35)';
    ctx.lineWidth = 1.2;
    var flagX0 = cx - 78, flagX1 = cx + 78, flagY = ar.y + 12;
    ctx.beginPath();
    ctx.moveTo(flagX0, flagY);
    ctx.quadraticCurveTo(cx, flagY + 12, flagX1, flagY);
    ctx.stroke();
    for (var fl = 0; fl < 7; fl++) {
        var ft = fl / 6;
        var fx0 = flagX0 + (flagX1 - flagX0) * ft;
        var fy0 = flagY + Math.sin(ft * Math.PI) * 6;
        ctx.beginPath();
        ctx.moveTo(fx0 - 5, fy0);
        ctx.lineTo(fx0 + 5, fy0);
        ctx.lineTo(fx0, fy0 + 10);
        ctx.closePath();
        ctx.fillStyle = ENTER_COL[fl % ENTER_COL.length];
        ctx.fill();
    }
    ctx.restore();
    var roundTag = ev.round === 'semi' ? '半决赛' : ev.round === 'final' ? '决赛' : '季军赛';
    var tagW = 62;
    rr(ctx, ar.x + 12, ar.y + 10, tagW, 20, 10);
    ctx.fillStyle = 'rgba(255,201,75,0.30)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,59,49,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    text(ctx, roundTag, ar.x + 12 + tagW / 2, ar.y + 21, 10, TT.text, 'center', '800');

    /* 擂台：软糖圆台 + 贝壳围栏 */
    ellipse(ctx, cx, py + ry * 0.5, rx * 1.04, ry * 1.04);
    ctx.fillStyle = 'rgba(90,59,49,0.14)';
    ctx.fill();
    ellipse(ctx, cx, py + ry * 0.35, rx, ry);
    var plat = ctx.createLinearGradient(0, py - ry, 0, py + ry * 1.4);
    U.stop(plat, 0, '#ffb7c6');
    U.stop(0.5, '#ff9fb4');
    U.stop(1, '#e86f88');
    ctx.fillStyle = plat;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ellipse(ctx, cx, py + ry * 0.18, rx * 0.9, ry * 0.86);
    ctx.fillStyle = 'rgba(255,246,214,0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,59,49,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    /* 台面交叉海草 */
    ctx.save();
    ctx.strokeStyle = 'rgba(88,201,154,0.55)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.34, py + ry * 0.2);
    ctx.quadraticCurveTo(cx, py + ry * 0.05, cx + rx * 0.34, py + ry * 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.3, py + ry * 0.32);
    ctx.quadraticCurveTo(cx, py + ry * 0.48, cx + rx * 0.3, py + ry * 0.32);
    ctx.stroke();
    ctx.restore();
    /* 后沿贝壳围栏 */
    for (var s = 0; s < 7; s++) {
        var ang = Math.PI * (1.08 + s * 0.14);
        var sx = cx + Math.cos(ang) * rx * 0.86;
        var sy = py + Math.sin(ang) * ry * 0.86 + ry * 0.1;
        circleFill(ctx, sx, sy, 6, s % 2 ? '#ffd0dc' : '#c8f0ff');
        ctx.strokeStyle = 'rgba(90,59,49,0.55)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
    }

    var me = ev.entrants[ev.playerId];
    var opp = ev.entrants[ev.opponentId];
    var shift = ev.rope * 24;
    var fishY = py - 26;
    var fishL = clamp(ar.h * 0.105, 18, 30);
    var meX = cx - rx * 0.42 + shift;
    var opX = cx + rx * 0.42 + shift;
    var fighting = ev.phase === 'fight';
    var winning = ev.rope > 0.08;
    var losing = ev.rope < -0.08;

    /* 绳子 */
    ctx.save();
    ctx.strokeStyle = '#c98a4b';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(meX + fishL * 1.0, fishY + 6);
    ctx.quadraticCurveTo(cx + shift * 1.4, fishY + 16, opX - fishL * 1.0, fishY + 6);
    ctx.stroke();
    circleFill(ctx, cx + shift * 1.4, fishY + 15, 5.5, '#ffd45c');
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    var bob = Math.sin(t * 6) * 1.6;
    drawFishAt(ctx, me.speciesId, me.growth, me.evo || 0, meX, fishY + bob, fishL, {
        t: t, phase: 0.2, dir: 1,
        wag: 1.0, dash: fighting ? (ev.taps ? 0.7 : 0.25) : 0.1,
        chew: (winning && fighting) ? 0.7 : (fighting ? 0.35 : 0),
        dance: (ev.roundWon && ev.phase === 'roundEnd') ? 0.7 : 0
    });
    drawFishAt(ctx, opp.speciesId, opp.growth, opp.evo || 0, opX, fishY + Math.sin(t * 6 + 1.5) * 1.6, fishL, {
        t: t, phase: 1.6, dir: -1,
        wag: 1.0, dash: fighting ? (losing ? 0.8 : 0.3) : 0.1,
        chew: losing && fighting ? 0.4 : 0.15,
        dance: (ev.roundWon === false && ev.phase === 'roundEnd') ? 0.6 : 0
    });

    /* 力量标签 */
    var pillY = py + ry * 1.45;
    drawPowerPill(ctx, cx - rx * 0.66 + shift * 0.3, pillY, '我的鱼 ' + Math.round(me.power));
    drawPowerPill(ctx, cx + rx * 0.66 + shift * 0.3, pillY, shortName(opp) + ' ' + Math.round(opp.power));

    /* 计时 */
    if (fighting) {
        var left = Math.max(0, GRAP.timeLimit - ev.t);
        text(ctx, left.toFixed(1) + 's', ar.x + ar.w - 14, ar.y + 20, 10.5, TT.textSoft, 'right', '800');
    }

    /* 拔河进度条 */
    var barX = ar.x + 30, barW = ar.w - 60, barY = ar.y + ar.h - 24;
    rr(ctx, barX, barY, barW, 12, 6);
    ctx.fillStyle = 'rgba(90,59,49,0.14)';
    ctx.fill();
    var midX = barX + barW / 2;
    ctx.strokeStyle = 'rgba(90,59,49,0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(midX, barY - 3);
    ctx.lineTo(midX, barY + 15);
    ctx.stroke();
    var knobX = midX + clamp(ev.rope, -1, 1) * (barW / 2 - 8);
    circleFill(ctx, knobX, barY + 6, 8.5, ev.rope >= 0 ? '#ff8f5a' : '#7ec8f2');
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, '我', barX - 4, barY + 6, 9.5, TT.text, 'right', '800');
    text(ctx, '敌', barX + barW + 4, barY + 6, 9.5, TT.textSoft, 'left', '800');

    /* 底部操作板 */
    drawGrapplePad(ctx, ev, t);
}

function drawPowerPill(ctx, cx, y, str) {
    var w = 78;
    rr(ctx, cx - w / 2, y - 9, w, 18, 9);
    ctx.fillStyle = 'rgba(255,253,247,0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,59,49,0.4)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(ctx, str, cx, y + 1, 9, TT.text, 'center', '800', w - 8);
}

function drawGrapplePad(ctx, ev, t) {
    var pad = L.sportsGrapplePadRect();
    Th.card(ctx, pad.x, pad.y, pad.w, pad.h, {
        r: 18, depth: 3, ink: 'rgba(90,59,49,0.5)', lw: 2
    });
    var me = ev.entrants[ev.playerId];
    var opp = ev.entrants[ev.opponentId];
    var roundName = ev.round === 'semi' ? '半决赛' : ev.round === 'final' ? '决赛' : '季军赛';

    if (ev.over) {
        var res = ev.playerRank === 1 ? '冠军！' : ev.playerRank === 2 ? '亚军！' : ev.playerRank === 3 ? '季军！' : '第 4 名';
        outlined(ctx, res, pad.x + pad.w / 2, pad.y + pad.h / 2, 24, TT.goldDeep, '#fffdf6', 3);
        return;
    }

    if (ev.phase === 'roundEnd') {
        var won = ev.roundWon;
        var msg = ev.round === 'semi'
            ? (won ? '赢下半决赛！' : '惜败半决赛…')
            : (won ? '决赛获胜，夺冠！' : '决赛惜败，拿到亚军');
        outlined(ctx, msg, pad.x + pad.w / 2, pad.y + 22, 17,
            won ? '#2f8f68' : TT.coral, '#fffdf6', 2.6);
        var nextLabel = ev.round === 'semi'
            ? (won ? '进入决赛' : '进入季军赛')
            : '查看结果';
        var areaY2 = pad.y + 44;
        var areaH2 = pad.h - 44 - 14;
        var bh2 = clamp(Math.round(areaH2 * 0.72), 46, 150);
        var br2 = { x: pad.x + 16, y: areaY2 + Math.round((areaH2 - bh2) / 2), w: pad.w - 32, h: bh2 };
        drawButton(ctx, br2, nextLabel, '点击继续', { pal: ev.round === 'semi' && !won ? 'sky' : 'yellow' });
        return;
    }

    text(ctx, roundName + ' · ' + (ev.round === 'semi' ? '4 进 2' : ev.round === 'final' ? '决出冠亚军' : '决出季军') +
        ' · 对位：' + shortName(opp), pad.x + 16, pad.y + 18, 11, TT.text, 'left', '800', pad.w - 32);
    text(ctx, '趁对手发力间隙猛点！你的力量 ' + Math.round(me.power) + ' vs 对手 ' + Math.round(opp.power),
        pad.x + 16, pad.y + 35, 9.5, TT.textSoft, 'left', '600', pad.w - 32);

    var areaY3 = pad.y + 48;
    var areaH3 = pad.h - 48 - 14;
    var bh3 = clamp(Math.round(areaH3 * 0.74), 52, 170);
    var br = { x: pad.x + 14, y: areaY3 + Math.round((areaH3 - bh3) / 2), w: pad.w - 28, h: bh3 };
    Th.jelly(ctx, br.x, br.y, br.w, br.h, {
        top: '#ff9fb6', bottom: '#ff6a87', deep: 'rgba(150,30,60,0.26)',
        r: 22, depth: 5, ink: '#6a1e35', lw: 2.6
    });
    ctx.save();
    rr(ctx, br.x, br.y, br.w, br.h, 22);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 9;
    var baseR2 = Math.min(br.w, br.h) * 0.36;
    for (var ring2 = 0; ring2 < 3; ring2++) {
        ctx.beginPath();
        ctx.arc(br.x + br.w / 2, br.y + br.h / 2, baseR2 + ring2 * baseR2 * 0.62, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();
    var pulse = 1 + Math.sin(t * 7) * 0.012;
    ctx.save();
    ctx.translate(br.x + br.w / 2, br.y + br.h / 2);
    ctx.scale(pulse, pulse);
    outlined(ctx, '连 点 推 !', 0, -6, Math.min(28, br.h * 0.24), '#fffdf6', '#6a1e35', 3);
    text(ctx, '点屏幕任意位置都算 · 已推 ' + (ev.taps || 0) + ' 下', 0, 22, 10.5, 'rgba(255,255,255,0.94)', 'center', '600');
    ctx.restore();
}

/* ---------------- 单项结算 ---------------- */

function drawEventEnd(ctx, state, session, sp, t) {
    drawBackdrop(ctx, t);
    var ev = sp.meet.order[sp.idx] ? sp.meet.events[sp.meet.order[sp.idx]] : null;
    var evCfg = EVENTS[sp.idx];
    drawHeader(ctx, session, '小鱼运动会', '第 ' + (sp.idx + 1) + ' / 3 项 · ' + evCfg.name);

    if (!ev) return;
    var card = L.sportsEventEndCardRect();
    ctx.save();
    ctx.shadowColor = 'rgba(60,40,28,0.45)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    Th.card(ctx, card.x, card.y, card.w, card.h, {
        r: 22, depth: 4, ink: TT.ink, lw: 2.6
    });
    ctx.restore();

    text(ctx, '第 ' + (sp.idx + 1) + ' 项 · ' + evCfg.name, card.x + card.w / 2, card.y + 26, 15, TT.text, 'center', '800');

    var rank = ev.playerRank || 4;
    var rankCol = rank === 1 ? '#e0891f' : rank === 2 ? '#5f7387' : rank === 3 ? '#b0692f' : TT.textSoft;
    var rw = 36;
    ctx.save();
    ctx.beginPath();
    ctx.arc(card.x + card.w / 2, card.y + 78, rw, 0, Math.PI * 2);
    var rg = ctx.createLinearGradient(0, card.y + 78 - rw, 0, card.y + 78 + rw);
    U.stop(rg, 0, rank === 1 ? '#ffe07a' : rank === 2 ? '#eef2f6' : rank === 3 ? '#f6c79a' : '#f0e8e0');
    U.stop(rg, 1, rank === 1 ? '#ffb02e' : rank === 2 ? '#b9c5d1' : rank === 3 ? '#d38a4e' : '#d9cec4');
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
    outlined(ctx, String(rank), card.x + card.w / 2, card.y + 79, 30, '#fffdf6', rankCol, 3);

    text(ctx, sports.rankName(rank), card.x + card.w / 2, card.y + 128, 20, rankCol, 'center', '800');
    text(ctx, '+' + sports.pointsFor(rank) + ' 分', card.x + card.w / 2, card.y + 152, 13, '#2f8f68', 'center', '800');

    /* 全场名次 */
    var list = sports.rankingOf(ev);
    var top = card.y + 176;
    for (var i = 0; i < list.length; i++) {
        var y = top + i * 34;
        if (list[i].isPlayer) {
            rr(ctx, card.x + 16, y - 14, card.w - 32, 28, 12);
            ctx.fillStyle = 'rgba(255,201,75,0.26)';
            ctx.fill();
        }
        var c = list[i].rank === 1 ? '#e0891f' : list[i].rank === 2 ? '#5f7387' : list[i].rank === 3 ? '#b0692f' : TT.textSoft;
        circleFill(ctx, card.x + 32, y, 10, list[i].rank === 1 ? '#ffd45c' : list[i].rank === 2 ? '#e5ebf0' : '#f0dcc8');
        ctx.strokeStyle = TT.ink;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        text(ctx, String(list[i].rank), card.x + 32, y + 1, 10.5, TT.text, 'center', '800');
        text(ctx, (list[i].isPlayer ? '我的鱼' : list[i].team) + ' · ' + list[i].name,
            card.x + 50, y + 1, 11, list[i].isPlayer ? TT.text : TT.textSoft, 'left', list[i].isPlayer ? '800' : '600', 140);
        if (list[i].value) text(ctx, list[i].value, card.x + card.w - 22, y + 1, 10.5, c, 'right', '800');
    }

    var br = L.sportsEventEndBtnRect();
    var isLast = sp.idx >= sp.meet.order.length - 1;
    var nextName = isLast ? '' : (EVENTS[sp.idx + 1] ? EVENTS[sp.idx + 1].name : '');
    drawButton(ctx, br, isLast ? '查看总成绩' : '下一项：' + nextName, '', { pal: isLast ? 'green' : 'yellow' });
}

/* ---------------- 总成绩 ---------------- */

function drawMeetEnd(ctx, state, session, sp, t) {
    drawBackdrop(ctx, t);
    drawHeader(ctx, session, '小鱼运动会', '三项总成绩 · 名次积分 4 / 3 / 2 / 1');

    var meet = sp.meet;
    var score = meet.score || sports.meetScore(meet);
    var tier = meet.reward ? { key: meet.reward.key, name: meet.reward.name, coins: meet.reward.coins, bait: meet.reward.bait, oyster: meet.reward.oyster } : null;
    if (!tier) {
        var tt = sports.rewardTier(score);
        tier = { key: tt.key, name: tt.name, coins: tt.coins, bait: tt.bait, oyster: tt.oyster };
    }
    var mc = MEDAL_COL[tier.key] || MEDAL_COL.bronze;

    var card = L.sportsMeetEndCardRect();
    ctx.save();
    ctx.shadowColor = 'rgba(60,40,28,0.45)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    Th.card(ctx, card.x, card.y, card.w, card.h, {
        r: 22, depth: 4, ink: TT.ink, lw: 2.6
    });
    ctx.restore();

    text(ctx, '运动会总成绩', card.x + card.w / 2, card.y + 24, 17, TT.text, 'center', '800');

    /* 奖牌 */
    var mx = card.x + card.w / 2, my = card.y + 72;
    ctx.beginPath();
    ctx.arc(mx, my, 32, 0, Math.PI * 2);
    var mg = ctx.createLinearGradient(0, my - 32, 0, my + 32);
    U.stop(mg, 0, mc.top);
    U.stop(mg, 1, mc.bottom);
    ctx.fillStyle = mg;
    ctx.fill();
    ctx.strokeStyle = TT.ink;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(mx, my - 7, 22, Math.PI * 1.1, Math.PI * 1.9);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
    outlined(ctx, tier.name.replace('牌', ''), mx, my + 1, 26, '#fffdf6', mc.ink, 3);

    text(ctx, tier.name + ' · 总积分 ' + score + ' / 12', card.x + card.w / 2, card.y + 122, 16, mc.text, 'center', '800');

    /* 奖励 */
    var ry = card.y + 148;
    rr(ctx, card.x + 18, ry, card.w - 36, 58, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.66)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,59,49,0.22)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(ctx, '奖励', card.x + 32, ry + 16, 10.5, TT.textSoft, 'left', '700');
    var rewardTxt = '鱼币 +' + wallet.format(tier.coins || 0);
    if (tier.bait) rewardTxt += ' · 鱼饵 ×' + tier.bait;
    if (tier.oyster) rewardTxt += ' · 珍珠贝 ×' + tier.oyster;
    text(ctx, rewardTxt, card.x + 32, ry + 38, 12.5, TT.goldDeep, 'left', '800', card.w - 64);

    /* 三项名次 */
    var sy = card.y + 224;
    var startIdx = Math.max(0, sy);
    for (var i = 0; i < meet.order.length; i++) {
        var evId = meet.order[i];
        var ev = meet.events[evId];
        var evCfg = EVENTS[i];
        var y = sy + i * 30 + 14;
        var rk = ev.playerRank || 4;
        var rc = rk === 1 ? '#e0891f' : rk === 2 ? '#5f7387' : rk === 3 ? '#b0692f' : TT.textSoft;
        circleFill(ctx, card.x + 34, y, 11, evColor(evId)[0]);
        ctx.strokeStyle = 'rgba(90,59,49,0.5)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        text(ctx, evGlyph(evId), card.x + 34, y + 1, 9.5, TT.text, 'center', '800');
        text(ctx, evCfg.name, card.x + 52, y + 1, 11.5, TT.text, 'left', '800');
        text(ctx, sports.rankName(rk), card.x + card.w - 62, y + 1, 11, rc, 'right', '800');
        text(ctx, '+' + sports.pointsFor(rk) + ' 分', card.x + card.w - 22, y + 1, 11, '#2f8f68', 'right', '800');
    }

    var left = sports.attemptsLeft(state, Date.now());
    text(ctx, '今日剩余 ' + left + ' / ' + S.dailyLimit + ' 次 · 历史最佳 ' + (state.sports && state.sports.best || score) + ' 分',
        card.x + card.w / 2, card.y + card.h - 82, 10, TT.textSoft, 'center', '600', card.w - 40);

    var b0 = L.sportsMeetEndBtnRect(0);
    var b1 = L.sportsMeetEndBtnRect(1);
    drawButton(ctx, b0, '再来一场', '', { pal: 'green' });
    drawButton(ctx, b1, '返回鱼塘', '', { pal: 'yellow' });
}

/* ---------------- 入口 ---------------- */

function draw(ctx, state, session) {
    var sp = session && session.sports;
    if (!sp || !sp.open) return;
    var t = (state && state.t) || 0;

    ctx.save();
    ctx.globalAlpha = 1;
    if (sp.phase === 'lineup') drawLineup(ctx, state, session, sp, t);
    else if (sp.phase === 'race') drawRace(ctx, state, session, sp, t);
    else if (sp.phase === 'jump') drawJump(ctx, state, session, sp, t);
    else if (sp.phase === 'grapple') drawGrapple(ctx, state, session, sp, t);
    else if (sp.phase === 'eventEnd') drawEventEnd(ctx, state, session, sp, t);
    else if (sp.phase === 'meetEnd') drawMeetEnd(ctx, state, session, sp, t);
    ctx.restore();
}

module.exports = {
    draw: draw
};
