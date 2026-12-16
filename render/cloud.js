/* ============================================================
 * render/cloud.js · 云存档浮层
 *
 * 从系统弹层进来。只画界面，所有状态都读 core/cloudsave.status，
 * 不在渲染层记任何同步状态，免得两边对不上。
 * ============================================================ */

var C = require('./canvas.js');
var L = require('../ui/layout.js');
var Th = require('./theme.js');
var TT = Th.T;
var wallet = require('../core/wallet.js');
var cloud = require('../core/cloudsave.js');

var W = C.W;
var H = C.H;

function ago(ts) {
    if (!ts) return '';
    var d = Date.now() - ts;
    if (d < 0) d = 0;
    var m = Math.floor(d / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟前';
    var h = Math.floor(m / 60);
    if (h < 24) return h + ' 小时前';
    return Math.floor(h / 24) + ' 天前';
}

function line(ctx, x0, y0, x1, y1, color) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
}

function row(ctx, c, y, label, value, color) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '600 12px ' + TT.font;
    ctx.fillStyle = TT.textSoft;
    ctx.fillText(label, c.x + 24, y);

    ctx.textAlign = 'right';
    ctx.font = '800 12px ' + TT.font;
    ctx.fillStyle = color || TT.text;
    ctx.fillText(value, c.x + c.w - 24, y);
}

function btn(ctx, r, label, opt) {
    opt = opt || {};
    Th.button(ctx, r, label, '', {
        pal: opt.disabled ? 'grey' : (opt.primary ? 'yellow' : 'grey'),
        enabled: !opt.disabled, r: 18, depth: 4, size: opt.size || 14
    });
}

function draw(ctx, state, session) {
    if (!session.cloudOpen) return;

    var st = cloud.status;

    ctx.save();

    ctx.fillStyle = 'rgba(60,42,32,0.78)';
    ctx.fillRect(0, 0, W, H);

    var c = L.cloudCardRect();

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
    ctx.fillText('云存档', c.x + c.w / 2, c.y + 34);

    ctx.font = '600 11.5px ' + TT.font;
    ctx.fillStyle = TT.textSoft;
    ctx.fillText('登录后换设备也能接着玩', c.x + c.w / 2, c.y + 58);

    line(ctx, c.x + 24, c.y + 80, c.x + c.w - 24, c.y + 80, 'rgba(90,59,49,0.35)');

    /* 账号 */
    row(ctx, c, c.y + 104, '账号',
        st.user ? cloud.userLabel() : '未登录',
        st.user ? TT.goldDeep : 'rgba(120,100,88,0.8)');

    /* 本机 */
    var localAt = cloud.localSavedAt();
    var localFish = (state.fish || []).length;
    /* 刚开局还没到第一个自动存档点时 localAt 是 0，
     * 这时说「还没有本地存档」会吓人，直接报当前鱼数就好 */
    var localTxt = localAt
        ? ago(localAt) + ' · ' + localFish + ' 条鱼'
        : '刚开局 · ' + localFish + ' 条鱼';
    row(ctx, c, c.y + 132, '本机', localTxt);

    /* 云端 */
    var cloudTxt = '还没有云端存档';
    var cloudColor = 'rgba(120,100,88,0.8)';
    if (st.cloud && st.cloud.summary) {
        var sm = st.cloud.summary;
        cloudTxt = ago(st.cloud.savedAt) + ' · ' + sm.fish + ' 条鱼 · ' + wallet.format(sm.coins);
        cloudColor = TT.goldDeep;
    } else if (!st.user) {
        cloudTxt = '登录后启用';
    }
    row(ctx, c, c.y + 160, '云端', cloudTxt, cloudColor);

    /* 状态行：优先级 busy > error > pending > 提示 */
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 11px ' + TT.font;

    if (st.busy) {
        ctx.fillStyle = TT.textSoft;
        ctx.fillText(st.busy === 'login' ? '正在登录…' : (st.busy === 'pull' ? '正在读取云端…' : '正在上传…'),
            c.x + c.w / 2, c.y + 186);
    } else if (st.error) {
        ctx.fillStyle = TT.coral;
        ctx.fillText(st.error, c.x + c.w / 2, c.y + 186);
    } else if (st.pending) {
        ctx.fillStyle = TT.goldDeep;
        ctx.fillText('云端进度更新，可点下方载入', c.x + c.w / 2, c.y + 186);
    } else if (!cloud.available()) {
        ctx.fillStyle = 'rgba(120,100,88,0.8)';
        ctx.fillText('当前环境不支持云存档', c.x + c.w / 2, c.y + 186);
    } else if (!st.user) {
        /* 手机 / 手机微信里中继只给电脑端扫码页，别写「一键登录」误导玩家 */
        ctx.fillStyle = 'rgba(120,100,88,0.78)';
        ctx.fillText(cloud.canScanLogin() ? '电脑浏览器可微信扫码登录' : '本机进度照常保存 · 换设备需电脑扫码',
            c.x + c.w / 2, c.y + 186);
    } else {
        ctx.fillStyle = 'rgba(120,100,88,0.7)';
        ctx.fillText('已开启自动同步', c.x + c.w / 2, c.y + 186);
    }

    /* 按钮 */
    var busy = !!st.busy;
    var canScan = cloud.canScanLogin();
    var b0 = L.cloudBtnRect(0);
    var b1 = L.cloudBtnRect(1);
    var b2 = L.cloudBtnRect(2);

    if (!st.user) {
        if (canScan) {
            btn(ctx, b0, busy ? '登录中…' : '微信登录', { primary: true, disabled: busy });
        } else {
            /* 手机端不做登录跳转：点了只会被踢去扫不了的码页，回来还整页重载 */
            btn(ctx, b0, '请在电脑浏览器扫码登录', { disabled: true });
        }
        btn(ctx, b1, '登录后可载入云端', { disabled: true });
    } else if (st.pending) {
        /* 云端更新时把「载入」提为主操作，避免玩家顺手点了上传、
         * 用本机旧档把另一台设备的新进度盖掉 */
        btn(ctx, b0, '保留本机并覆盖云端', { disabled: busy });
        btn(ctx, b1, '载入云端存档（覆盖本机）', { primary: true, disabled: busy });
    } else {
        btn(ctx, b0, busy === 'push' ? '上传中…' : '立即上传本机存档', { primary: true, disabled: busy });
        btn(ctx, b1, '从云端刷新', { disabled: busy || !st.cloud });
    }

    btn(ctx, b2, '关闭');

    /* 说明 */
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 10.5px ' + TT.font;
    ctx.fillStyle = 'rgba(120,100,88,0.72)';
    var tip;
    if (st.pending) tip = '载入会用云端进度替换本机，操作不可撤销';
    else if (!st.user && !canScan) tip = '在电脑浏览器打开本页，微信扫码登录后即可同步';
    else tip = '存档只保存在你自己的账号下，别人看不到';
    ctx.fillText(tip, c.x + c.w / 2, b1.y + b1.h + 18);

    ctx.restore();
}

module.exports = {
    draw: draw
};
