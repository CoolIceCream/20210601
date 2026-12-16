/* ============================================================
 * tools/anim-test.js · 鱼朝向动画防抽动专项测试
 *
 * 背景：抢食时鱼挤在饲料正上/下方，vx 在 0 附近来回抖，
 * 旧逻辑一次抖动就掉头并立刻重启压扁过渡，看起来像快速抽动。
 * 现在新方向要持续一小段时间才真掉头，掉头后还有冷却。
 *
 * 覆盖：
 *   稳定游动不掉头 / 真正掉头在合理时间内完成 / 每帧交替抖动不翻面 /
 *   短时反向不翻面 / 掉头后冷却 / 死区内轻晃不翻面 / 连续绘制不重启过渡
 *
 * 运行：node tools/anim-test.js
 * ============================================================ */

var noop = function () {};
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
var sharedCtx = makeCtx();
global.wx = {
    getWindowInfo: function () {
        return {
            windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 20,
            safeArea: { top: 20, bottom: 810, left: 0, right: 390 }
        };
    },
    createCanvas: function () { return { width: 0, height: 0, getContext: function () { return sharedCtx; } }; },
    getStorageSync: function () { return ''; },
    setStorageSync: noop,
    removeStorageSync: noop,
    onShow: noop, onHide: noop, onTouchStart: noop
};

var fishRender = require('../render/fish.js');
var fishLib = require('../core/fish.js');
var facingOf = fishRender.facingOf;

var results = [];
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function test(name, fn) {
    try {
        var note = fn();
        results.push({ ok: true, name: name, note: note || '' });
    } catch (e) {
        results.push({ ok: false, name: name, note: e.message });
    }
}

var DT = 1 / 60;

/* 跑一段速度序列，统计真实掉头次数（_face 变化）与过渡重启次数（_turnAt 变化） */
function run(f, vxAt, seconds) {
    var t = 0, flips = 0, turns = 0, lastFace = f._face, lastTurn = f._turnAt;
    var frames = Math.round(seconds / DT);
    for (var i = 0; i < frames; i++) {
        f.vx = typeof vxAt === 'function' ? vxAt(i, t) : vxAt;
        t += DT;
        facingOf(f, t);
        if (lastFace != null && f._face !== lastFace) flips++;
        if (lastTurn != null && f._turnAt !== lastTurn) turns++;
        lastFace = f._face;
        lastTurn = f._turnAt;
    }
    return { flips: flips, turns: turns, t: t };
}
function newFish(vx) {
    return { speciesId: 'gold_fish', growth: 80, phase: 0.3, x: 200, y: 300, vx: vx || 20, vy: 0, hunger: 60 };
}

test('导出：facingOf 可用，初始朝向跟随 vx 符号', function () {
    assert(typeof facingOf === 'function', 'facingOf 应该导出');
    var f = newFish(18);
    var r = facingOf(f, 0);
    assert(f._face === 1, '向右游应朝右，实际 ' + f._face);
    assert(r > 0, '初始朝右 flip 应为正，实际 ' + r);
    return '_face=' + f._face + ' flip=' + r.toFixed(2);
});

test('稳定同向游动 3 秒：不掉头、不重启过渡', function () {
    var f = newFish(20);
    var r = run(f, 20, 3);
    assert(r.flips === 0, '稳定游动不该掉头，实际翻了 ' + r.flips + ' 次');
    assert(r.turns === 0, '不该重启转身过渡，实际 ' + r.turns + ' 次');
    return 'flips=0 turns=0';
});

test('真正掉头：反向持续 0.2 秒后完成换向', function () {
    var f = newFish(22);
    run(f, 22, 0.5);
    assert(f._face === 1, '起步应朝右');
    /* 反向并持续：0.16 秒确认 + 0.26 秒过渡 */
    run(f, -22, 0.60);
    assert(f._face === -1, '持续反向 0.6 秒后应朝左，实际 ' + f._face);
    var end = facingOf(f, 3);
    assert(end < 0, '完成后 flip 应为负，实际 ' + end);
    return '掉头完成 _face=' + f._face;
});

