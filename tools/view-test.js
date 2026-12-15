/* ============================================================
 * tools/view-test.js · 鱼缸缩放 / 平移测试
 *
 * 覆盖两件容易出错的事：
 *   1. view 的坐标变换和屏幕 ↔ 缸内互逆，放大后点鱼仍点得中
 *   2. attach 的手势分发：点按钮、拖动、双击还原、双指捏合
 *
 * 运行：node tools/view-test.js
 * ============================================================ */

var store = {};
var noop = function () {};
var handlers = { start: null, move: null, end: null };

function makeCtx() {
    return new Proxy({}, {
        get: function (t, k) {
            if (k === 'measureText') return function (s) { return { width: String(s).length * 7 }; };
            if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') {
                return function () { return { addColorStop: noop }; };
            }
            if (k === 'canvas') return { width: 390, height: 844 };
            if (k in t) return t[k];
            return noop;
        },
        set: function (t, k, v) { t[k] = v; return true; }
    });
}

global.wx = {
    getWindowInfo: function () {
        return {
            windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 20,
            safeArea: { top: 20, bottom: 810, left: 0, right: 390 }
        };
    },
    createCanvas: function () { return { getContext: function () { return makeCtx(); } }; },
    getStorageSync: function (k) { return store[k] === undefined ? '' : JSON.parse(JSON.stringify(store[k])); },
    setStorageSync: function (k, v) { store[k] = JSON.parse(JSON.stringify(v)); },
    removeStorageSync: function (k) { delete store[k]; },
    onShow: noop,
    onHide: noop,
    onTouchStart: function (cb) { handlers.start = cb; },
    onTouchMove: function (cb) { handlers.move = cb; },
    onTouchEnd: function (cb) { handlers.end = cb; }
};

var C = require('../render/canvas.js');
var L = require('../ui/layout.js');
var view = require('../ui/view.js');
var touch = require('../ui/touch.js');
var session = require('../ui/session.js');
var stateModule = require('../core/state.js');
var sim = require('../core/sim.js');

/* ---------------- 断言 ---------------- */

var results = [];

function assert(cond, msg) {
    if (!cond) throw new Error(msg);
}

function near(a, b, tol, msg) {
    if (Math.abs(a - b) > tol) throw new Error(msg + '（' + a + ' vs ' + b + '）');
}

function test(name, fn) {
    try {
        var note = fn();
        results.push({ ok: true, name: name, note: note || '' });
    } catch (e) {
        results.push({ ok: false, name: name, note: e.message });
    }
}

function setup() {
    view.reset();
    session.sheetOpen = false;
    session.sheetEase = 0;
    session.sheetTab = 0;
    session.modal = null;
    session.toast = null;
    session.debug.open = false;
    session.debug.tapTimes.length = 0;

    var state = stateModule.bootstrapFresh();
    state.view.vp = C.viewport;
    state.coins.fish = 600;
    sim.ensurePlacement(state, C.viewport);

    var env = {
        state: state, session: session, viewport: C.viewport,
        sim: sim, saveNow: function () {}
    };
    touch.attach(env);
    return env;
}

function pts(list) {
    return { touches: list.map(function (p) { return { clientX: p[0], clientY: p[1] }; }) };
}

function one(p) {
    return { touches: [{ clientX: p[0], clientY: p[1] }] };
}

/* 单指手势：start / move / end 都传 [x, y] */
function gesture(pStart, pMove, pEnd) {
    handlers.start(one(pStart));
    if (pMove) handlers.move(one(pMove));
    handlers.end(one(pEnd || pMove || pStart));
}

function zoomCenter(r) {
    return [r.x + r.w / 2, r.y + r.h / 2];
}

/* ---------------- 用例 ---------------- */

test('捏合缩放：1× 下限、2× 上限', function () {
    setup();
    assert(view.state.zoom === 1, '初始应为 1×');
    assert(view.pinch(1.5) === 1.5, '×1.5 应到 1.5×');
    assert(view.pinch(2) === 2, '再放大应封顶 2×');
    assert(view.pinch(5) === 2, '超过 2× 仍应停在 2×');
    assert(view.pinch(0.1) === 1, '缩小应停在下限 1×');
    return '1× ⇄ 2× 夹紧';
});

