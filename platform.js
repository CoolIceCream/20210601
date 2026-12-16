/* ============================================================
 * platform.js · 运行环境适配层
 *
 * 屏蔽三种环境的差异：微信小游戏 / 浏览器预览 / Node 单元测试。
 * 逻辑层（core/*）只通过本模块取时间和存档，不直接调用 wx.*，
 * 这样 core 可以在没有 wx、没有 canvas 的环境里独立跑起来。
 * ============================================================ */

var wxApi = (typeof wx !== 'undefined') ? wx : null;
var hasDom = (typeof document !== 'undefined') && !!document.createElement;

var memoryStore = {};

/* ---------------- 屏幕信息 ----------------
 * 这里以前只试 wx.getWindowInfo()，但它有两个坑：
 *   · 基础库低于 2.20.1 时压根没有这个方法
 *   · 个别机型上方法存在、却返回 undefined 或宽高为 0
 * 两种都会让「模块加载阶段」直接抛 TypeError，整套游戏连启动都走不到。
 * 所以改成三级兜底，任一级拿到合法宽高就用它。
 */

function normalize(info, fallbackStatusBar) {
    var safe = info.safeArea;
    return {
        windowWidth: info.windowWidth,
        windowHeight: info.windowHeight,
        pixelRatio: (info.pixelRatio > 0 && info.pixelRatio < 4) ? info.pixelRatio : 2,
        statusBarHeight: info.statusBarHeight || fallbackStatusBar || 20,
        safeAreaBottom: safe ? Math.max(0, info.windowHeight - safe.bottom) : 0
    };
}

function valid(info) {
    return !!info && info.windowWidth > 0 && info.windowHeight > 0;
}

/* ---------------- 网页版的「舞台」尺寸 ----------------
 * 小游戏里 window.innerWidth 就是屏幕宽，直接用没问题。
 * 但网页版要在桌面上摆一块手机大小的竖屏区域：外层容器固定
 * 390×844，再用 CSS transform 缩放适配窗口。这时 canvas 的
 * 显示尺寸和逻辑尺寸就不一样了，所以容器页会写一个
 * window.__stageSize，这里优先读它 —— 布局尺寸永远是逻辑尺寸，
 * 缩放到多大都不影响游戏内部排版。
 */
function stage() {
    if (typeof window === 'undefined') return null;
    var st = window.__stageSize;
    if (st && st.w > 0 && st.h > 0) return st;
    return null;
}

function viewport() {
    if (wxApi) {
        /* 1. 新接口 */
        try {
            if (wxApi.getWindowInfo) {
                var i = wxApi.getWindowInfo();
                if (valid(i)) return normalize(i, 20);
            }
        } catch (e0) { /* 落到下一级 */ }

        /* 2. 老接口（已废弃但几乎全版本可用） */
        try {
            if (wxApi.getSystemInfoSync) {
                var s = wxApi.getSystemInfoSync();
                if (valid(s)) return normalize(s, 20);
            }
        } catch (e1) { /* 落到下一级 */ }
    }

    if (hasDom) {
        var st = stage();
        /* 网页版没有状态栏，但顶部那条木栏留 20px 看着才不憋；
         * 底部留 34px：浏览器自己的工具栏已经占了屏幕外，
         * 这里是为了和手机上按钮离底边的距离保持一致。 */
        return {
            windowWidth: st ? st.w : window.innerWidth,
            windowHeight: st ? st.h : window.innerHeight,
            pixelRatio: Math.min(window.devicePixelRatio || 1, 3),
            statusBarHeight: 20,
            safeAreaBottom: 34
        };
    }

    /* 3. 实在问不出来：按最常见竖屏手机尺寸兜底，总比崩掉强 */
    return {
        windowWidth: 390,
        windowHeight: 844,
        pixelRatio: 2,
        statusBarHeight: 20,
        safeAreaBottom: 34
    };
}

/* ---------------- 画布 ---------------- */

