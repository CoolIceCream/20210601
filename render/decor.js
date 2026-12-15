/* ============================================================
 * render/decor.js · 场景装饰（纯视觉，不参与玩法）
 *
 * 水草、碎石、悬浮微粒、珊瑚。这些都是「看起来怎样」的东西，
 * 全部放在渲染层，逻辑层完全不感知。
 *
 * 珊瑚（0.22.1）：原来是几根细彩色线条，和贴图鱼/糖果 UI 完全
 * 不在一个画风里。现在改成 4 种卡通贴图摆件（椒粉鹿角 / 蜜橘脑 /
 * 葡萄紫管 / 薄荷海葵），这里只负责生成位置、造型编号、翻转与
 * 摇摆相位；具体画法在 scene.js。
 * ============================================================ */

var U = require('./util.js');

/* 珊瑚造型数：必须和 art-assets 的 coral_* 张数一致 */
var CORAL_KINDS = 4;

function makeCoral(x, kind) {
    var n = 4 + Math.floor(Math.random() * 2);
    var br = [];
    for (var i = 0; i < n; i++) {
        var a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.52;
        br.push({ a: a, len: U.rand(0.46, 0.72), w: U.rand(0.10, 0.15) });
    }
    return {
        x: x,
        kind: kind || 0,
        s: U.rand(0.82, 1.14),
        flip: Math.random() > 0.5,
        ph: U.rand(0, 6.28),
        spd: U.rand(0.75, 1.05),
        br: br
    };
}

function build(W, H, ground, corals, top) {
    var d = { plants: [], pebbles: [], motes: [], corals: [] };
    /* 宽鱼缸（W = 世界的 3 屏宽）里装饰总数按宽度放大，每屏密度不变 */
    var k = Math.max(1, W / 390);

    var n = Math.round(W / 38) + 10;
    for (var i = 0; i < n; i++) {
        var front = Math.random() > 0.42;
        d.plants.push({
            x: (i + U.rand(0.1, 0.9)) * (W / n),
            /* Q 版水草要粗一点、胖一点，细长条在明亮背景上会显得脏 */
            h: front ? U.rand(90, 190) : U.rand(60, 135),
            w: front ? U.rand(12, 22) : U.rand(7, 12),
            sway: U.rand(0, 6.28),
            spd: U.rand(0.5, 1.05),
            layer: front ? 1 : 0,
            hue: U.rand(150, 180) + (front ? 0 : 10)
        });
    }

    var nPeb = Math.round(18 * k);
    for (var p = 0; p < nPeb; p++) {
        d.pebbles.push({ x: U.rand(0, W), r: U.rand(9, 26), dy: U.rand(-2, 12) });
    }

    /* 微粒只在玻璃里面飘：缸盖和底座上面不该有小白点 */
    var mTop = top || 0;
    var nMote = Math.round(34 * k);
    for (var m = 0; m < nMote; m++) {
        d.motes.push({
            x: U.rand(0, W),
            y: U.rand(mTop, H),
            r: U.rand(0.6, 2.1),
            vy: U.rand(-6, -1.5),
            vx: U.rand(-4, 4),
            a: U.rand(0.05, 0.22)
        });
    }

    d.corals = buildCorals(W, corals);
    return d;
}

/* 摆件沿缸底均匀排开，左右各留出半个身位，不贴边也不会叠在一起。
 * 5 株以内排成一排；再多就分前后两排（后排小一点、位置高一点），
 * 既看得清每一株，也不会挤成一坨看不出谁是谁。
 * fit 是「这一排的槽位宽度」给的缩放上限，株数越多单株越小。 */
function buildCorals(W, corals) {
    var list = [];
    if (corals <= 0) return list;

    var rows = corals <= 5 ? 1 : 2;
    var pad = 44;
    var seq = 0;
    for (var r = 0; r < rows; r++) {
        var n = rows === 1 ? corals : (r === 0 ? Math.ceil(corals / 2) : Math.floor(corals / 2));
        if (n <= 0) continue;
        var span = Math.max(1, (W - pad * 2) / n);
        var fit = Math.max(0.68, Math.min(1, span / 96));
        for (var i = 0; i < n; i++) {
            var x = pad + span * (i + 0.5) + U.rand(-span * 0.16, span * 0.16);
            /* 造型错开取，相邻两个不会撞款 */
            var c = makeCoral(x, (seq * 3 + 1) % CORAL_KINDS);
            c.fit = fit;
            if (rows === 2) {
                if (r === 0) {
                    /* 后排：半藏在水草里，稍微抬高一点做纵深 */
                    c.dy = -16;
                    c.s *= 0.78;
                    c.back = true;
                } else {
                    c.dy = 4;
                    c.s *= 0.94;
                }
            }
            list.push(c);
            seq += 1;
        }
    }
    return list;
}

/* 微粒缓慢上浮，纯视觉效果 */
function updateMotes(d, dt, W, H, top) {
    var mTop = top || 0;
    for (var i = 0; i < d.motes.length; i++) {
        var m = d.motes[i];
        m.y += m.vy * dt;
        m.x += m.vx * dt + Math.sin(m.r * 9 + m.y * 0.01) * 2.6 * dt;
        if (m.y < mTop - 12) {
            m.y = H + 12;
            m.x = U.rand(0, W);
        }
        if (m.x < -12) m.x = W + 12;
        if (m.x > W + 12) m.x = -12;
    }
}

module.exports = {
    CORAL_KINDS: CORAL_KINDS,
    build: build,
    buildCorals: buildCorals,
    updateMotes: updateMotes
};