test('缩放按钮已移除，布局里不再留命中区', function () {
    setup();
    assert(L.ZOOM_IN === undefined && L.ZOOM_OUT === undefined, '不应再导出缩放按钮矩形');
    assert(typeof L.ZOOM_BADGE === 'object', '只保留只读倍率角标');
    return '仅双指缩放 / 单指滑动';
});

test('平移被限制在鱼缸边界内（1× 即可横滑整条宽鱼缸）', function () {
    setup();
    view.setZoom(2);
    view.pan(100000, -100000);
    var g = view.glass;
    /* 放大后纵向可移范围 = (z-1) × 玻璃高 / 2（世界以缸心为缩放中心） */
    var my = (g.y1 - g.y0) * (view.state.zoom - 1) / 2;
    near(view.state.x, view.bounds().xMax, 0.001, '2× x 应被夹到右边界');
    near(view.state.y, -my, 0.001, '2× y 应被夹到下限');
    view.pan(-1e6, 1e6);
    near(view.state.x, view.bounds().xMin, 0.001, '2× x 应被夹到左边界');
    near(view.state.y, my, 0.001, '2× y 应被夹到上限');
    view.reset();
    view.pan(50, 50);
    near(view.state.x, 0, 0.001, '1× 在最左端再往右拖应停在边界');
    near(view.state.y, 0, 0.001, '1× 纵向不可移');
    view.pan(-1e6, -1e6);
    near(view.state.x, view.world.screenW - view.world.w, 0.001, '1× 应能一路滑到最右端');
    near(view.state.y, 0, 0.001, '1× 纵向仍不动');
    return '1× x∈[' + (view.world.screenW - view.world.w) + ',0] · |y| ' + my.toFixed(1);
});

test('屏幕 ↔ 缸内坐标互逆（含放大和平移）', function () {
    setup();
    view.setZoom(2);
    view.pan(40, -25);
    var g = view.glass;
    var world = { x: 180, y: 320 };
    var sx = g.cx + (world.x - g.cx) * view.state.zoom + view.state.x;
    var sy = g.cy + (world.y - g.cy) * view.state.zoom + view.state.y;
    var back = view.toWorld(sx, sy);
    near(back.x, world.x, 1e-6, 'x 逆变换');
    near(back.y, world.y, 1e-6, 'y 逆变换');
    return '(' + sx + ',' + sy + ') → (' + back.x + ',' + back.y + ')';
});

test('apply() 只做 translate / scale / translate，不改其它状态', function () {
    setup();
    view.setZoom(1.5);
    view.pan(10, -10);
    var ops = [];
    var ctx = new Proxy({}, {
        get: function (t, k) {
            if (k === 'translate' || k === 'scale') {
                return function () {
                    var args = Array.prototype.slice.call(arguments);
                    ops.push([k].concat(args));
                };
            }
            if (k in t) return t[k];
            return noop;
        },
        set: function (t, k, v) { t[k] = v; return true; }
    });
    view.apply(ctx);
    assert(ops.length === 3, '应有三次变换调用，实际 ' + ops.length);
    assert(ops[0][0] === 'translate' && ops[1][0] === 'scale' && ops[2][0] === 'translate', '顺序不对');
    near(ops[1][1], 1.5, 1e-9, '缩放值');
    return ops.map(function (o) { return o.join(','); }).join(' | ');
});

test('单指滑动平移并带惯性，抬手不算点击', function () {
    var env = setup();
    view.setZoom(2);
    var foodsBefore = env.state.foods.length;
    var x0 = view.state.x;

    gesture([200, 300], [280, 340], [280, 340]);

    assert(view.state.x !== x0, '滑动应产生平移，实际 ' + view.state.x);
    assert(env.state.foods.length === foodsBefore, '滑动不该掉饲料');
    assert(!env.state.view.selFish, '滑动不该选中鱼');
    return 'offset=' + view.state.x.toFixed(0) + ',' + view.state.y.toFixed(0);
});

