/* ============================================================
 * render/code.js · 存档码浮层（1.2.2）
 *
 * 从系统弹层进来，盖在云存档浮层之上。只画界面：
 * 文本框里显示当前存档码（超出部分省略，完整内容靠「复制存档码」带走），
 * 状态行显示复制 / 导入结果，三个按钮：复制 / 粘贴导入 / 关闭。
 * ============================================================ */

var C = require('./canvas.js');
var L = require('../ui/layout.js');
var Th = require('./theme.js');
var TT = Th.T;
var savecode = require('../core/savecode.js');

var W = C.W;
var H = C.H;

function btn(ctx, r, label, opt) {
    opt = opt || {};
    Th.button(ctx, r, label, '', {
        pal: opt.pal || 'grey',
        r: 18, depth: 4, size: opt.size || 14
    });
}

/* 把长串按宽度折行，超出行数时末行以省略号收尾 */
function wrapCode(ctx, text, maxW, maxLines) {
    var lines = [];
    var cur = '';
    var i = 0;
    for (; i < text.length; i++) {
        var ch = text.charAt(i);
        if (cur && ctx.measureText(cur + ch).width > maxW) {
            lines.push(cur);
            cur = '';
            if (lines.length === maxLines) break;
        }
        cur += ch;
    }
    if (i >= text.length) {
        if (cur) lines.push(cur);
        return lines;
    }
    if (lines.length === maxLines) {
        var last = lines[maxLines - 1];
        while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
        lines[maxLines - 1] = last + '…';
        return lines;
    }
    if (cur) lines.push(cur);
    return lines;
}

function draw(ctx, state, session) {
    if (!session.codeOpen) return;

    ctx.save();

    ctx.fillStyle = 'rgba(60,42,32,0.78)';
    ctx.fillRect(0, 0, W, H);

    var c = L.codeCardRect();

    ctx.save();
    ctx.shadowColor = 'rgba(60,40,28,0.7)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    Th.jelly(ctx, c.x, c.y, c.w, c.h, {
        top: TT.cardTop, bottom: TT.cardBottom, deep: TT.cardDeep,
        r: 24, depth: 6, ink: TT.ink, lw: TT.lineLw, gloss: false
    });
    ctx.restore();

    /* 标题 */
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 19px ' + TT.font;
    ctx.fillStyle = TT.text;
    ctx.fillText('存档码', c.x + c.w / 2, c.y + 34);

    ctx.font = '600 11.5px ' + TT.font;
    ctx.fillStyle = TT.textSoft;
    ctx.fillText('换手机 / 换浏览器时迁移本地存档', c.x + c.w / 2, c.y + 58);

    /* 存档码文本框 */
    var box = L.codeBoxRect();
    var code = session.codeText || savecode.encode(state);

    Th.rr(ctx, box.x, box.y, box.w, box.h, 14);
    ctx.fillStyle = 'rgba(120,92,74,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,59,49,0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.save();
    Th.rr(ctx, box.x, box.y, box.w, box.h, 14);
    ctx.clip();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '600 9.5px ' + TT.font;
    ctx.fillStyle = 'rgba(90,59,49,0.78)';
    var lineH = 12;
    var maxLines = Math.max(1, Math.floor((box.h - 16) / lineH));
    var lines = wrapCode(ctx, code, box.w - 20, maxLines);
    for (var i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], box.x + 10, box.y + 9 + i * lineH);
    }
    ctx.restore();

    /* 状态行：复制 / 导入结果，或默认的字符数提示 */
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 11px ' + TT.font;
    if (session.codeMsg) {
        ctx.fillStyle = session.codeMsgOk === false ? TT.coral : TT.goldDeep;
        ctx.fillText(session.codeMsg, c.x + c.w / 2, c.y + 204);
    } else {
        ctx.fillStyle = 'rgba(120,100,88,0.78)';
        ctx.fillText('共 ' + code.length + ' 个字符 · 复制后去另一台设备导入', c.x + c.w / 2, c.y + 204);
    }

    /* 按钮：复制（主）/ 粘贴导入（次）/ 关闭 */
    var b0 = L.codeBtnRect(0);
    var b1 = L.codeBtnRect(1);
    var b2 = L.codeBtnRect(2);
    btn(ctx, b0, '复制存档码', { pal: 'yellow' });
    btn(ctx, b1, '粘贴存档码导入', { pal: 'green' });
    btn(ctx, b2, '关闭', { pal: 'grey' });

    /* 说明 */
    ctx.font = '600 10.5px ' + TT.font;
    ctx.fillStyle = 'rgba(120,100,88,0.72)';
    ctx.fillText('导入会用存档码进度替换本机，建议先复制当前存档码备份',
        c.x + c.w / 2, c.y + 348);

    ctx.restore();
}

module.exports = {
    draw: draw,
    wrapCode: wrapCode
};
