/* ============================================================
 * render/breed.js · 繁育浮层（0.25.0 简化）
 *
 * 为什么是浮层而不是第 6 个页签：页签已经 5 个、宽度见底（68px），
 * 再塞一个就装不下四个字。繁育是「偶尔进来做一次」的操作，
 * 用一个盖在仓库页上的全屏卡片更合适。
 *
 * 0.25.0 去掉了鱼卵 / 孵化栏 / 培育缸：
 *   配种 → 鱼苗直接进鱼篓（仓库「鱼」页），没有倒计时和中间容器。
 * 繁育面板也不再藏一层「选亲本」弹窗：直接把可繁殖的成鱼列出来，
 * 点一条雌鱼 = 选母方、点一条雄鱼 = 选父方；饿着 / 疲劳的鱼会
 * 暗色显示原因，点它只给提示、不会被选中。
 *
 * 卡内信息层级：
 *   亲本槽 ×2（已选）→ 消耗预览 → 开始繁育 → 规则提示
 *   → 可繁殖的鱼（2 列鱼卡，直接点选）
 * ============================================================ */

var C = require('./canvas.js');
var U = require('./util.js');
var L = require('../ui/layout.js');
var cfg = require('../config/index.js');
var fishLib = require('../core/fish.js');
var breed = require('../core/breed.js');
var wallet = require('../core/wallet.js');
var art = require('./fishart.js');
var Th = require('./theme.js');
var TT = Th.T;

var W = C.W;
var H = C.H;

function rr(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.arcTo(x + w, y, x + w, y + rad, rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
    ctx.lineTo(x + rad, y + h);
    ctx.arcTo(x, y + h, x, y + h - rad, rad);
    ctx.lineTo(x, y + rad);
    ctx.arcTo(x, y, x + rad, y, rad);
    ctx.closePath();
}

/* 倒计时 mm:ss（疲劳冷却用） */
function clock(sec) {
    var s = Math.max(0, Math.ceil(sec));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' + r : r);
}

function sexColor(sex) {
    return sex === 'f' ? '#d2799f' : '#6b9ad0';
}

function sexMark(sex) {
    return sex === 'f' ? '♀' : '♂';
}

function drawMask(ctx) {
    ctx.fillStyle = 'rgba(60,42,32,0.74)';
    ctx.fillRect(0, 0, W, H);
}

function drawCard(ctx, c) {
    ctx.save();
    ctx.shadowColor = 'rgba(60,40,28,0.7)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    Th.jelly(ctx, c.x, c.y, c.w, c.h, {
        top: TT.cardTop, bottom: TT.cardBottom, deep: TT.cardDeep,
        r: 24, depth: 6, ink: TT.ink, lw: 3, gloss: false
    });
    ctx.restore();
}

function drawHeader(ctx, c) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 17px ' + TT.font;
    ctx.fillStyle = TT.text;
    ctx.fillText('繁育', c.x + 20, c.y + 26);

    ctx.font = '600 10.5px ' + TT.font;
    ctx.fillStyle = TT.textSoft;
    ctx.fillText('雌定鱼种 · 雄供词条', c.x + 68, c.y + 27);

    /* 关闭 */
    var r = L.breedCloseRect();
    Th.badge(ctx, r.x + r.w / 2, r.y + r.h / 2, r.w / 2, {
        top: TT.greyTop, bottom: TT.greyBottom, ink: TT.ink, lw: 2
    });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 15px ' + TT.font;
    ctx.fillStyle = TT.text;
    ctx.fillText('✕', r.x + r.w / 2, r.y + r.h / 2 + 0.5);
}

/* 一条鱼当前能不能繁育；不能的话给一句短原因 */
function stateOfCandidate(f, fatigue, hungry) {
    if (hungry) return { ok: false, text: '饥饿 · 先喂饱', color: TT.coral };
    if (fatigue > 0) return { ok: false, text: '疲劳 ' + clock(fatigue), color: TT.coral };
    return { ok: true, text: '可繁育', color: '#3f9873' };
}

/* ---------------- 亲本槽 ---------------- */

