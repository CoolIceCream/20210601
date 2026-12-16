/* ============================================================
 * game.js · 小游戏入口（只做装配，不写业务）
 *
 * 目录约定：
 *   config/   纯数值，策划改这里
 *   core/     纯逻辑，不碰 canvas / wx，可单独跑测试
 *   render/   绘制，只读 state
 *   ui/       布局、触摸、界面状态、调试面板
 *   platform  环境适配（wx / 浏览器 / Node）
 *
 * 启动与主循环都包了 try/catch（ui/diag.js）：
 * 真机出错时不再是一片沉默的背景，异常会直接画在屏幕顶部。
 * ============================================================ */

var platform = require('./platform.js');
var cfg = require('./config/index.js');

/* 必须先引 canvas：它在模块加载时创建画布并确定视口 */
var screen = require('./render/canvas.js');

var stateModule = require('./core/state.js');
var save = require('./core/save.js');
var offline = require('./core/offline.js');
var sim = require('./core/sim.js');
var cloudsave = require('./core/cloudsave.js');

var session = require('./ui/session.js');
var touch = require('./ui/touch.js');
var view = require('./ui/view.js');
var renderer = require('./render/index.js');
var diag = require('./ui/diag.js');

var vp = screen.viewport;

diag.install();

/* ---------------- 启动：读档 / 结算离线 / 摆鱼 ---------------- */

/* 从备份找回进度的提示多留一会儿，别一闪就没了 */
function notifyRecovered() {
    session.toast = { text: '已从本地备份恢复存档', t: 3.0 };
}

/* 启动时有没有读到存档：没有的话，网页版稍后还会去 IndexedDB 镜像里找一次 */
var bootHadSave = false;

function bootState() {
    var loaded = save.load();
    var state;

    if (loaded) {
        bootHadSave = true;
        state = loaded.state;
        /* 旧档迁移成功后立刻回写，避免每次启动都再迁一遍；
         * 从本地备份恢复时也立即回写，把主键补回来 */
        if (loaded.source !== 'current') save.save(state);
        if (loaded.source === 'backup') notifyRecovered();
    } else {
        state = stateModule.bootstrapFresh();
    }

    sim.ensurePlacement(state, vp);
    sim.seedBubbles(state, vp, 14 * screen.WORLD_SCREENS);
    return state;
}

/* 离线结算：启动时算一次「鱼长大了多少」 */
function settleOffline(state) {
    var r = offline.settle(state, platform.now());
    if (r && (r.grown > 0 || r.eaten > 0)) {
        session.modal = {
            type: 'offline',
            seconds: r.seconds,
            rawSeconds: r.rawSeconds,
            grown: r.grown,
            adult: r.adult,
            eaten: r.eaten,
            total: r.total,
            gain: r.gain,
            after: r.after,
            capped: r.capped,
            capHours: r.capHours
        };
    }
    return r;
}

var env = null;

/* 换 state 之后的公共善后：重排鱼位、清浮层、重建渲染、立刻落盘 */
function applyState(next) {
    env.state = next;
    sim.ensurePlacement(env.state, vp);
    sim.seedBubbles(env.state, vp, 10);
    session.sheetOpen = false;
    session.sheetTab = 0;
    session.modal = null;
    session.sysOpen = false;
    session.sysArmed = 0;
    session.cloudOpen = false;
    session.codeOpen = false;
    session.codeMsg = '';
    session.bagSels = [];
    session.bagMode = false;
    session.sports = null;
    session.pondGame = null;
    session.word = null;
    view.reset();
    renderer.init(env.state);
    env.saveNow();
}

/* ---------------- 主循环状态 ---------------- */

var lastStamp = 0;
var fpsAcc = 0;
var fpsFrames = 0;