function createCanvas(w, h, dpr) {
    var cv = null;
    if (wxApi && wxApi.createCanvas) {
        cv = wxApi.createCanvas();
    } else if (hasDom) {
        cv = document.createElement('canvas');
        /* 相对容器铺满：容器可以被 CSS 缩放，canvas 跟着缩，
         * 逻辑尺寸仍由 width/height 属性决定。 */
        cv.style.cssText = 'display:block;position:absolute;left:0;top:0;' +
            'width:100%;height:100%;touch-action:none;' +
            'user-select:none;-webkit-user-select:none;-webkit-touch-callout:none';
        (document.getElementById('stage') || document.body).appendChild(cv);
    }
    if (!cv) return null;
    cv.width = Math.floor(w * dpr);
    cv.height = Math.floor(h * dpr);
    return cv;
}

/* ---------------- 图片 ----------------
 * 微信小游戏用 wx.createImage()，浏览器用 new Image()。
 * Node 测试环境没有图片解码能力，返回 null，调用方走矢量降级。
 */
function createImage() {
    if (wxApi && wxApi.createImage) return wxApi.createImage();
    if (hasDom && typeof Image !== 'undefined') return new Image();
    return null;
}

/* 离屏画布：染色/缓存贴图用，不挂到页面上。
 * 小游戏里首次 createCanvas 是主画布，之后返回的都是离屏画布。 */
function createOffscreenCanvas(w, h) {
    var cv = null;
    if (wxApi && wxApi.createCanvas) {
        cv = wxApi.createCanvas();
    } else if (hasDom) {
        cv = document.createElement('canvas');
    }
    if (!cv) return null;
    cv.width = Math.floor(w);
    cv.height = Math.floor(h);
    return cv;
}

/* ---------------- 存储 ---------------- */

function getStorage(key) {
    if (wxApi && wxApi.getStorageSync) {
        try {
            var v = wxApi.getStorageSync(key);
            return v === '' || v === undefined ? null : v;
        } catch (e) {
            return null;
        }
    }
    if (hasDom && window.localStorage) {
        try {
            var s = window.localStorage.getItem(key);
            return s ? JSON.parse(s) : null;
        } catch (e2) {
            return null;
        }
    }
    return memoryStore[key] || null;
}

/* 返回 true = 写进去了；false = 写失败（隐私模式 / 配额满 / 接口抛错）。
 * 存档层靠这个返回值决定要不要提示玩家，不能在里层把失败吞成「成功」。 */
function setStorage(key, value) {
    if (wxApi && wxApi.setStorageSync) {
        try {
            wxApi.setStorageSync(key, value);
            return true;
        } catch (e) {
            return false;
        }
    }
    if (hasDom && window.localStorage) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (e2) {
            return false;
        }
    }
    memoryStore[key] = value;
    return true;
}

function removeStorage(key) {
    if (wxApi && wxApi.removeStorageSync) {
        try {
            wxApi.removeStorageSync(key);
        } catch (e) { /* 忽略 */ }
        return;
    }
    if (hasDom && window.localStorage) {
        try {
            window.localStorage.removeItem(key);
        } catch (e2) { /* 忽略 */ }
        return;
    }
    delete memoryStore[key];
}

/* ---------------- 本地备份（IndexedDB，仅网页版） ----------------
 * localStorage 在少数情况下会写失败或被单独清掉（隐私模式、清理缓存）。
 * 网页版另在 IndexedDB 里留一份镜像，启动时主存档和备份键都没有了就从这里找回。
 * 小游戏走 wx 存储（本身可靠），这些接口在那边都是空操作。 */

var IDB_NAME = 'aquarium_local';
var IDB_STORE = 'kv';

function idbAvailable() {
    return !wxApi && hasDom && typeof indexedDB !== 'undefined';
}