test('惯性：抬手后继续滑一段并逐渐衰减', function () {
    setup();
    view.setZoom(2);
    view.pan(10, 0);
    var x0 = view.state.x;
    view.fling(400, 0);
    view.update(0.05);
    assert(view.state.x > x0, '惯性应继续向前，实际 ' + view.state.x + ' vs ' + x0);
    assert(view.vel.x < 400 && view.vel.x > 0, '速度应衰减但不归零，实际 ' + view.vel.x);
    for (var i = 0; i < 60; i++) view.update(0.016);
    assert(view.vel.x === 0, '一秒后惯性应停下');
    var xEnd = view.state.x;
    view.reset();
    return 'x ' + x0.toFixed(1) + ' → ' + xEnd.toFixed(1);
});

test('1× 时向左滑动沿宽鱼缸移动、纵向不动，抬手带惯性', function () {
    var env = setup();
    var foodsBefore = env.state.foods.length;
    near(view.state.x, 0, 1e-6, '初始应停在最左端');
    gesture([280, 340], [200, 300], [200, 300]);
    assert(view.state.x < -40, '1× 向左拖应把视角往右带，实际 ' + view.state.x);
    near(view.state.y, 0, 1e-6, '1× 拖动不该产生纵向偏移');
    assert(view.vel.y === 0, '1× 不该保留纵向惯性');
    assert(env.state.foods.length === foodsBefore, '滑动不该掉饲料');
    assert(!env.state.view.selFish, '滑动不该选中鱼');
    assert(view.progress() > 0, '进度应离开最左端');
    var x1 = view.state.x;
    view.update(0.02);
    assert(view.state.x < x1, '惯性应继续向右滑');
    return 'x=' + x1.toFixed(0) + ' → ' + view.state.x.toFixed(0) + ' · progress=' + view.progress().toFixed(2);
});

test('放大后拖动只平移，不撒食也不选中', function () {
    var env = setup();
    view.setZoom(2);
    var foodsBefore = env.state.foods.length;
    gesture([200, 300], [260, 330], [260, 330]);
    assert(view.state.x !== 0 || view.state.y !== 0, '拖动应产生平移');
    assert(env.state.foods.length === foodsBefore, '拖动不该掉饲料');
    assert(!env.state.view.selFish, '拖动不该选中鱼');
    return 'offset=' + view.state.x.toFixed(0) + ',' + view.state.y.toFixed(0);
});

test('放大后双击还原 1×，且偏移清零', function () {
    setup();
    view.setZoom(2);
    view.pan(60, 40);
    gesture([200, 320]);
    gesture([200, 320]);
    assert(view.state.zoom === 1, '双击应还原，实际 ' + view.state.zoom);
    assert(view.state.x === 0 && view.state.y === 0, '偏移应清零');
    return 'zoom=' + view.state.zoom;
});

test('双指捏合能连续放大，抬手后不再触发点击', function () {
    var env = setup();
    var foodsBefore = env.state.foods.length;
    handlers.start(pts([[170, 350], [270, 350]]));
    handlers.move(pts([[120, 350], [320, 350]]));
    handlers.end(pts([[320, 350]]));
    assert(view.state.zoom === 2, '距离翻倍应到 2×，实际 ' + view.state.zoom);
    assert(env.state.foods.length === foodsBefore, '捏合不该撒食');
    return 'zoom=' + view.state.zoom;
});

test('放大平移后点鱼仍能选中（命中走逆变换）', function () {
    var env = setup();
    view.setZoom(2);
    view.pan(40, -20);
    var f = env.state.fish[0];
    f.x = 160;
    f.y = 330;
    var g = view.glass;
    var sx = g.cx + (f.x - g.cx) * view.state.zoom + view.state.x;
    var sy = g.cy + (f.y - g.cy) * view.state.zoom + view.state.y;
    gesture([sx, sy]);
    assert(env.state.view.selFish === f.id,
        '放大后点鱼应选中，实际 ' + env.state.view.selFish);
    return '屏幕 (' + sx + ',' + sy + ') → 鱼 ' + f.id;
});

/* ---------------- 宽鱼缸（0.24.0：3 屏世界 + 相机） ---------------- */