function start() {
    var state = null;

    diag.guard('boot', function () { state = bootState(); });
    if (!state) {
        /* 存档读坏了：退回全新开局，别让玩家卡在启动 */
        diag.guard('boot:fresh', function () { state = stateModule.bootstrapFresh(); });
    }
    if (!state) {
        /* 连初始状态都造不出来，把异常画出来就停手，避免无限报错 */
        diag.state.forceShow = true;
        diag.draw(screen.ctx, env && env.state, session);
        return;
    }

    env = {
        state: state,
        session: session,
        viewport: vp,
        sim: sim,
        saveNow: function () {
            env.state.lastSeenAt = platform.now();
            save.save(env.state);
            /* 云存档自己按 autoPushSeconds 节流；没登录时这里立刻返回 */
            diag.guard('cloudpush', function () { cloudsave.autoPush(env.state); }, false);
        },
        /* 云端存档接管：换 state 后必须重排鱼位、重建设置，再立刻落盘一次 */
        applyCloud: function (next) {
            applyState(next);
        },
        /* 存档码导入：和云端接管走同一套善后 */
        applyLocal: function (next) {
            applyState(next);
        },
        clearSave: function () {
            save.clear();
            /* 清档只清本机：顺手退出云存档登录，免得下一帧自动上传把云端也盖掉。
             * 云端那份要玩家自己登录后再决定是载入还是覆盖。 */
            diag.guard('cloudsignout', function () { cloudsave.signOut(); }, false);
            env.state = stateModule.bootstrapFresh();
            sim.ensurePlacement(env.state, vp);
            sim.seedBubbles(env.state, vp, 10 * screen.WORLD_SCREENS);
            session.sheetOpen = false;
            session.modal = null;
            session.sports = null;
            session.pondGame = null;
            session.word = null;
            session.codeOpen = false;
            session.codeMsg = '';
            session.debug.open = false;
            view.reset();
            renderer.init(env.state);
            env.saveNow();
            session.showToast('已重置');
        }
    };

    diag.guard('offline', function () { settleOffline(env.state); });
    diag.guard('init', function () { renderer.init(env.state); });

    /* 浏览器截图壳用：暴露环境句柄，小游戏里没有 window 不受影响 */
    if (typeof window !== 'undefined') window.__gameEnv = env;

    if (cfg.debug.startOpen) session.debug.open = true;

    diag.guard('touch', function () { touch.attach(env); });

    platform.onHide(function () {
        env.saveNow();
    });

    platform.onShow(function () {
        lastStamp = 0;
        diag.guard('offline', function () { settleOffline(env.state); });
    });

    platform.raf(loop);

    /* 网页版本地存档兜底：同步读档（主键 + 备份键）都没有，再去 IndexedDB 镜像里找。
     * 只在启动后 6 秒内、玩家还没产生新存档时才接管，避免覆盖刚玩出来的进度。 */
    if (!bootHadSave) {
        diag.guard('localrestore', function () {
            var fresh = env.state;
            var savedAtBoot = save.meta.at;
            save.loadFromBackup().then(function (res) {
                if (!res || !res.state) return;
                if (env.state !== fresh || save.meta.at !== savedAtBoot) return;
                applyState(res.state);
                notifyRecovered();
                if (typeof window !== 'undefined') window.__localRestore = 'idb';
            }).catch(function () { /* 读不到就按新档继续 */ });
        }, false);
    }

    /* 云存档：网页版才有；内部异步恢复微信登录态，不挡启动 */
    diag.guard('cloud', function () { cloudsave.init(); }, false);
}

function loop(ts) {
    platform.raf(loop);
    diag.state.frames += 1;

    if (!lastStamp) {
        lastStamp = ts;
        diag.draw(screen.ctx, env && env.state, session);
        return;
    }

    var dt = (ts - lastStamp) / 1000;
    lastStamp = ts;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;

    /* 逻辑推进（与渲染无关，见 tools/headless-test.js） */
    var needSave = diag.guard('sim', function () {
        return sim.step(env.state, dt, vp);
    }, false);

    /* 界面动画 + 绘制 */
    diag.guard('hold', function () { touch.step(env, dt); });
    diag.guard('session', function () { renderer.stepSession(session, dt); });
    renderer.draw(env.state, session, dt);

    if (needSave) diag.guard('save', function () { env.saveNow(); });

    fpsAcc += dt;
    fpsFrames += 1;
    if (fpsAcc >= 0.5) {
        session.fps = fpsFrames / fpsAcc;
        fpsAcc = 0;
        fpsFrames = 0;
    }
}

start();