function idbOpen() {
    return new Promise(function (resolve) {
        if (!idbAvailable()) { resolve(null); return; }
        var req;
        try {
            req = indexedDB.open(IDB_NAME, 1);
        } catch (e) {
            resolve(null);
            return;
        }
        /* 某些隐私模式下 open 既不成功也不报错，超时当不可用 */
        var settled = false;
        var timer = setTimeout(function () {
            if (settled) return;
            settled = true;
            resolve(null);
        }, 1500);
        function done(db) {
            if (settled) {
                if (db) { try { db.close(); } catch (e0) { /* 忽略 */ } }
                return;
            }
            settled = true;
            clearTimeout(timer);
            resolve(db || null);
        }
        req.onupgradeneeded = function () {
            try {
                if (!req.result.objectStoreNames.contains(IDB_STORE)) {
                    req.result.createObjectStore(IDB_STORE);
                }
            } catch (e1) { /* onerror 会兜住 */ }
        };
        req.onerror = function () { done(null); };
        req.onblocked = function () { done(null); };
        req.onsuccess = function () { done(req.result); };
    });
}

function idbSet(key, value) {
    if (!idbAvailable()) return Promise.resolve(false);
    return idbOpen().then(function (db) {
        if (!db) return false;
        return new Promise(function (resolve) {
            try {
                var tx = db.transaction(IDB_STORE, 'readwrite');
                tx.objectStore(IDB_STORE).put(JSON.stringify(value), key);
                tx.oncomplete = function () {
                    try { db.close(); } catch (e0) { /* 忽略 */ }
                    resolve(true);
                };
                tx.onerror = function () { resolve(false); };
                tx.onabort = function () { resolve(false); };
            } catch (e) {
                resolve(false);
            }
        });
    }).catch(function () { return false; });
}

function idbGet(key) {
    if (!idbAvailable()) return Promise.resolve(null);
    return idbOpen().then(function (db) {
        if (!db) return null;
        return new Promise(function (resolve) {
            try {
                var tx = db.transaction(IDB_STORE, 'readonly');
                var req = tx.objectStore(IDB_STORE).get(key);
                req.onsuccess = function () {
                    var v = req.result;
                    if (typeof v === 'string') {
                        try { v = JSON.parse(v); } catch (e) { v = null; }
                    }
                    try { db.close(); } catch (e0) { /* 忽略 */ }
                    resolve(v == null ? null : v);
                };
                req.onerror = function () { resolve(null); };
            } catch (e) {
                resolve(null);
            }
        });
    }).catch(function () { return null; });
}

function idbRemove(key) {
    if (!idbAvailable()) return Promise.resolve(false);
    return idbOpen().then(function (db) {
        if (!db) return false;
        return new Promise(function (resolve) {
            try {
                var tx = db.transaction(IDB_STORE, 'readwrite');
                tx.objectStore(IDB_STORE).delete(key);
                tx.oncomplete = function () { resolve(true); };
                tx.onerror = function () { resolve(false); };
                tx.onabort = function () { resolve(false); };
            } catch (e) {
                resolve(false);
            }
        });
    }).catch(function () { return false; });
}

/* ---------------- 剪贴板（存档码导出 / 导入用） ----------------
 * 小游戏用 wx 剪贴板接口，网页先试 navigator.clipboard，
 * 不可用（老浏览器 / 无权限）时退回 execCommand / prompt。
 * Node 测试环境用内存变量，方便用例直接读写。 */

var memoryClip = '';

function domCopy(text) {
    try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', 'readonly');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        (document.body || document.documentElement).appendChild(ta);
        ta.focus();
        ta.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        if (ta.parentNode) ta.parentNode.removeChild(ta);
        return !!ok;
    } catch (e2) {
        return false;
    }
}

function copyText(text) {
    text = String(text == null ? '' : text);
    if (wxApi && wxApi.setClipboardData) {
        return new Promise(function (resolve) {
            try {
                wxApi.setClipboardData({
                    data: text,
                    success: function () { resolve(true); },
                    fail: function () { resolve(false); }
                });
            } catch (e) {
                resolve(false);
            }
        });
    }
    if (hasDom && typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text).then(function () {
            return true;
        }, function () {
            return domCopy(text);
        });
    }
    if (hasDom) return Promise.resolve(domCopy(text));
    memoryClip = text;
    return Promise.resolve(true);
}