test('世界宽 = 3 屏，bounds 对称，progress 0→0.5→1', function () {
    setup();
    assert(view.world.screens === 3 && view.world.w === view.world.screenW * 3, '世界应宽 3 屏');
    assert(view.pannable(), '1× 即可横向滑动');
    var b = view.bounds();
    near(b.xMin, view.world.screenW - view.world.w, 1e-6, '1× 左边界应为 -(世界宽-屏宽)');
    near(b.xMax, 0, 1e-6, '1× 默认停在最左端');
    near(b.yMin, 0, 1e-6, '1× 纵向不可移');
    near(b.yMax, 0, 1e-6, '1× 纵向不可移');
    near(view.progress(), 0, 1e-6, '默认 progress=0');
    view.pan(-(view.world.w - view.world.screenW) / 2, 0);
    near(view.progress(), 0.5, 1e-6, '滑到中点 progress=0.5');
    view.pan(-1e6, 0);
    near(view.progress(), 1, 1e-6, '滑到最右端 progress=1');
    view.setZoom(2);
    var b2 = view.bounds();
    near(b2.xMax, view.glass.cx, 1e-6, '2× xMax = CX');
    near(b2.xMin, view.glass.cx + view.world.screenW - 2 * view.world.w, 1e-6, '2× xMin 公式');
    near(b2.xMax - b2.xMin, 2 * view.world.w - view.world.screenW, 1e-6, '2× 可滑距离 = 2W - 屏宽');
    return 'W=' + view.world.w + ' · 屏宽=' + view.world.screenW + ' · 2× 可滑 ' + (b2.xMax - b2.xMin).toFixed(0) + 'px';
});

test('focusOn 把新鱼带到屏幕中间，越界时夹到边界', function () {
    setup();
    view.focusOn(585);
    near(view.state.x, -(585 - view.glass.cx), 1e-6, '世界中心的鱼应落在屏幕中心');
    near(view.progress(), 0.5, 1e-6, 'focusOn(585) → progress 0.5');
    view.focusOn(10);
    near(view.state.x, 0, 1e-6, '左端鱼 → 停在最左端');
    view.focusOn(view.world.w - 10);
    near(view.state.x, view.world.screenW - view.world.w, 1e-6, '右端鱼 → 停在最右端');
    view.focusOn(975);
    near(view.progress(), 1, 1e-6, '975 已到最右端视角');
    view.setZoom(2);
    view.focusOn(585);
    near(view.state.x, -(585 - view.glass.cx) * 2, 1e-6, '2× 下依然居中');
    view.fling(300, 300);
    view.focusOn(300);
    assert(view.vel.x === 0 && view.vel.y === 0, '定位后不应残留惯性');
    return 'focusOn(585) → x=' + (-(585 - view.glass.cx)) + ' · progress 0→0.5→1';
});

test('1× 横滑惯性衰减后会停在鱼缸边界内', function () {
    setup();
    view.pan(-300, 0);
    view.fling(-400, 120);
    near(view.vel.y, 0, 1e-9, '1× 不保留纵向惯性');
    assert(view.vel.x < 0, '横向余速应保留');
    var x0 = view.state.x;
    view.update(0.05);
    assert(view.state.x < x0, '横向惯性应继续');
    for (var i = 0; i < 120; i++) view.update(0.016);
    assert(view.vel.x === 0, '惯性应停下');
    var b = view.bounds();
    assert(view.state.x >= b.xMin - 1e-6 && view.state.x <= b.xMax + 1e-6, '不能滑出鱼缸');
    // 已经贴边时再给反向惯性，不应被夹出洞
    view.pan(-1e6, 0);
    view.fling(-900, 0);
    view.update(0.05);
    near(view.state.x, b.xMin, 1e-6, '贴左边界后不应继续偏移');
    return 'x ' + x0.toFixed(1) + ' → ' + view.state.x.toFixed(1);
});

test('滑到第二段鱼缸后点屏上的鱼仍能选中', function () {
    var env = setup();
    view.pan(-600, 0);
    var f = env.state.fish[0];
    f.x = 900;
    f.y = 400;
    var g = view.glass;
    var sx = g.cx + (f.x - g.cx) * view.state.zoom + view.state.x;
    var sy = g.cy + (f.y - g.cy) * view.state.zoom + view.state.y;
    assert(sx > 0 && sx < 390, '鱼应落在当前屏幕内，实际 ' + sx);
    gesture([sx, sy]);
    assert(env.state.view.selFish === f.id, '应选中滑过来的那条鱼，实际 ' + env.state.view.selFish);
    return '世界 (' + f.x + ',' + f.y + ') → 屏幕 (' + sx.toFixed(0) + ',' + sy.toFixed(0) + ')';
});