test('掉头过渡：中点前旧朝向、中点后新朝向，中途压到约 0.5 宽', function () {
    var f = newFish(22);
    run(f, 22, 0.4);
    /* 反向持续到刚好触发掉头 */
    for (var i = 0; i < 12; i++) { f.vx = -22; facingOf(f, 0.5 + i * DT); }
    var turnAt = f._turnAt;
    assert(turnAt != null && turnAt > 0.1, '应触发转身过渡');
    var mid = facingOf(f, turnAt + 0.13);
    var end = facingOf(f, turnAt + 0.30);
    assert(mid < 0, '中点后应转向新方向（负），实际 ' + mid);
    assert(Math.abs(mid) <= 0.56, '中点附近应压扁，实际宽 ' + Math.abs(mid).toFixed(2));
    assert(end < -0.9, '过渡结束应展开到新朝向，实际 ' + end);
    return 'mid=' + mid.toFixed(2) + ' end=' + end.toFixed(2);
});

test('每帧交替抖动 ±16（2 秒）：不翻面、不重启过渡', function () {
    var f = newFish(16);
    var r = run(f, function (i) { return i % 2 ? 16 : -16; }, 2);
    assert(r.flips === 0, '每帧交替抖动不该翻面，实际翻了 ' + r.flips + ' 次');
    return 'flips=0';
});

test('短时反向（0.1 秒 < 确认时长）不翻面', function () {
    var f = newFish(20);
    run(f, 20, 0.6);
    var r = run(f, -20, 0.10);
    assert(r.flips === 0, '只反向 0.1 秒不该掉头，实际 ' + r.flips);
    /* 回到正向继续保持 */
    run(f, 20, 0.5);
    assert(f._face === 1, '恢复正向后应仍朝右，实际 ' + f._face);
    return '短时反向被忽略';
});

test('掉头冷却：掉头后 0.36 秒内连续反向不会连续重启过渡', function () {
    var f = newFish(20);
    run(f, 20, 0.5);
    /* 反向触发一次掉头 */
    var r1 = run(f, -20, 0.20);
    assert(f._face === -1, '应先完成一次朝左掉头');
    assert(r1.turns === 1, '应只重启 1 次过渡，实际 ' + r1.turns);
    var turnAt = f._turnAt;
    /* 立刻反向回正并保持 0.2 秒：此时仍在冷却期内 */
    var r2 = run(f, 20, 0.20);
    assert(f._turnAt === turnAt, '冷却期内不该再次重启过渡');
    assert(f._face === -1, '冷却期内不应翻回右，实际 ' + f._face);
    return '冷却内反向被压住';
});

test('死区内轻晃（±10 以内）：永不翻面', function () {
    var f = newFish(9);
    f._face = 1;
    var r = run(f, function (i) { return (i % 20 < 10) ? 10 : -10; }, 3);
    assert(r.flips === 0, '死区内不该掉头，实际 ' + r.flips);
    assert(f._face === 1, '应保持原朝向 1，实际 ' + f._face);
    return 'flips=0';
});

test('抢食抖动序列（真实帧率 60fps 下 4 秒）：掉头不超过 3 次，绘制不抛错', function () {
    var f = fishLib.create('gold_fish', { growth: 70 });
    f.x = 200; f.y = 300; f.phase = 0.4;
    var t = 0, flips = 0, turns = 0, lastFace = null, lastTurn = null;
    var frames = 60 * 4;
    for (var i = 0; i < frames; i++) {
        t += DT;
        /* 模拟抢食：速度方向在 ±45 之间来回甩，vx 周期性穿过 0 */
        var a = Math.sin(i * 0.42) * 1.6;
        f.vx = Math.cos(a) * 55;
        f.vy = Math.sin(a) * 55;
        facingOf(f, t);
        if (lastFace != null && f._face !== lastFace) flips++;
        if (lastTurn != null && f._turnAt !== lastTurn) turns++;
        lastFace = f._face;
        lastTurn = f._turnAt;
        fishRender.drawOne(sharedCtx, f, t);
    }
    assert(flips <= 3, '4 秒抢食抖动掉头应 ≤ 3 次，实际 ' + flips);
    assert(turns <= 3, '过渡重启应 ≤ 3 次，实际 ' + turns);
    return 'flips=' + flips + ' turns=' + turns;
});

/* ---------------- 汇总 ---------------- */
console.log('');
console.log('鱼动画防抽动专项测试');
console.log('----------------------------------------------------------------');
var pass = 0;
var fail = 0;
results.forEach(function (r, i) {
    if (r.ok) pass += 1; else fail += 1;
    console.log((r.ok ? 'PASS' : 'FAIL') + '  ' + String(i + 1).padStart(3, ' ') + ' ' + r.name);
    if (r.note) console.log('        ' + r.note);
});
console.log('----------------------------------------------------------------');
console.log('合计 ' + results.length + ' 项 · PASS ' + pass + ' · FAIL ' + fail);
console.log('');
if (fail) process.exitCode = 1;
