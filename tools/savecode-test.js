/* ============================================================
 * tools/savecode-test.js · 存档码（导出 / 导入）专项测试（1.2.2）
 *
 * 覆盖：
 *   编码：AQ1. 前缀 / base64url 正文 / 校验位；同一进度导出同一串码
 *   往返：decode → save.adopt 还原 鱼币 / 设施 / 鱼 / 词条 / 词牌阵扩展牌
 *   容错：粘贴带空格、换行、全角空格、零宽字符都能读
 *   损坏：改字 / 截断 / 缺段 / 乱文本 / 空串 → ok:false 且给出原因
 *   版本：v11 老档码能迁移；比当前新的版本码 decode 得到但 adopt 拒绝
 *   剪贴板：wx 剪贴板导出 / 读取
 *   触摸：系统面板 → 存档码入口 → 复制 → 关闭；粘贴导入成功替换存档并落盘；
 *         导入失败（空 / 乱码 / 新版本）时存档不变、面板内提示
 *   布局：系统面板新增存档码行、存档码浮层各块不重叠不出屏
 *   渲染：系统面板与存档码浮层各画一帧；长码折行 + 末行省略
 *
 * 运行：node tools/savecode-test.js
 * ============================================================ */

var store = {};
var clip = '';
var noop = function () {};