test('物种动作风格表：14 种齐全，体型/摆尾/波长各不相同', function () {
    var art = require('../render/fishart.js');
    var species = require('../config/species.js');
    assert(species.length === 14, '应有 14 个物种，实际 ' + species.length);
    var shapes = {}, wags = {}, waves = {};
    for (var i = 0; i < species.length; i++) {
        var id = species[i].id;
        var st = art.STYLE[id];
        assert(st, '缺少样式：' + id);
        var keys = ['scale', 'sx', 'sy', 'wag', 'freq', 'wave', 'bob', 'roll'];
        for (var k = 0; k < keys.length; k++) {
            var v = st[keys[k]];
            assert(typeof v === 'number' && isFinite(v) && v > 0, id + '.' + keys[k] + ' 应为正数');
        }
        shapes[st.sx + '/' + st.sy] = 1;
        wags[st.wag] = 1;
        waves[st.wave] = 1;
    }
    assert(art.styleOf('gold_fish') === art.STYLE.gold_fish, 'styleOf 应返回对应样式');
    assert(art.styleOf('no_such_species') === art.STYLE.gold_fish, '未知物种应回落到小金鱼');
    assert(art.styleOf(undefined) === art.STYLE.gold_fish, '空值应回落到小金鱼');
    assert(Object.keys(shapes).length >= 8, '至少 8 种不同体型比例，实际 ' + Object.keys(shapes).length);
    assert(Object.keys(wags).length >= 8, '至少 8 种不同摆尾幅度，实际 ' + Object.keys(wags).length);
    assert(Object.keys(waves).length >= 7, '至少 7 种不同身体波长，实际 ' + Object.keys(waves).length);
    assert(art.STYLE.reef_shark.wag < art.STYLE.gold_fish.wag, '鲨鱼摆尾应比小金鱼沉稳');
    assert(art.STYLE.dusk_betta.wag > art.STYLE.gold_fish.wag, '斗鱼摆尾应比小金鱼活跃');
    assert(art.STYLE.gold_dragon.wave > art.STYLE.gold_fish.wave, '金龙游动波长应更长');
    assert(art.STYLE.reef_shark.bob < art.STYLE.blue_zebra.bob, '鲨鱼浮沉应比蓝泡泡小');
    assert(art.STYLE.crimson_lion.freq < art.STYLE.gold_fish.freq, '狮子鱼游得比小金鱼慢');
    assert(art.STYLE.honey_puffer.bob > art.STYLE.gold_fish.bob, '河豚浮沉应比小金鱼弹');
    assert(art.STYLE.moon_butterfly.roll > art.STYLE.gold_fish.roll, '蝶鱼侧摇应比小金鱼大');
    return species.length + ' 种 · 体型 ' + Object.keys(shapes).length + ' 组 · 摆尾 ' + Object.keys(wags).length + ' 档 · 波长 ' + Object.keys(waves).length + ' 档';
});

test('物种拖尾：14 种全覆盖且互不相同', function () {
    var fishRender = require('../render/fish.js');
    var species = require('../config/species.js');
    var kinds = {};
    for (var i = 0; i < species.length; i++) {
        var k = fishRender.TRAIL[species[i].id];
        assert(typeof k === 'string' && k.length > 0, '缺少拖尾：' + species[i].id);
        kinds[k] = (kinds[k] || 0) + 1;
    }
    var uniq = Object.keys(kinds).length;
    assert(uniq === species.length, '每种鱼都应有专属拖尾，实际 ' + uniq + '/' + species.length);
    return species.length + ' 种鱼 → ' + uniq + ' 种拖尾样式';
});