function drawParentSlot(ctx, state, session, k, fishId) {
    var r = L.breedParentRect(k);
    var f = fishId ? breed.findFish(state, fishId) : null;
    var want = k === 0 ? 'f' : 'm';
    var fatigue = f ? breed.fatigueLeft(f) : 0;
    var hungry = f ? fishLib.isHungry(f) : false;
    var bad = f && (fatigue > 0 || hungry);

    Th.card(ctx, r.x, r.y, r.w, r.h, {
        r: 16, depth: 3,
        ink: f ? (bad ? TT.coral : TT.gold) : 'rgba(90,59,49,0.26)',
        lw: f ? 2 : 1.6
    });

    /* 槽位标签 */
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 9.5px ' + TT.font;
    ctx.fillStyle = sexColor(want);
    ctx.fillText(k === 0 ? '♀ 雌鱼 · 定鱼种' : '♂ 雄鱼 · 供词条', r.x + 10, r.y + 12);

    if (!f) {
        /* 空槽：圆形虚线 + 提示 */
        ctx.beginPath();
        ctx.arc(r.x + 32, r.y + 50, 18, 0, 6.2832);
        ctx.strokeStyle = sexColor(want);
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 15px ' + TT.font;
        ctx.fillStyle = sexColor(want);
        ctx.globalAlpha = 0.55;
        ctx.fillText('+', r.x + 32, r.y + 50);
        ctx.globalAlpha = 1;

        ctx.textAlign = 'left';
        ctx.font = '600 10.5px ' + TT.font;
        ctx.fillStyle = TT.textSoft;
        ctx.fillText('点下方' + (want === 'f' ? '雌' : '雄') + '鱼选中', r.x + 56, r.y + 50);
        return;
    }

    var sp = fishLib.speciesById(f.speciesId);

    /* 缩略图 */
    ctx.save();
    rr(ctx, r.x + 8, r.y + 22, 42, 42, 12);
    ctx.fillStyle = 'rgba(90,59,49,0.16)';
    ctx.fill();
    ctx.restore();
    art.drawThumb(ctx, sp.id, r.x + 10, r.y + 24, 38, 38, { t: state.t, phase: k * 1.7 });

    /* 名字 + 性别 + 稀有度 */
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 12px ' + TT.font;
    ctx.fillStyle = TT.text;
    ctx.fillText(sp.name, r.x + 56, r.y + 32);

    ctx.font = '800 11px ' + TT.font;
    ctx.fillStyle = sexColor(f.sex);
    var sexTxt = sexMark(f.sex);
    ctx.fillText(sexTxt, r.x + 56, r.y + 47);
    var sexW = ctx.measureText(sexTxt).width;

    ctx.font = '600 9.5px ' + TT.font;
    ctx.fillStyle = TT.textSoft;
    ctx.fillText(U.fitText(ctx, sp.rarity + ' · Σlv ' + fishLib.traitSumOf(f), Math.max(24, r.w - 56 - sexW - 8)),
        r.x + 56 + sexW + 4, r.y + 47);

    /* 状态行：饥饿 / 疲劳 / 成长·卖价（窄屏自动只留成长） */
    ctx.font = '600 9.5px ' + TT.font;
    var infoW = Math.max(30, r.w - 56 - 6);
    if (hungry) {
        ctx.fillStyle = TT.coral;
        ctx.fillText('饥饿 · 先喂饱再繁育', r.x + 56, r.y + 60);
    } else if (fatigue > 0) {
        ctx.fillStyle = TT.coral;
        ctx.fillText('疲劳 ' + clock(fatigue), r.x + 56, r.y + 60);
    } else {
        ctx.fillStyle = TT.textSoft;
        var gtxt = '成长 ' + Math.round(f.growth) + '%';
        var ftxt = gtxt + ' · 卖 ' + wallet.format(fishLib.sellPriceOf(f, state.shellLv));
        ctx.fillText(ctx.measureText(ftxt).width <= infoW ? ftxt : gtxt, r.x + 56, r.y + 60);
    }

    /* 词条小条：最多两条，放得下就画 */
    var traits = f.traits || [];
    for (var i = 0; i < traits.length && i < 2; i++) {
        var def = fishLib.traitDef(traits[i].id);
        if (!def) continue;
        var lv = fishLib.traitLvOf(traits[i]);
        var tx = r.x + 56 + i * 52;
        var ty = r.y + r.h - 12;
        if (tx + 48 > r.x + r.w - 4) break;
        rr(ctx, tx, ty - 7, 48, 14, 7);
        ctx.fillStyle = (cfg.traits.lvBg || [])[lv] || 'rgba(90,59,49,0.14)';
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.font = '700 9px ' + TT.font;
        ctx.fillStyle = (cfg.traits.lvColor || [])[lv] || TT.gold;
        ctx.fillText(def.name + ' L' + lv, tx + 24, ty);
    }
}

/* ---------------- 预览 + 繁育按钮 ---------------- */