function domPrompt() {
    try {
        return window.prompt('粘贴存档码（AQ1. 开头的一整串）') || '';
    } catch (e) {
        return '';
    }
}

function readText() {
    if (wxApi && wxApi.getClipboardData) {
        return new Promise(function (resolve) {
            try {
                wxApi.getClipboardData({
                    success: function (res) { resolve((res && res.data) || ''); },
                    fail: function () { resolve(''); }
                });
            } catch (e) {
                resolve('');
            }
        });
    }
    if (hasDom) {
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) {
            return navigator.clipboard.readText().then(function (t) {
                return t || '';
            }, function () {
                return domPrompt();
            });
        }
        return Promise.resolve(domPrompt());
    }
    return Promise.resolve(memoryClip || '');
}

/* ---------------- 时间 ---------------- */

/* 游戏内时间统一用毫秒时间戳，便于离线和跨设备校验 */
function now() {
    return Date.now();
}

/* ---------------- 帧循环 / 生命周期 / 触摸 ---------------- */

function raf(cb) {
    if (typeof requestAnimationFrame === 'function') {
        return requestAnimationFrame(cb);
    }
    return setTimeout(function () {
        cb(Date.now());
    }, 16);
}

function onShow(cb) {
    if (wxApi && wxApi.onShow) {
        wxApi.onShow(cb);
        return;
    }
    /* 网页版：切回标签页等于小游戏的 onShow。
     * 少了这一条，网页版永远不结算离线成长。 */
    if (hasDom) {
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) cb();
        });
    }
}

function onHide(cb) {
    if (wxApi && wxApi.onHide) {
        wxApi.onHide(cb);
        return;
    }
    if (hasDom) {
        var run = function () { cb(); };
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) run();
        });
        /* 手机关标签页 / 切到别的 App 时 pagehide 更可靠 */
        window.addEventListener('pagehide', run);
    }
}

/* 把屏幕坐标换成 canvas 的逻辑坐标。
 * 网页版容器可能被 CSS 缩放过（桌面），clientX 是屏幕像素，
 * 不能直接当逻辑坐标用 —— 否则屏幕上点在按钮中间，逻辑层收到的是偏的。
 */
function toLogical(e) {
    var st = stage();
    var lw = st ? st.w : window.innerWidth;
    var lh = st ? st.h : window.innerHeight;

    var t = e && e.target;
    var r = (t && t.getBoundingClientRect) ? t.getBoundingClientRect() : null;
    if (!r || !(r.width > 0) || !(r.height > 0)) return { x: e.clientX, y: e.clientY };

    return {
        x: (e.clientX - r.left) * lw / r.width,
        y: (e.clientY - r.top) * lh / r.height
    };
}

/* ---------------- 触摸：按下 / 移动 / 抬起 ----------------
 * 缩放需要拖动和多指捏合，所以不能只在 pointerdown 里做全部交互。
 * 浏览器侧自己维护一张「当前按下的指针」表：Pointer Events 下
 * 每个 pointer 只上报自己，不合并成 touches 数组，得在这里拼出来；
 * 旧 iOS 没有 Pointer Events，退回 touchstart/move/end。 */
var activePointers = {};

function allPointerPoints() {
    var out = [];
    for (var id in activePointers) {
        var p = activePointers[id];
        var q = toLogical({ clientX: p.clientX, clientY: p.clientY, target: p.target });
        /* 维持和 wx.onTouchStart 相同的字段形状，交互层只读 clientX/clientY */
        out.push({ clientX: q.x, clientY: q.y });
    }
    return out;
}

function emitTouch(cb, touches, changed) {
    cb({ touches: touches || [], changedTouches: changed || touches || [] });
}