test('矢量鱼部件（0.28.0）：14 种外形与配色齐全，5 种体型 + 9 种尾型', function () {
    var art = require('../render/fishart.js');
    var species = require('../config/species.js');
    var kinds = {}, bodies = {};
    for (var i = 0; i < species.length; i++) {
        var id = species[i].id;
        assert(art.LOOK[id], '缺少外形：' + id);
        assert(art.SKIN[id], '缺少配色：' + id);
        var sk = art.SKIN[id];
        var keys = ['top', 'main', 'deep', 'belly', 'fin', 'finDeep', 'finTip', 'accent'];
        for (var k = 0; k < keys.length; k++) {
            assert(/^#[0-9a-f]{6}$/i.test(sk[keys[k]]), id + ' 配色 ' + keys[k] + ' 非法：' + sk[keys[k]]);
        }
        var bd = art.LOOK[id].body;
        assert(art.BODIES.indexOf(bd) >= 0, id + ' 体型非法：' + bd);
        bodies[bd] = 1;
        kinds[art.LOOK[id].tail] = 1;
    }
    assert(Object.keys(bodies).length >= 5, '体型至少 5 种，实际 ' + Object.keys(bodies).length);
    assert(Object.keys(kinds).length >= 8, '尾型至少 8 种，实际 ' + Object.keys(kinds).length);
    assert(art.LOOK.reef_shark.tail === 'crescent', '鲨鱼应为新月尾');
    assert(art.LOOK.violet.tail === 'curl', '紫罗兰应为卷尾');
    assert(art.LOOK.dusk_betta.tail === 'veil', '斗鱼应为纱尾');
    assert(art.LOOK.honey_puffer.special === 'puff' && art.LOOK.honey_puffer.spines >= 8, '河豚应带鼓球与短刺');
    assert(art.LOOK.moon_butterfly.body === 'disc' && art.LOOK.moon_butterfly.tail === 'moon', '月光蝶鱼应为圆盘身+尾丝');
    assert(art.LOOK.crimson_lion.dorsal === 'crown' && art.LOOK.crimson_lion.pectoralType === 'plume', '赤焰狮子鱼应为毒棘冠+羽扇胸鳍');
    return species.length + ' 种 · 体型 ' + Object.keys(bodies).length + ' 种 · 尾型 ' + Object.keys(kinds).length + ' 种';
});

test('矢量鱼绘制（0.28.0）：描边/填色齐全，巡游/冲刺/进食/撒欢/饥饿/进化阶都不报错', function () {
    var art = require('../render/fishart.js');
    var species = require('../config/species.js');
    function rec() {
        var c = { log: {}, ink: 0 };
        var names = ['beginPath', 'closePath', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo',
            'arc', 'ellipse', 'fill', 'clip', 'save', 'restore', 'translate', 'rotate', 'scale', 'fillRect'];
        for (var i = 0; i < names.length; i++) {
            (function (n) {
                c[n] = function () { c.log[n] = (c.log[n] || 0) + 1; };
            })(names[i]);
        }
        c.stroke = function () {
            c.log.stroke = (c.log.stroke || 0) + 1;
            if (c.strokeStyle === '#5a3b31') c.ink++;
        };
        c.createLinearGradient = c.createRadialGradient = function () {
            return { addColorStop: function () {} };
        };
        return c;
    }
    for (var i = 0; i < species.length; i++) {
        var id = species[i].id;
        var ctx = rec();
        art.draw(ctx, { speciesId: id, L: 60, t: 1.3, phase: 0.4, dir: 1, wag: 1.0, detail: true });
        assert((ctx.log.stroke || 0) >= 4, id + ' 至少应有身体/尾鳍/眼/嘴等描边，实际 ' + (ctx.log.stroke || 0));
        assert(ctx.ink >= 4, id + ' 应使用主题同族的可可棕描边，实际 ' + ctx.ink);
        assert((ctx.log.fill || 0) >= 8, id + ' 应画出多层填色部件，实际 ' + (ctx.log.fill || 0));
        /* 饥饿半睁眼 + 吃食张嘴 + 冲刺拉伸 + 撒欢转圈 + 真龙角 + 不眨眼缩略图 */
        art.draw(ctx, { speciesId: id, L: 60, t: 1.3, hunger: 10, chew: 0.8, evo: 3, dir: -1 });
        art.draw(ctx, { speciesId: id, L: 60, t: 2.1, dash: 1, dance: 1, chew: 0.9, dir: 1, turn: 1 });
        art.draw(ctx, { speciesId: id, L: 60, t: 3.4, dash: 0, dance: 0, chew: 0.9, dir: 1 });
        art.drawThumb(ctx, id, 0, 0, 58, 58, { t: 2 });
    }
    return species.length + ' 种 × 动作状态全部通过';
});

/* ---------------- 珊瑚摆件（0.22.1 卡通贴图） ---------------- */

test('珊瑚摆件：数量正确，多株自动分前后两排且不越界', function () {
    var decorLib = require('../render/decor.js');
    assert(decorLib.buildCorals(390, 0).length === 0, '0 株应返回空列表');

    var one = decorLib.buildCorals(390, 1);
    assert(one.length === 1 && one[0].kind >= 0 && one[0].kind < 4, '单株应有合法造型编号');
    assert(one[0].br && one[0].br.length >= 4, '应有降级矢量分叉数据');

    var three = decorLib.buildCorals(390, 3);
    assert(three.length === 3, '3 株应返回 3 个');
    for (var i = 0; i < three.length; i++) {
        assert(!three[i].back, '5 株以内不该分后排');
        assert(three[i].x > 20 && three[i].x < 370, 'x 越界：' + three[i].x);
        assert(three[i].fit > 0.68 && three[i].fit <= 1, 'fit 应在 0.68–1，实际 ' + three[i].fit);
    }

    var six = decorLib.buildCorals(390, 6);
    var back = 0, front = 0;
    for (var j = 0; j < six.length; j++) {
        if (six[j].back) {
            back += 1;
            assert(six[j].dy < 0, '后排应抬高（dy<0）');
        } else front += 1;
    }
    assert(back === 3 && front === 3, '6 株应分成 3 后排 + 3 前排，实际 ' + back + '/' + front);

    var many = decorLib.buildCorals(390, 12);
    assert(many.length === 12, '12 株应全部保留');
    assert(many[0].fit < three[0].fit, '株数越多单株应越小');
    return '1/3/6/12 株 · 6 株分 3+3 两排 · fit ' + many[0].fit.toFixed(2);
});

test('带珊瑚的鱼缸整帧渲染无异常（矢量降级 + 气泡）', function () {
    var env = setup();
    var renderer = require('../render/index.js');
    var diag = require('../ui/diag.js');
    env.state.corals = 6;
    env.state.fish.push(require('../core/fish.js').create('peach_koi', { growth: 30 }));
    renderer.init(env.state);
    diag.reset();
    for (var i = 0; i < 3; i++) {
        env.state.t = 0.8 + i * 0.7;
        renderer.draw(env.state, session, 0.016);
    }
    assert(diag.state.count === 0, '渲染异常：' + JSON.stringify(diag.state.kinds));
    assert(env.state.fish.length === 2, '前置条件：缸里有两条鱼');
    return '6 株珊瑚 · 3 帧 · 0 异常';
});

test('宽鱼缸：滑到中/右段渲染整帧无异常（剪裁覆盖整个世界）', function () {
    var env = setup();
    var renderer = require('../render/index.js');
    var diag = require('../ui/diag.js');
    var fishLib = require('../core/fish.js');
    env.state.corals = 6;
    var spots = [120, 585, 1050];
    for (var i = 0; i < spots.length; i++) {
        var f = fishLib.create(['gold_fish', 'dusk_betta', 'gold_dragon'][i], { growth: 60 });
        f.x = spots[i];
        env.state.fish.push(f);
    }
    renderer.init(env.state);
    diag.reset();
    var frames = 0;
    var pans = [0, -390, -780];
    for (var p = 0; p < pans.length; p++) {
        view.reset();
        view.pan(pans[p], 0);
        for (var k = 0; k < 2; k++) {
            env.state.t = 1.2 + frames * 0.37;
            renderer.draw(env.state, session, 0.016);
            frames += 1;
        }
    }
    assert(diag.state.count === 0, '渲染异常：' + JSON.stringify(diag.state.kinds));
    view.reset();
    return '3 段视角 · ' + frames + ' 帧 · 0 异常';
});

/* ---------------- 汇总 ---------------- */

console.log('');
console.log('鱼缸缩放专项测试');
console.log('----------------------------------------------------------------');
var pass = 0;
var fail = 0;
for (var i = 0; i < results.length; i++) {
    var r = results[i];
    if (r.ok) pass += 1; else fail += 1;
    console.log((r.ok ? 'PASS' : 'FAIL') + '  ' + String(i + 1).padStart(3, ' ') + r.name);
    if (r.note) console.log('        ' + r.note);
}
console.log('----------------------------------------------------------------');
console.log('合计 ' + results.length + ' 项 · PASS ' + pass + ' · FAIL ' + fail);
console.log('');
if (fail) process.exitCode = 1;