function drawPreview(ctx, state, session, c, chk) {
    var r = L.breedPreviewRect();
    rr(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fillStyle = 'rgba(90,59,49,0.12)';
    ctx.fill();
    ctx.textBaseline = 'middle';

    if (!chk.ok) {
        ctx.textAlign = 'left';
        ctx.font = '700 11px ' + TT.font;
        ctx.fillStyle = TT.coral;
        ctx.fillText(U.fitText(ctx, chk.text || '还不能繁育', r.w - 24), r.x + 12, r.y + r.h / 2);
        return;
    }

    var sp = chk.species;
    var slots = fishLib.traitSlotsOf(sp);
    var maxLv = fishLib.traitMaxLvOf(sp);
    var cy2 = r.y + r.h / 2;

    /* 右端消耗先量宽度，左边再按剩余空间截断 */
    var coinTxt = chk.cost.coin > 0 ? wallet.format(chk.cost.coin) : '免费';
    var rightTxt = coinTxt + ' · 鱼饵×' + chk.cost.bait;
    ctx.font = '700 10.5px ' + TT.font;
    var rightW = ctx.measureText(rightTxt).width;

    ctx.textAlign = 'left';
    ctx.font = '800 11.5px ' + TT.font;
    ctx.fillStyle = TT.text;
    var nameTxt = '预计 ' + sp.name;
    ctx.fillText(nameTxt, r.x + 12, cy2);
    var nameW = ctx.measureText(nameTxt).width;

    ctx.font = '600 10.5px ' + TT.font;
    ctx.fillStyle = TT.textSoft;
    var avail = Math.max(24, r.w - 24 - rightW - nameW - 16);
    var subFull = slots + ' 槽 · 上限 L' + maxLv;
    if (chk.twinChance > 0) subFull += ' · 双生 ' + Math.round(chk.twinChance * 100) + '%';
    var subShort = slots + ' 槽 · ≤L' + maxLv;
    var subTxt = ctx.measureText(subFull).width <= avail ? subFull
        : (ctx.measureText(subShort).width <= avail ? subShort : U.fitText(ctx, subFull, avail));
    ctx.fillText(subTxt, r.x + 12 + nameW + 8, cy2);

    ctx.textAlign = 'right';
    ctx.font = '700 10.5px ' + TT.font;
    ctx.fillStyle = chk.cost.coin > 0 ? TT.text : TT.textSoft;
    ctx.fillText(rightTxt, r.x + r.w - 12, cy2);
}

function drawGo(ctx, session, c, chk) {
    var r = L.breedGoRect();
    var on = chk.ok;

    Th.jelly(ctx, r.x, r.y, r.w, r.h, {
        top: on ? TT.greenTop : TT.greyTop,
        bottom: on ? TT.greenBottom : TT.greyBottom,
        deep: on ? TT.greenDeep : TT.greyDeep,
        r: 18, depth: on ? 4 : 2,
        ink: on ? TT.goldDeep : 'rgba(90,59,49,0.24)',
        lw: 2.2, gloss: on
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 14px ' + TT.font;
    ctx.fillStyle = on ? TT.textOnDark : 'rgba(120,100,88,0.4)';
    ctx.fillText(U.fitText(ctx, on ? '开始繁育' : (chk.text || '还不能繁育'), r.w - 24),
        r.x + r.w / 2, r.y + r.h / 2 + 0.5);
}

/* ---------------- 可繁殖的鱼：直接列出来 ---------------- */

function drawList(ctx, state, session, c) {
    var all = breed.candidatesOf(state);
    var cap = L.breedListCap();
    var eligible = 0;
    for (var e = 0; e < all.length; e++) if (all[e].eligible) eligible += 1;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 11px ' + TT.font;
    ctx.fillStyle = TT.textSoft;
    ctx.fillText('可繁殖的鱼 ' + eligible + ' 条', c.x + 14, c.y + L.BR_LIST_LABEL_Y);

    ctx.textAlign = 'right';
    ctx.font = '600 9.5px ' + TT.font;
    ctx.fillStyle = 'rgba(120,100,88,0.46)';
    var over = all.length > cap ? '还有 ' + (all.length - cap) + ' 条 · ' : '';
    ctx.fillText(over + '点鱼选母 / 公', c.x + c.w - 14, c.y + L.BR_LIST_LABEL_Y);

    if (!all.length) {
        var r0 = L.breedListCellRect(0);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '600 11px ' + TT.font;
        ctx.fillStyle = TT.textSoft;
        ctx.fillText('还没有成鱼 · 先把鱼养到成长 100%（仓库里的成鱼也可以）',
            c.x + c.w / 2, r0.y + 26);
        return;
    }

    var n = Math.min(cap, all.length);
    for (var k = 0; k < n; k++) {
        var it = all[k];
        var f = it.fish;
        var sp = fishLib.speciesById(f.speciesId);
        var r = L.breedListCellRect(k);
        var st = stateOfCandidate(f, it.fatigue, it.hungry);
        var isMom = f.id === session.breedMother;
        var isDad = f.id === session.breedFather;
        var picked = isMom || isDad;

        Th.card(ctx, r.x, r.y, r.w, r.h, {
            r: 12, depth: 2,
            ink: picked ? (isMom ? '#d2799f' : '#6b9ad0') : (st.ok ? TT.gold : 'rgba(90,59,49,0.22)'),
            lw: picked ? 2.2 : 1.5
        });

        ctx.save();
        if (!st.ok && !picked) ctx.globalAlpha = 0.55;
        art.drawThumb(ctx, sp.id, r.x + 2, r.y + 3, 40, 40, { t: state.t, phase: k * 1.3 });

        /* 名字 + 性别 */
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = '800 11.5px ' + TT.font;
        ctx.fillStyle = TT.text;
        ctx.fillText(U.fitText(ctx, sp.name, r.w - 52), r.x + 44, r.y + 14);

        ctx.font = '600 9px ' + TT.font;
        ctx.fillStyle = TT.textSoft;
        var meta = sexMark(f.sex) + ' · ' + sp.rarity + ' · Σ' + fishLib.traitSumOf(f);
        ctx.fillText(U.fitText(ctx, meta, r.w - 50), r.x + 44, r.y + 28);

        ctx.font = '700 9.5px ' + TT.font;
        ctx.fillStyle = st.color;
        ctx.fillText(U.fitText(ctx, st.text, r.w - 50), r.x + 44, r.y + 40);
        ctx.restore();

        /* 已选角标：母 / 公 */
        if (picked) {
            var bx = r.x + r.w - 12;
            var by = r.y + 12;
            ctx.beginPath();
            ctx.arc(bx, by, 9, 0, 6.2832);
            ctx.fillStyle = isMom ? '#d2799f' : '#6b9ad0';
            ctx.fill();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = '800 9px ' + TT.font;
            ctx.fillStyle = '#fff6ea';
            ctx.fillText(isMom ? '母' : '公', bx, by + 0.5);
        }
    }

    /* 列表行数少的时候，把卡片下半截的空位用来写规则，
     * 免得满屏留白；鱼多到塞满列表时不画，别挤掉鱼卡。 */
    var rowsUsed = Math.ceil(n / 2);
    var maxRows = L.breedListCap() / 2;
    if (rowsUsed <= maxRows - 2) {
        var last = L.breedListCellRect(n - 1);
        var bx0 = c.x + 12;
        var by0 = last.y + L.BR_CELL_H + 14;
        var bw = c.w - 24;
        var bh = c.y + c.h - 12 - by0;
        if (bh >= 76) {
            rr(ctx, bx0, by0, bw, bh, 14);
            ctx.fillStyle = 'rgba(90,59,49,0.055)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(90,59,49,0.14)';
            ctx.lineWidth = 1.2;
            ctx.stroke();

            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.font = '800 10.5px ' + TT.font;
            ctx.fillStyle = TT.goldDeep;
            ctx.fillText('繁育规则', bx0 + 14, by0 + 18);

            var rules = [
                '雌鱼定鱼种，雄鱼供词条；成鱼（成长 100）才可入选',
                '饥饿（饱食 ≤ ' + cfg.economy.production.starveBelow + '）或疲劳中的鱼不能繁育',
                '配一次：金币按雌鱼稀有度 · 鱼饵 ×' + cfg.breed.baitCost +
                    ' · 母鱼饱食 −' + cfg.breed.hungerCost,
                '鱼苗直接放进仓库「鱼」页，双生要鱼篓有 2 个空位'
            ];
            ctx.font = '600 10px ' + TT.font;
            ctx.fillStyle = TT.textSoft;
            for (var q = 0; q < rules.length; q++) {
                var ry = by0 + 38 + q * 16;
                if (ry > by0 + bh - 8) break;
                ctx.fillText(U.fitText(ctx, '· ' + rules[q], bw - 28), bx0 + 14, ry);
            }
        }
    }
}

/* ---------------- 入口 ---------------- */

function draw(ctx, state, session) {
    if (!session.breedOpen) return;

    var c = L.breedCardRect();
    drawMask(ctx);
    drawCard(ctx, c);
    drawHeader(ctx, c);

    drawParentSlot(ctx, state, session, 0, session.breedMother);
    drawParentSlot(ctx, state, session, 1, session.breedFather);

    var chk = breed.canBreed(state, session.breedMother, session.breedFather);
    drawPreview(ctx, state, session, c, chk);
    drawGo(ctx, session, c, chk);

    /* 规则提示 */
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 9.5px ' + TT.font;
    ctx.fillStyle = 'rgba(120,100,88,0.5)';
    ctx.fillText('配种直接产鱼苗进仓库 · 饥饿 / 疲劳的亲本不可繁育',
        c.x + c.w / 2, c.y + L.BR_HINT_Y);

    drawList(ctx, state, session, c);
}

module.exports = {
    draw: draw,
    clock: clock
};