function makeCtx(rec) {
    return new Proxy({}, {
        get: function (t, k) {
            if (k === 'measureText') return function (s) { return { width: String(s).length * 7 }; };
            if (k === 'fillText') return function (s) { if (rec) rec.push(String(s)); };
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
var sharedCtx = makeCtx(null);
global.wx = {
    getWindowInfo: function () {
        return {
            windowWidth: 390, windowHeight: 844, pixelRatio: 2, statusBarHeight: 20,
            safeArea: { top: 20, bottom: 844, left: 0, right: 390 }
        };
    },
    createCanvas: function () { return { getContext: function () { return sharedCtx; } }; },
    getStorageSync: function (k) { return store[k] === undefined ? '' : JSON.parse(JSON.stringify(store[k])); },
    setStorageSync: function (k, v) { store[k] = JSON.parse(JSON.stringify(v)); },
    removeStorageSync: function (k) { delete store[k]; },
    setClipboardData: function (o) {
        clip = o.data;
        if (o.success) o.success();
    },
    getClipboardData: function (o) {
        if (o.success) o.success({ data: clip });
    },
    onShow: noop, onHide: noop, onTouchStart: noop
};

var cfg = require('../config/index.js');
var stateModule = require('../core/state.js');
var fishLib = require('../core/fish.js');
var save = require('../core/save.js');
var savecode = require('../core/savecode.js');
var platform = require('../platform.js');
var C = require('../render/canvas.js');
var L = require('../ui/layout.js');
var touch = require('../ui/touch.js');
var session = require('../ui/session.js');
var sim = require('../core/sim.js');
var sysmenu = require('../render/sysmenu.js');
var codeRender = require('../render/code.js');

var vp = C.viewport;
var results = [];
function test(name, fn) { results.push({ name: name, fn: fn }); }
function assert(ok, msg) { if (!ok) throw new Error(msg); }
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function centerX(r) { return Math.round(r.x + r.w / 2); }
function centerY(r) { return Math.round(r.y + r.h / 2); }

function freshState() {
    save.clear();
    return stateModule.bootstrapFresh();
}

/* 一份内容丰富的存档：鱼带词条、鱼篓里也有、词牌阵赢过牌 */
function richState() {
    var s = freshState();
    s.coins.fish = 4321;
    s.foodLv = 3;
    s.corals = 2;
    s.fish[0].traits = [{ id: 'sprint', lv: 2 }];
    var baby = fishLib.create('gold_fish', {
        growth: 5, hunger: 90, mood: 90,
        traits: [{ id: 'leap', lv: 1 }], traitCap: 3
    });
    s.caught.push(baby);
    s.word.total = 4;
    s.word.wins = 2;
    s.word.extras = [{ traitId: 'grapple', lv: 2 }];
    return s;
}

function resetSession() {
    session.sysOpen = false;
    session.sysArmed = 0;
    session.cloudOpen = false;
    session.codeOpen = false;
    session.codeText = '';
    session.codeMsg = '';
    session.codeMsgOk = true;
    session.toast = null;
}

function makeEnv(state) {
    var env = {
        state: state,
        session: session,
        viewport: vp,
        sim: sim,
        saves: 0,
        applied: 0,
        saveNow: function () { env.saves += 1; },
        applyLocal: function (next) { env.applied += 1; env.state = next; }
    };
    return env;
}

/* ---------------- 用例 ---------------- */

test('配置：版本号 1.2.2，存档码前缀 AQ1', function () {
    assert(cfg.version === '1.2.2', '版本号应为 1.2.2，实际 ' + cfg.version);
    assert(savecode.PREFIX === 'AQ1', '前缀应为 AQ1');
    return 'version=' + cfg.version + ' · PREFIX=' + savecode.PREFIX;
});

test('编码：三段式、正文只含 base64url、长度合理', function () {
    var s = richState();
    var code = savecode.encode(s);
    var parts = code.split('.');
    assert(parts.length === 3, '应为三段，实际 ' + parts.length);
    assert(parts[0] === 'AQ1', '首段应为 AQ1');
    assert(/^[A-Za-z0-9_-]+$/.test(parts[1]), '正文只应有 base64url 字符');
    assert(/^[A-Za-z0-9_-]{4}$/.test(parts[2]), '校验位应为 4 个字符');
    assert(code.length > 100 && code.length < 2400, '长度应在合理范围，实际 ' + code.length);
    return '长度 ' + code.length + ' 字符 · ' + code.slice(0, 24) + '…';
});

test('编码：同一进度两次导出完全一致（不受保存时间影响）', function () {
    var s = richState();
    var a = savecode.encode(s);
    return wait(5).then(function () {
        var b = savecode.encode(s);
        assert(a === b, '同一进度导出的存档码应一致');
        return '两次编码一致（' + a.length + ' 字符）';
    });
});

test('往返：decode + save.adopt 还原全部进度', function () {
    var s = richState();
    var code = savecode.encode(s);
    var res = savecode.decode(code);
    assert(res.ok === true, '应解码成功，实际 ' + JSON.stringify(res));
    assert(res.version === cfg.saveVersion, '版本应为 ' + cfg.saveVersion);
    var back = save.adopt(res.raw);
    assert(back, 'adopt 应解析成功');
    assert(back.coins.fish === 4321, '鱼币应还原，实际 ' + back.coins.fish);
    assert(back.foodLv === 3, '设施等级应还原');
    assert(back.corals === 2, '珊瑚数应还原');
    assert(back.fish.length === 1 && back.fish[0].traits.length === 1, '缸内鱼和词条应还原');
    assert(back.fish[0].traits[0].id === 'sprint' && back.fish[0].traits[0].lv === 2, '词条 id / 等级应还原');
    assert(back.caught.length === 1 && back.caught[0].traits[0].id === 'leap', '鱼篓里的鱼应还原');
    assert(back.caught[0].traitCap === 3, '3 词条上限应还原');
    assert(back.word.total === 4 && back.word.wins === 2, '词牌阵统计应还原');
    assert(back.word.extras.length === 1 && back.word.extras[0].traitId === 'grapple', '赢来的词条牌应还原');
    return '鱼币 4321 / 设施 Lv.3 / 缸内 1 条带词条 / 鱼篓 1 条 / 词牌阵累计 4 局 2 胜';
});

test('容错：粘贴带空格、换行、全角空格、零宽字符都能读', function () {
    var s = richState();
    var code = savecode.encode(s);
    var messy = '  ' + code.slice(0, 20) + '\n' + code.slice(20, 45) + '\t' + code.slice(45) +
        '\u3000\u200b\r\n';
    var res = savecode.decode(messy);
    assert(res.ok === true, '带空白应仍可解码，实际 ' + JSON.stringify(res));
    var back = save.adopt(res.raw);
    assert(back && back.coins.fish === 4321, '应还原出 4321 鱼币');
    return '换行 / 制表 / 全角空格 / 零宽字符全部容忍';
});

test('损坏：改字 / 截断 / 缺段 / 乱文本 / 空串都被拒绝', function () {
    var code = savecode.encode(richState());
    var i = 30;
    var ch = code.charAt(i);
    var broken = code.slice(0, i) + (ch === 'A' ? 'B' : 'A') + code.slice(i + 1);
    var r1 = savecode.decode(broken);
    assert(r1.ok === false, '改一个字应失败');
    var r2 = savecode.decode(code.slice(0, -5));
    assert(r2.ok === false, '截断应失败');
    var r3 = savecode.decode(code.slice(0, 20) + '.' + code.slice(24, 40));
    assert(r3.ok === false, '少了校验段应失败');
    var r4 = savecode.decode('随便输的一串文字 AQ2.abc');
    assert(r4.ok === false, '乱文本应失败');
    var r5 = savecode.decode('   ');
    assert(r5.ok === false && r5.reason === 'empty', '空串应报 empty');
    var r6 = savecode.decode(null);
    assert(r6.ok === false, 'null 应失败');
    /* 校验位被改也要拦下 */
    var parts = code.split('.');
    var badSum = parts[0] + '.' + parts[1] + '.' + (parts[2] === 'AAAA' ? 'BBBB' : 'AAAA');
    assert(savecode.decode(badSum).ok === false, '校验位不对应失败');
    return '改字 / 截断 / 缺段 / 乱文本 / 空串 / 改校验位 全部拒绝';
});

test('版本：v11 老档码能迁移；更新的版本码 adopt 拒绝', function () {
    var raw = save.serialize(richState());
    var old = JSON.parse(JSON.stringify(raw));
    old.v = 11;
    var codeOld = savecode.encodeRaw(old);
    var resOld = savecode.decode(codeOld);
    assert(resOld.ok && resOld.version === 11, '应解出 v11');
    var back = save.adopt(resOld.raw);
    assert(back && back.coins.fish === 4321, 'v11 码应迁移成功');

    var future = JSON.parse(JSON.stringify(raw));
    future.v = cfg.saveVersion + 1;
    var resF = savecode.decode(savecode.encodeRaw(future));
    assert(resF.ok === true, '结构合法应能解码');
    assert(save.adopt(resF.raw) === null, '新版本存档应被 adopt 拒绝');
    return 'v11 → v' + cfg.saveVersion + ' 迁移成功；v' + future.v + ' 拒绝';
});

test('剪贴板：wx 剪贴板导出 / 读取往返', function () {
    var code = savecode.encode(richState());
    return platform.copyText(code).then(function (ok) {
        assert(ok === true, '复制应成功');
        assert(clip === code, '剪贴板内容应一致');
        return platform.readText();
    }).then(function (got) {
        assert(got === code, '读回应与复制内容一致');
        return '复制 / 读回一致（' + got.length + ' 字符）';
    });
});

test('触摸：系统面板点「存档码」打开，复制后显示提示，点关闭退出', function () {
    resetSession();
    var s = richState();
    var env = makeEnv(s);
    session.sysOpen = true;
    var entry = L.sysCodeRect();
    touch.tap(centerX(entry), centerY(entry), env);
    assert(session.codeOpen === true, '应打开存档码浮层');
    assert(session.codeText.indexOf('AQ1.') === 0, '应生成存档码，实际 ' + session.codeText.slice(0, 12));
    assert(session.codeMsg === '', '刚打开不应有状态提示');

    var b0 = L.codeBtnRect(0);
    touch.tap(centerX(b0), centerY(b0), env);
    return wait(15).then(function () {
        assert(clip === session.codeText, '剪贴板应等于当前存档码');
        assert(session.codeMsg.indexOf('已复制') === 0, '应提示已复制，实际 ' + session.codeMsg);
        assert(session.codeMsgOk === true, '应标记成功');
        var b2 = L.codeBtnRect(2);
        touch.tap(centerX(b2), centerY(b2), env);
        assert(session.codeOpen === false, '点关闭应退出浮层');
        return '打开 → 复制 ' + clip.length + ' 字符 → 关闭';
    });
});

test('触摸：粘贴导入成功，整份替换本机存档并落盘', function () {
    resetSession();
    var source = richState();
    var code = savecode.encode(source);
    clip = code;

    var other = freshState();
    other.coins.fish = 10;
    other.foodLv = 1;
    var env = makeEnv(other);
    session.codeOpen = true;
    session.codeText = code;

    var b1 = L.codeBtnRect(1);
    touch.tap(centerX(b1), centerY(b1), env);
    return wait(20).then(function () {
        assert(env.applied === 1, '应接管新存档一次，实际 ' + env.applied);
        assert(env.state.coins.fish === 4321, '鱼币应替换为 4321，实际 ' + env.state.coins.fish);
        assert(env.state.foodLv === 3, '设施等级应替换为 3');
        assert(env.state.caught.length === 1, '鱼篓里的鱼应带过来');
        assert(session.codeOpen === false, '导入成功后应关闭浮层');
        assert(session.toast && session.toast.text === '存档码导入成功', '应弹出导入成功提示');
        return '鱼币 10 → 4321 · 设施 Lv.1 → Lv.3 · applyLocal 调 1 次';
    });
});

test('触摸：导入失败（空剪贴板 / 乱码 / 新版本）存档不变且面板内提示', function () {
    resetSession();
    var state = richState();
    var env = makeEnv(state);
    var original = env.state;

    /* 空剪贴板 */
    clip = '';
    session.codeOpen = true;
    session.codeText = savecode.encode(state);
    var b1 = L.codeBtnRect(1);
    touch.tap(centerX(b1), centerY(b1), env);
    return wait(15).then(function () {
        assert(env.applied === 0 && env.state === original, '空剪贴板不应替换存档');
        assert(session.codeOpen === true, '失败时面板应保持打开');
        assert(session.codeMsg.indexOf('剪贴板是空的') >= 0, '应提示剪贴板为空，实际 ' + session.codeMsg);
        assert(session.codeMsgOk === false, '应标记失败');

        /* 乱码 */
        clip = 'not a valid save code';
        touch.tap(centerX(b1), centerY(b1), env);
        return wait(15);
    }).then(function () {
        assert(env.applied === 0 && env.state === original, '乱码不应替换存档');
        assert(session.codeMsg.indexOf('无效') >= 0, '应提示存档码无效，实际 ' + session.codeMsg);

        /* 新版本存档码 */
        var raw = save.serialize(state);
        raw.v = cfg.saveVersion + 1;
        clip = savecode.encodeRaw(raw);
        touch.tap(centerX(b1), centerY(b1), env);
        return wait(15);
    }).then(function () {
        assert(env.applied === 0 && env.state === original, '新版本不应替换存档');
        assert(session.codeMsg.indexOf('版本不兼容') >= 0, '应提示版本不兼容，实际 ' + session.codeMsg);
        assert(session.codeOpen === true, '面板仍应打开');
        resetSession();
        return '空 / 乱码 / 新版本 均拒绝且提示，存档与面板状态正确';
    });
});

test('布局：系统面板新增存档码行；存档码浮层各块不重叠不出屏', function () {
    var card = L.codeCardRect();
    assert(card.x >= 0 && card.y >= 0 && card.x + card.w <= L.W && card.y + card.h <= L.H, '浮层卡不能出屏');
    var box = L.codeBoxRect();
    var b0 = L.codeBtnRect(0);
    var b1 = L.codeBtnRect(1);
    var b2 = L.codeBtnRect(2);
    assert(box.x >= card.x && box.x + box.w <= card.x + card.w, '文本框不能出卡片');
    assert(box.y >= card.y + 60 && box.y + box.h <= card.y + 204 - 8, '文本框应在副标题与状态行之间');
    assert(b0.y >= card.y + 204 + 8, '复制按钮不能压到状态行');
    assert(b0.y + b0.h <= b1.y, '复制与导入按钮不能重叠');
    assert(b1.y + b1.h <= card.y + 348 - 8, '导入按钮不能压到底部说明');
    assert(card.y + 348 + 8 <= b2.y, '说明文字不能压到关闭按钮');
    assert(b2.y + b2.h <= card.y + card.h, '关闭按钮不能出卡片');
    assert(b0.x >= card.x && b0.x + b0.w <= card.x + card.w, '按钮不能超出卡片左右');

    var sc = L.sysCardRect();
    var cd = L.sysCodeRect();
    assert(cd.x >= sc.x && cd.x + cd.w <= sc.x + sc.w, '存档码入口不能出系统卡');
    return '浮层 ' + card.w + '×' + card.h + ' · 文本框 y+' + (box.y - card.y) + ' · 按钮 y+' + (b0.y - card.y);
});

test('渲染：系统面板与存档码浮层各画一帧，文案齐全', function () {
    resetSession();
    var s = richState();
    session.sysOpen = true;
    var rec = [];
    sysmenu.draw(makeCtx(rec), s, session);
    var all = rec.join('|');
    assert(all.indexOf('存档码') >= 0, '系统面板应有存档码入口');
    assert(all.indexOf('换设备迁移') >= 0, '系统面板应标注换设备迁移');
    assert(all.indexOf('导出 / 导入') >= 0, '系统面板应写导出 / 导入');

    session.codeOpen = true;
    session.codeText = savecode.encode(s);
    session.codeMsg = '';
    var rec2 = [];
    codeRender.draw(makeCtx(rec2), s, session);
    var all2 = rec2.join('|');
    assert(all2.indexOf('存档码') >= 0, '浮层应有标题');
    assert(all2.indexOf('复制存档码') >= 0, '应有复制按钮');
    assert(all2.indexOf('粘贴存档码导入') >= 0, '应有粘贴导入按钮');
    assert(all2.indexOf('关闭') >= 0, '应有关闭按钮');
    assert(all2.indexOf('共 ' + session.codeText.length + ' 个字符') >= 0, '应显示字符数');

    /* 带提示（成功 / 失败）也各画一帧 */
    session.codeMsg = '已复制 · 去另一台设备点「粘贴存档码导入」';
    session.codeMsgOk = true;
    codeRender.draw(makeCtx(null), s, session);
    session.codeMsg = '存档码无效或复制不完整';
    session.codeMsgOk = false;
    codeRender.draw(makeCtx(null), s, session);
    resetSession();
    return '系统面板含存档码入口 · 浮层文案与两种提示渲染正常';
});

test('折行：长存档码多行显示、超行末行带省略号、短串一行', function () {
    var ctx = makeCtx(null); /* measureText: 每字符 7px */
    var short = codeRender.wrapCode(ctx, 'AQ1.abcdef', 140, 3);
    assert(short.length === 1 && short[0] === 'AQ1.abcdef', '短串应一行显示');

    var long = new Array(121).join('A'); /* 120 个 A */
    var lines = codeRender.wrapCode(ctx, long, 140, 3);
    assert(lines.length === 3, '应折成 3 行，实际 ' + lines.length);
    assert(/…$/.test(lines[2]), '末行应以省略号收尾，实际 ' + lines[2]);
    for (var i = 0; i < lines.length; i++) {
        assert(String(lines[i]).length * 7 <= 140, '第 ' + (i + 1) + ' 行超宽：' + lines[i].length);
    }
    /* 刚好放得下时不应出现省略号 */
    var fit = new Array(46).join('B'); /* 45 个 B = 315px，140 宽每行 20 个 */
    var l2 = codeRender.wrapCode(ctx, fit, 140, 3);
    assert(l2.length === 3 && !/…$/.test(l2[2]), '刚好放下时不应省略');
    return '120 字符 / 宽 140 → 3 行，末行 ' + lines[2].length + ' 字符（含 …）';
});

/* ---------------- 汇总 ---------------- */

var pass = 0;
var fail = 0;
console.log('');
console.log('存档码导出 / 导入专项测试（1.2.2）');
console.log('----------------------------------------------------------------');

function report(r, i, ok, note) {
    if (ok) pass += 1; else fail += 1;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + String(i + 1).padStart(3, ' ') + ' ' + r.name);
    if (note) console.log('        ' + note);
}

(function runAll(idx) {
    if (idx >= results.length) {
        console.log('----------------------------------------------------------------');
        console.log('合计 ' + results.length + ' 项 · PASS ' + pass + ' · FAIL ' + fail);
        console.log('');
        if (fail) process.exitCode = 1;
        return;
    }
    var r = results[idx];
    var ret;
    try {
        ret = r.fn();
    } catch (e) {
        report(r, idx, false, e.message);
        runAll(idx + 1);
        return;
    }
    if (ret && typeof ret.then === 'function') {
        ret.then(function (note) {
            report(r, idx, true, note);
            runAll(idx + 1);
        }, function (e) {
            report(r, idx, false, e.message);
            runAll(idx + 1);
        });
        return;
    }
    report(r, idx, true, ret);
    runAll(idx + 1);
})(0);
