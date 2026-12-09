/* ============================================================
 * render/fish.js · 缸里游动的鱼
 *
 * 只负责「把一条鱼的数据翻译成绘制参数」，
 * 具体长什么样在 render/fishart.js（Q 版矢量，和商店卡片共用）。
 *
 * 去掉贴图后不再有 assets.atlas.ready 的分支，
 * 首次进游戏也不用等图集加载，启动更快、包体更小。
 * ============================================================ */

var fishLib = require('../core/fish.js');
var art = require('./fishart.js');
var U = require('../render/util.js');

/* 转身：vx 换向时不要瞬间镜像（像贴纸翻面），
 * 用一个 0.2 秒的横向挤压过渡，看着才像鱼掉了个头。
 * 带一点死区，否则原地悬停时 vx 在 0 附近抖会让鱼一直翻。 */
var TURN_SEC = 0.2;

function facingOf(f, t) {
    var want = f.vx > 10 ? 1 : (f.vx < -10 ? -1 : (f._face || 1));
    if (want !== f._face) {
        f._face = want;
        f._turnAt = t;
    }
    var k = f._turnAt == null ? 1 : (t - f._turnAt) / TURN_SEC;
    if (k < 0) k = 0;
    if (k > 1) k = 1;
    var e = k * k * (3 - 2 * k);           /* smoothstep */
    return f._face * (e * 2 - 1);          /* -1 → 0 → +1 */
}

function drawOne(ctx, f, t) {
    var L = fishLib.sizeOf(f);
    var speed = Math.sqrt(f.vx * f.vx + f.vy * f.vy);
    var ph = f.phase || 0;
    var flip = facingOf(f, t);
    var dir = flip >= 0 ? 1 : -1;

    /* 浮沉：鱼停在原地也要有一点上下漂，不然像贴纸钉在水里。
     * 只改绘制位置，不动 f.y，点击判定/喂食逻辑都不受影响。 */
    var bob = Math.sin(t * 1.55 + ph * 2.3) * Math.min(3.4, L * 0.05);

    ctx.save();
    ctx.translate(f.x, f.y + bob);
    art.draw(ctx, {
        speciesId: f.speciesId,
        L: L,
        t: t,
        phase: ph,
        dir: dir,
        flip: flip,
        tilt: U.clamp(f.vy / 130, -0.42, 0.42),
        /* 慢摇：绕着身体中心轻轻晃，和摆尾、呼吸三个频率错开 */
        roll: Math.sin(t * 0.86 + ph * 1.3) * 0.045,
        /* 游得越快摆尾越开，停住时轻轻晃 */
        wag: 0.45 + Math.min(speed / 140, 0.85),
        belly: f.belly || 0,
        growth: f.growth,
        hunger: f.hunger,
        /* 进化阶：金鲤鱼 → 金纹鲤 → 蛟 → 真龙，外形在 fishart 里按它加分 */
        evo: fishLib.evoOf(f),
        /* 词条等级够了才发光：现在每条鱼都有词条，
         * 还用「有词条就发光」等于全场都亮，等于没有提示。 */
        glow: fishLib.traitSumOf(f) >= 4
    });
    ctx.restore();
}

/* 小鱼画在前面，大鱼压后，形成层次 */
function drawAll(ctx, state) {
    /* 一次只渲染一个缸：其他缸的鱼仍在产出，但不在画面上 */
    var act = state.activeTank || 0;
    var list = [];
    for (var k = 0; k < state.fish.length; k++) {
        if ((state.fish[k].tank || 0) === act) list.push(state.fish[k]);
    }
    list.sort(function (a, b) {
        return fishLib.sizeOf(a) - fishLib.sizeOf(b);
    });
    for (var i = 0; i < list.length; i++) drawOne(ctx, list[i], state.t);
}

module.exports = {
    drawAll: drawAll,
    drawOne: drawOne,
    paletteOf: function (f) {
        return art.paletteOf(f.speciesId);
    },
    PALETTE: art.PALETTE
};