function bindDomTouch(cb, kind) {
    if (!hasDom) return;
    var evs = kind === 'start' ? ['pointerdown']
        : kind === 'move' ? ['pointermove']
            : ['pointerup', 'pointercancel'];

    if (window.PointerEvent) {
        for (var i = 0; i < evs.length; i++) {
            (function (name) {
                document.addEventListener(name, function (e) {
                    if (e.cancelable) e.preventDefault();
                    var id = e.pointerId == null ? 0 : e.pointerId;
                    if (name === 'pointerup' || name === 'pointercancel') {
                        var q = toLogical({ clientX: e.clientX, clientY: e.clientY, target: e.target });
                        var changed = [{ clientX: q.x, clientY: q.y }];
                        delete activePointers[id];
                        emitTouch(cb, allPointerPoints(), changed);
                        return;
                    }
                    activePointers[id] = {
                        clientX: e.clientX, clientY: e.clientY, target: e.target
                    };
                    emitTouch(cb, allPointerPoints());
                }, { passive: false });
            })(evs[i]);
        }
        return;
    }

    var names = kind === 'start' ? ['touchstart']
        : kind === 'move' ? ['touchmove']
            : ['touchend', 'touchcancel'];
    for (var k = 0; k < names.length; k++) {
        (function (name) {
            document.addEventListener(name, function (e) {
                if (e.cancelable) e.preventDefault();
                var src = (name === 'touchend' || name === 'touchcancel')
                    ? e.changedTouches : e.touches;
                var pts = [];
                for (var j = 0; src && j < src.length; j++) {
                    var q = toLogical({
                        clientX: src[j].clientX, clientY: src[j].clientY, target: e.target
                    });
                    pts.push({ clientX: q.x, clientY: q.y });
                }
                emitTouch(cb, pts);
            }, { passive: false });
        })(names[k]);
    }
}

function onTouchStart(cb) {
    if (wxApi && wxApi.onTouchStart) {
        wxApi.onTouchStart(cb);
        return;
    }
    bindDomTouch(cb, 'start');
}

function onTouchMove(cb) {
    if (wxApi && wxApi.onTouchMove) {
        wxApi.onTouchMove(cb);
        return;
    }
    bindDomTouch(cb, 'move');
}

function onTouchEnd(cb) {
    if (wxApi && wxApi.onTouchEnd) {
        wxApi.onTouchEnd(cb);
        return;
    }
    bindDomTouch(cb, 'end');
}

/* ---------------- 字体 ----------------
 * 网页版由 web-shell.html 的 @font-face 提供 "RHR Rounded"；
 * 小游戏没有 CSS，只能 wx.loadFont 加载包内的圆体子集 ttf。
 * 加载失败时退回系统黑体，不会影响启动。 */
var FALLBACK_FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
var loadedFont = null;

if (wxApi && wxApi.loadFont) {
    try {
        loadedFont = wxApi.loadFont('assets/RHR-Regular.ttf');
    } catch (eFont) {
        loadedFont = null;
    }
}

function fontFamily() {
    return loadedFont
        ? '"' + loadedFont + '", ' + FALLBACK_FONT
        : '"RHR Rounded", ' + FALLBACK_FONT;
}

module.exports = {
    viewport: viewport,
    createCanvas: createCanvas,
    createImage: createImage,
    createOffscreenCanvas: createOffscreenCanvas,
    fontFamily: fontFamily,
    getStorage: getStorage,
    setStorage: setStorage,
    removeStorage: removeStorage,
    idbAvailable: idbAvailable,
    idbSet: idbSet,
    idbGet: idbGet,
    idbRemove: idbRemove,
    copyText: copyText,
    readText: readText,
    now: now,
    raf: raf,
    onShow: onShow,
    onHide: onHide,
    onTouchStart: onTouchStart,
    onTouchMove: onTouchMove,
    onTouchEnd: onTouchEnd,
    isWeapp: !!wxApi,
    hasDom: hasDom
};
