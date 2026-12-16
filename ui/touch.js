/* ============================================================
 * ui/touch.js · 触摸分发
 *
 * 优先级：弹窗 / 系统层 > 调试面板 > 面板 > 底栏五入口 > 点鱼 > 撒食。
 * 只做路由，具体动作调 core/sim.js。
 * ============================================================ */

var C = require('../render/canvas.js');
var U = require('../render/util.js');
var L = require('./layout.js');
var modalRender = require('../render/modal.js');
var chestRender = require('../render/chest.js');
var sellRender = require('../render/sell.js');
var sheetRender = require('../render/sheet.js');
var debugPanel = require('./debug-panel.js');
var shop = require('../core/shop.js');
var pondCore = require('../core/pond.js');
var pondGameCore = require('../core/pondgame.js');
var sportsCore = require('../core/sports.js');
var wordCore = require('../core/word.js');
var breedCore = require('../core/breed.js');
var dragonCore = require('../core/dragon.js');
var cloudsave = require('../core/cloudsave.js');
var saveMod = require('../core/save.js');
var savecode = require('../core/savecode.js');
var storage = require('../core/storage.js');
var fishLib = require('../core/fish.js');
var wallet = require('../core/wallet.js');
var platform = require('../platform.js');
var cfg = require('../config/index.js');
var view = require('./view.js');

/* ---- 长按连买（M10）----
 * 只在「商店 → 鱼饵」那一个购买键上生效：
 * 按住 320ms 开始，之后每 110ms 买一个，钱不够自动停。
 * 长按触发过就不再走普通点击，避免抬手时又多买一个。 */
var HOLD_MS = 320;
var HOLD_REPEAT_MS = 110;
var hold = null;   /* { x, y, at, last, active, fired } */

/* 当前页签下鱼饵购买键的矩形；不在商店/买不起/已满时返回 null */
function baitBuyRect(session, state) {
    if (!session.sheetOpen || session.sheetTab !== 0) return null;
    var list = shop.list(state);
    for (var i = 0; i < list.length; i++) {
        if (list[i].item.id !== 'bait') continue;
        if (list[i].disabled) return null;
        return L.buyRect(i, session.sheetEase);
    }
    return null;
}

function buyBaitOnce(env) {
    env.state.view.vp = C.viewport;
    var r = env.sim.buy(env.state, 'bait');
    if (!r.ok) {
        if (r.reason === 'poor') env.session.showToast('鱼币不够，停止购买');
        return false;
    }
    return true;
}

/**
 * 按下：只有落在鱼饵购买键上才进入长按待命状态。
 * 手势层和测试都走这里，保证测的是同一条路。
 *
 * 小鱼运动会跳高阶段：按住屏幕任意位置（关闭键除外）= 开始蓄力。
 */
function press(x, y, env) {
    var pg = env && env.session && env.session.pondGame;
    if (pg && pg.open) {
        hold = null;
        return;
    }

    var wd = env && env.session && env.session.word;
    if (wd && wd.open) {
        hold = null;
        return;
    }

    var sp = env && env.session && env.session.sports;
    if (sp && sp.open) {
        hold = null;
        if (sp.phase === 'jump' && sp.meet && !U.inRect(x, y, L.sportsCloseRect())) {
            sportsCore.jumpPress(sp.meet.events.jump);
        }
        return;
    }

    var br = baitBuyRect(env.session, env.state);
    hold = (br && U.inRect(x, y, br))
        ? { ox: x, oy: y, x: x, y: y, at: platform.now(), last: 0, active: false, fired: false }
        : null;
}

/**
 * 抬手：返回 true 表示这次长按已经连买过（或跳高松手起跳了），
 * 调用方应吞掉本次点击，避免又多买一个 / 又被当成普通点击。
 */
function release(env) {
    var pg = env && env.session && env.session.pondGame;
    if (pg && pg.open) {
        hold = null;
        return false;
    }

    var wd = env && env.session && env.session.word;
    if (wd && wd.open) {
        hold = null;
        return false;
    }

    var sp = env && env.session && env.session.sports;
    if (sp && sp.open) {
        hold = null;
        if (sp.phase === 'jump' && sp.meet) {
            var ev = sp.meet.events.jump;
            if (ev && ev.holding) {
                sportsCore.jumpRelease(ev);
                return true;
            }
        }
        return false;
    }

    var fired = !!(hold && hold.fired);
    hold = null;
    return fired;
}

/* 每帧由 boot.js 的主循环调用，负责长按的计时与连发 */
function step(env, dt) {
    /* 小鱼运动会：动作阶段的实时步进（竞速/跳高/搏斗） */
    if (env.session && env.session.sports && env.session.sports.open) {
        sportsTick(env, dt);
        return;
    }
    /* 抛竿钓鱼：鱼游动、竿子落水、倒计时（0.32.0） */
    if (env.session && env.session.pondGame && env.session.pondGame.open) {
        pondGameTick(env, dt);
        return;
    }
    /* 词牌阵：发牌滑入与结算弹入动画（1.1.0） */
    if (env.session && env.session.word && env.session.word.open) {
        wordTick(env, dt);
        return;
    }
    if (!hold) return;

    var session = env.session;
    var state = env.state;
    var r = baitBuyRect(session, state);
    if (!r || !U.inRect(hold.x, hold.y, r)) { hold = null; return; }

    var now = platform.now();
    if (!hold.active) {
        if (now - hold.at < HOLD_MS) return;
        hold.active = true;
        hold.fired = true;
        hold.last = now;
        if (!buyBaitOnce(env)) { hold = null; return; }
        session.showToast('连续购买中 · 鱼饵 ×' + state.bag.bait);
        return;
    }

    if (now - hold.last >= HOLD_REPEAT_MS) {
        hold.last = now;
        if (!buyBaitOnce(env)) { hold = null; }
    }
}

/* 点到了哪条鱼：命中半径比视觉尺寸小一圈，避免点水面撒食时误选 */
function pickFish(state, x, y) {
    var act = state.activeTank || 0;
    var best = null;
    var bestD = 0;
    for (var i = 0; i < state.fish.length; i++) {
        var f = state.fish[i];
        if ((f.tank || 0) !== act) continue;
        var s = fishLib.sizeOf(f);
        var dx = x - f.x;
        var dy = y - f.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        /* 命中半径比视觉尺寸小一圈，避免点水面撒食时误选；
         * 鱼整体缩小一号后把系数从 0.62 提到 0.72，
         * 手指的实际可点面积基本保持不变。 */
        if (d > s * 0.72) continue;
        if (!best || d < bestD) {
            best = f;
            bestD = d;
        }
    }
    return best;
}

/* 信息卡上的「捞出」：把鱼从缸里搬到仓库，鱼位立刻空出来 */
function doDump(env, fishId) {
    var r = pondCore.dumpToBag(env.state, fishId);
    if (!r.ok) {
        env.session.showToast('这条鱼已经不在了');
        return;
    }
    env.session.showToast('捞出 ' + r.name + ' · 已放进仓库');
}

/* 鱼缸右上角「一键捕捞」：当前缸的成鱼一次全捞进仓库（不卖鱼、不动鱼币） */
function doHarvestAdults(env) {
    var r = pondCore.dumpAdultsToBag(env.state);
    if (!r.ok) {
        env.session.showToast('缸里还没有成鱼 · 养到 100% 再来');
        return;
    }
    env.session.showToast('捕捞 ' + r.count + ' 条成鱼 · 已放进仓库');
    if (env.saveNow) env.saveNow();
}

/* 信息卡上的「吞噬」：吃掉一条同族金鲤鱼，升一阶 */
function doDevour(env, fishId) {
    var r = dragonCore.devour(env.state, fishId);
    if (!r.ok) {
        if (r.reason === 'no_prey') env.session.showToast('缸里和仓库都没有同族金鲤');
        else if (r.reason === 'max') env.session.showToast('已经是真龙了');
        else env.session.showToast('这条鱼还不能进化');
        return;
    }
    if (r.becameDragon) env.session.showToast('吞噬 ' + r.preyName + ' · 化龙！');
    else env.session.showToast('吞噬 ' + r.preyName + ' · 进化到 ' + r.stage);
}

/**
 * 点鱼：选中并弹出信息卡。
 * 返回 true 表示这次点击已经被消费掉，点空白处返回 false 让撒食继续。
 *
 * 优先级：
 *   信息卡按钮（屏幕坐标） > 信息卡空白 > 鱼（缸内坐标） > 水面
 * 卡在屏幕坐标、鱼在缸内坐标，所以卡片判定不做 toWorld。
 */
function handleFish(x, y, env) {
    var state = env.state;

    /* 底部那五枚悬浮按钮不是水面，先整体放行。
     * 少了这一段会出一个很隐蔽的 bug：点按钮时既没点中鱼，
     * 下面的「点空白 = 取消选中」就把选中状态清掉了。
     * 命中区永远从 ui/layout.js 取，别在这里手抄坐标。 */
    if (L.inDock(x, y)) {
        return false;
    }

    var sel = sellRender.selectedOf(state);

    /* 信息卡：先按钮，再整块卡。
     * 点在卡上（哪怕是没字的地方）都不该撒食、也不该清选中 ——
     * 否则「去点捞出」的路上先点空了一次，卡就没了。 */
    var info = sellRender.cardHitOf(state);
    if (info) {
        for (var i = 0; i < info.buttons.length; i++) {
            var btn = info.buttons[i];
            if (!btn.enabled) continue;
            if (!U.inRect(x, y, btn.rect)) continue;
            if (btn.key === 'dump') doDump(env, info.fishId);
            else if (btn.key === 'devour') doDevour(env, info.fishId);
            return true;
        }
        if (U.inRect(x, y, info.rect)) return true;
    }

    /* 命中要先把屏幕坐标换回鱼缸坐标：放大后鱼在屏幕上挪了位置，
     * 但它的 x/y 仍然是原始缸内坐标。 */
    var w = view.toWorld(x, y);
    var hit = pickFish(state, w.x, w.y);
    if (hit) {
        /* 再点同一条 = 取消选中（连卡一起收起来） */
        state.view.selFish = state.view.selFish === hit.id ? '' : hit.id;
        return true;
    }

    /* 点水面空白：取消选中，并让撒食继续 */
    if (sel) state.view.selFish = '';
    return false;
}

function handleSheet(x, y, env) {
    var session = env.session;
    var state = env.state;
    var ease = session.sheetEase;

    /* 图鉴详情浮层：吞掉面板内的一切点击，直到关闭 */
    if (session.codexDetail != null) {
        var d = L.codexDetailRect(ease);
        if (U.inRect(x, y, L.codexDetailClose(d))) {
            session.codexDetail = null;
            return;
        }
        /* 点卡片外面也关掉；点卡片本体什么都不做 */
        if (!U.inRect(x, y, d)) session.codexDetail = null;
        return;
    }

    if (U.inRect(x, y, L.closeRect(ease))) {
        session.sheetOpen = false;
        return;
    }

    if (y < L.sheetTop(ease)) {
        session.sheetOpen = false;
        return;
    }

    /* 切换页签：商店 / 鱼苗 / 图鉴 / 鱼塘 / 仓库 */
    for (var t = 0; t < 5; t++) {
        if (U.inRect(x, y, L.tabRect(t, ease))) {
            session.sheetTab = t;
            session.codexDetail = null;
            /* 换页 / 换子页都清空选择：鱼的 id 和道具 key 不能混着用 */
            session.bagSels = [];
            session.bagMode = false;
            return;
        }
    }

    /* 鱼塘页：抛竿 / 运动会 / 词牌阵入口 */
    if (session.sheetTab === 3) {
        if (U.inRect(x, y, L.pondSportRect(ease))) {
            openSports(env);
            return;
        }
        if (U.inRect(x, y, L.pondWordRect(ease))) {
            openWord(env);
            return;
        }
        if (U.inRect(x, y, L.pondCastRect(ease))) {
            /* 0.32.0 抛竿钓鱼：鱼饵 ≥20 且鱼篓没满才能下场（点按钮本身不扣饵） */
            openPondGame(env);
            return;
        }
        return;
    }

    /* 仓库页：子页签 → 内容。繁育入口钉在子页签行右边，两页都能点 */
    if (session.sheetTab === 4) {
        for (var bt = 0; bt < 2; bt++) {
            if (!U.inRect(x, y, L.bagTabRect(bt, ease))) continue;
            session.bagTab = bt;
            session.bagSels = [];
            session.bagMode = false;
            return;
        }

        if (U.inRect(x, y, L.bagBreedRect(ease))) {
            openBreed(env);
            return;
        }

        handleBag(x, y, env);
        return;
    }

    /* 图鉴页：点任意格子看详情 */
    if (session.sheetTab === 2) {
        var entries = require('../core/codex.js').list(state);
        for (var c = 0; c < entries.length; c++) {
            if (U.inRect(x, y, L.codexRect(c, ease))) {
                session.codexDetail = c;
                return;
            }
        }
        return;
    }

    /* 鱼苗页：只卖三档品质，整张卡片都算买（点哪都是抽） */
    if (session.sheetTab === 1) {
        var eggs = shop.eggList(state);
        for (var i = 0; i < eggs.length; i++) {
            if (!U.inRect(x, y, L.eggRect(i, ease))) continue;
            var st = eggs[i];
            if (st.locked) {
                session.showToast('再养 ' + Math.max(1, st.need - state.fish.length) + ' 条鱼解锁');
                return;
            }
            state.view.vp = C.viewport;
            var re = env.sim.buyEgg(state, st.rarity);
            if (!re.ok) {
                if (re.reason === 'poor') session.showToast('鱼币不够');
                else if (re.reason === 'full') session.showToast('鱼位满了，去升仓库扩位');
            } else {
                /* 抽到了：先把相机移到新鱼所在的那一段，再弹开宝箱演出 */
                var nf = state.fish.length ? state.fish[state.fish.length - 1] : null;
                if (nf) view.focusOn(nf.x);
                session.chest = chestRender.start(st.rarity, re.species.id, re.species.name);
            }
            return;
        }
        return;
    }

    /* 道具页：只在价格按钮上响应，避免误触整行 */
    var list = shop.list(state);
    for (var j = 0; j < list.length; j++) {
        if (!U.inRect(x, y, L.buyRect(j, ease))) continue;

        state.view.vp = C.viewport;
        var r = env.sim.buy(state, list[j].item.id);
        if (!r.ok) {
            if (r.reason === 'poor') session.showToast('鱼币不够');
            else if (r.reason === 'maxed') session.showToast('已经是最高等级');
            else if (r.reason === 'owned') session.showToast('已经拥有了');
            else if (r.reason === 'full') session.showToast('鱼位满了，去升仓库扩位');
        }
        return;
    }
}

/* ---------------- 仓库（M15：网格 + 详情卡） ----------------
 * 交互只有三步：
 *   1. 点格子选中（单选模式点第二条会换过去；批量模式是加选）
 *   2. 详情卡上出现该物品的操作按钮
 *   3. 点按钮执行
 * 命中区、格子顺序、按钮文案全部从 render/sheet.js 那把「唯一真相」取，
 * 不在这一层重抄一遍坐标或文案。
 */

/* 执行详情卡上的按钮 */
function runBagAction(env, key) {
    var session = env.session;
    var state = env.state;

    if (key === 'breed') {
        openBreed(env);
        return;
    }

    /* 仓库鱼苗与孵化栏已在 0.25.0 去掉：育鱼只走「配种 → 鱼苗直接进鱼篓」 */

    if (key === 'break') {
        var br = pondCore.breakOyster(state);
        if (!br.ok) session.showToast('没有珍珠贝');
        else session.showToast(br.pearl ? '开出珍珠！' : '空壳，什么也没有');
        return;
    }

    if (key === 'sellPearl') {
        var pr = pondCore.sellPearl(state);
        if (!pr.ok) session.showToast('没有珍珠');
        else session.showToast('珍珠卖出 +' + wallet.format(pr.price));
        return;
    }

    if (key === 'shop') {
        session.sheetTab = 0;
        session.bagSels = [];
        return;
    }

    if (key === 'tank') {
        var id = session.bagSels[0];
        var mv = pondCore.moveToTank(state, id);
        if (!mv.ok) session.showToast('鱼缸满了，先清出鱼位');
        else {
            session.bagSels = [];
            /* 新放进缸的鱼可能在屏幕外的水域，镜头跟过去 */
            if (state.fish.length) view.focusOn(state.fish[state.fish.length - 1].x);
            session.showToast('放进鱼缸 · 点鱼可查看');
        }
        return;
    }

    if (key === 'sell') {
        var sid = session.bagSels[0];
        var sc = pondCore.sellCaught(state, sid);
        session.bagSels = [];
        if (!sc.ok) session.showToast('这条鱼已经不在了');
        else session.showToast('卖掉 +' + wallet.format(sc.price));
        return;
    }

    if (key === 'tankMany') {
        var mm = pondCore.moveManyToTank(state, session.bagSels);
        if (!mm.ok) {
            session.showToast('鱼缸满了，先清出鱼位');
        } else if (mm.full > 0) {
            session.bagSels = [];
            session.showToast('放入 ' + mm.moved + ' 条 · 鱼缸满，剩 ' + mm.full + ' 条在仓库');
        } else {
            session.bagSels = [];
            session.showToast('放入鱼缸 ' + mm.moved + ' 条');
        }
        return;
    }

    if (key === 'sellMany') {
        var ms = pondCore.sellManyCaught(state, session.bagSels);
        session.bagSels = [];
        if (!ms.ok) session.showToast('这些鱼已经不在了');
        else session.showToast('卖掉 ' + ms.count + ' 条 +' + wallet.format(ms.total));
    }
}

/* 仓库整页的点击分发 */
function handleBag(x, y, env) {
    var session = env.session;
    var state = env.state;
    var ease = session.sheetEase;
    if (!session.bagSels) session.bagSels = [];

    /* 繁育入口：盖在这页之上的独立浮层 */
    if (U.inRect(x, y, L.bagBreedRect(ease))) {
        openBreed(env);
        return;
    }

    /* 批量开关：退出批量时把多选一起清掉，免得下次进来还挂着 */
    if (U.inRect(x, y, L.bagChipRect(0, ease))) {
        session.bagMode = !session.bagMode;
        if (!session.bagMode) session.bagSels = [];
        return;
    }

    /* 全选 / 清空 */
    if (U.inRect(x, y, L.bagChipRect(1, ease))) {
        var keys = sheetRender.bagKeysOf(state, session);
        if (!keys.length) return;
        if (session.bagSels.length >= keys.length) {
            session.bagSels = [];
        } else {
            session.bagSels = keys;
            session.bagMode = true;
        }
        return;
    }

    /* 详情卡按钮 */
    var actions = sheetRender.bagActionsOf(state, session);
    for (var a = 0; a < actions.length; a++) {
        if (!U.inRect(x, y, L.bagDetailBtnRect(a, actions.length, ease))) continue;
        if (actions[a].on) runBagAction(env, actions[a].key);
        else if (actions[a].key === 'tank' || actions[a].key === 'tankMany') {
            session.showToast('鱼缸满了，先升仓库等级');
        }
        return;
    }

    /* 点在卡片上（不是按钮）：吞掉。
     * 少了这一行，手指落在卡片空白处会穿透成「点空白」，把选中清掉。 */
    if (U.inRect(x, y, L.bagDetailRect(ease))) return;

    /* 格子：顺序与渲染完全一致 */
    var cells = sheetRender.bagCellsOf(state, session);
    var maxShow = Math.min(L.BAG_GRID_CAP, cells.length);
    for (var i = 0; i < maxShow; i++) {
        if (!U.inRect(x, y, L.bagCellRect(i, ease))) continue;
        var c = cells[i];
        /* 空格子没得点 */
        if (c.kind === 'empty') return;

        var at = session.bagSels.indexOf(c.key);
        if (session.bagMode) {
            if (at >= 0) session.bagSels.splice(at, 1);
            else session.bagSels.push(c.key);
        } else {
            session.bagSels = at >= 0 ? [] : [c.key];
        }
        return;
    }
}

/* 系统弹层：清档 / 云存档 / 关闭 / 点外面关。
 * 清档要连点两次（第一次只是「上膛」，3 秒内有效），避免误触。 */
function handleSys(x, y, env) {
    var session = env.session;

    if (U.inRect(x, y, L.sysBtnRect(1)) || !U.inRect(x, y, L.sysCardRect())) {
        session.sysOpen = false;
        session.sysArmed = 0;
        return;
    }

    if (U.inRect(x, y, L.sysCloudRect())) {
        if (!cloudsave.available()) {
            session.showToast('当前环境不支持云存档');
            return;
        }
        session.cloudOpen = true;
        cloudsave.init();
        return;
    }

    if (U.inRect(x, y, L.sysCodeRect())) {
        openCode(env);
        return;
    }

    if (U.inRect(x, y, L.sysBtnRect(0))) {
        if (session.sysArmed > 0) {
            session.sysOpen = false;
            session.sysArmed = 0;
            env.clearSave();
            return;
        }
        session.sysArmed = 3;
        session.showToast('再点一次「确认清档」');
    }
}

/* ---------------- 云存档浮层 ---------------- */

function handleCloud(x, y, env) {
    var session = env.session;
    var st = cloudsave.status;

    if (U.inRect(x, y, L.cloudBtnRect(2)) || !U.inRect(x, y, L.cloudCardRect())) {
        session.cloudOpen = false;
        return;
    }

    /* 请求在路上时按钮全部失效，避免连点压出两次 upsert */
    if (st.busy) return;

    if (U.inRect(x, y, L.cloudBtnRect(0))) {
        if (!st.user) {
            cloudsave.init();
            if (!cloudsave.canScanLogin()) {
                /* 手机端不跳授权页：面板里同时给持久提示，这里只补一句 toast */
                st.error = '请到电脑浏览器打开本页，再用微信扫码登录';
                session.showToast('请到电脑浏览器打开本页扫码登录');
                return;
            }
            cloudsave.signIn();
            return;
        }
        cloudsave.push(env.state).then(function (ok) {
            session.showToast(ok ? '已上传到云端' : (st.error || '上传失败'));
        });
        return;
    }

    if (U.inRect(x, y, L.cloudBtnRect(1))) {
        if (!st.user) return;

        if (st.pending) {
            var next = cloudsave.adopt(st.pending);
            if (!next) {
                session.showToast(st.error || '云端存档读不出来');
                return;
            }
            if (env.applyCloud) env.applyCloud(next);
            session.cloudOpen = false;
            session.showToast('已载入云端存档');
            return;
        }

        cloudsave.pull().then(function (got) {
            session.showToast(got ? '云端存档已刷新' : '云端还没有存档');
        });
    }
}

/* ---------------- 存档码浮层（1.2.2） ----------------
 * 导出：把当前存档编码成一串文本放进剪贴板；
 * 导入：从剪贴板读码 → 校验 → save.adopt() 解析迁移 → 整份替换本机存档。 */

function openCode(env) {
    var session = env.session;
    session.codeOpen = true;
    session.codeMsg = '';
    session.codeMsgOk = true;
    session.codeText = savecode.encode(env.state);
}

function handleCode(x, y, env) {
    var session = env.session;

    if (U.inRect(x, y, L.codeBtnRect(2)) || !U.inRect(x, y, L.codeCardRect())) {
        session.codeOpen = false;
        return;
    }

    if (U.inRect(x, y, L.codeBtnRect(0))) {
        var code = session.codeText || savecode.encode(env.state);
        session.codeText = code;
        platform.copyText(code).then(function (ok) {
            session.codeMsg = ok ? '已复制 · 去另一台设备点「粘贴存档码导入」' : '复制失败，请检查剪贴板权限';
            session.codeMsgOk = ok;
        });
        return;
    }

    if (U.inRect(x, y, L.codeBtnRect(1))) {
        platform.readText().then(function (text) {
            /* 异步回来时面板可能已经被关掉了，别把提示写到别处 */
            if (!session.codeOpen) return;
            var res = savecode.decode(text);
            if (!res.ok) {
                session.codeMsg = res.reason === 'empty' ? '剪贴板是空的，先复制存档码' : '存档码无效或复制不完整';
                session.codeMsgOk = false;
                return;
            }
            var next = saveMod.adopt(res.raw);
            if (!next) {
                session.codeMsg = '这个存档码版本不兼容，请更新游戏再导入';
                session.codeMsgOk = false;
                return;
            }
            if (env.applyLocal) env.applyLocal(next);
            else if (env.applyCloud) env.applyCloud(next);
            session.codeOpen = false;
            session.codeMsg = '';
            session.showToast('存档码导入成功');
        });
    }
}

/* ---------------- 繁育浮层 ----------------
 * 0.25.0：没有孵化栏 / 培育缸 / 弹窗选鱼。
 * 繁育卡上直接列出可繁殖的鱼，点一条鱼就按性别填进母 / 公槽。 */

/** 打开繁育：校验上次选的两条，没选就在「现在能繁育」的鱼里自动挑第一条 */
function openBreed(env) {
    var session = env.session;
    var state = env.state;

    session.breedOpen = true;

    var cands = breedCore.candidatesOf(state);
    var i;

    function valid(id, sex) {
        if (!id) return false;
        var f = breedCore.findFish(state, id);
        return !!(f && f.sex === sex && breedCore.breedableOf(f));
    }
    if (!valid(session.breedMother, 'f')) session.breedMother = '';
    if (!valid(session.breedFather, 'm')) session.breedFather = '';

    for (i = 0; i < cands.length; i++) {
        var it = cands[i];
        if (!it.eligible) continue;
        if (!session.breedMother && it.fish.sex === 'f') session.breedMother = it.fish.id;
        if (!session.breedFather && it.fish.sex === 'm') session.breedFather = it.fish.id;
    }
}

function handleBreed(x, y, env) {
    var session = env.session;
    var state = env.state;

    /* 关闭 */
    if (U.inRect(x, y, L.breedCloseRect())) {
        session.breedOpen = false;
        return;
    }

    /* 亲本槽只是展示位：点它不再弹选鱼窗，下方列表直接选 */
    if (U.inRect(x, y, L.breedParentRect(0)) || U.inRect(x, y, L.breedParentRect(1))) return;

    /* 开始繁育：直接产鱼苗进鱼篓 */
    if (U.inRect(x, y, L.breedGoRect())) {
        var r = breedCore.breed(state, session.breedMother, session.breedFather);
        if (!r.ok) {
            session.showToast(r.text || '还不能繁育');
        } else {
            session.showToast('繁育成功 · ' + (r.twin ? '双生 ' : '') + r.species.name + ' 鱼苗已放进仓库');
            if (env.saveNow) env.saveNow();
        }
        return;
    }

    /* 可繁殖的鱼列表：点一条合性别的鱼就填进对应亲本槽 */
    var list = breedCore.candidatesOf(state);
    var cap = L.breedListCap();
    var n = Math.min(cap, list.length);
    for (var k = 0; k < n; k++) {
        if (!U.inRect(x, y, L.breedListCellRect(k))) continue;
        var it = list[k];
        var f = it.fish;
        if (!it.eligible) {
            if (it.hungry) session.showToast('这条鱼饿了 · 先喂饱再繁育');
            else session.showToast('这条鱼还在疲劳 · ' + it.fatigue + ' 秒后可再繁育');
            return;
        }
        if (f.sex === 'f') session.breedMother = f.id;
        else session.breedFather = f.id;
        return;
    }

    /* 点卡片外面 = 关掉 */
    if (!U.inRect(x, y, L.breedCardRect())) session.breedOpen = false;
}

/* ---------------- 小鱼运动会浮层 ----------------
 * 五个阶段：
 *   lineup                  选鱼 + 给三项各指派一条
 *   race / jump / grapple   比赛进行中：连点冲刺 / 按住蓄力松手 / 连点拔河
 *   eventEnd                单项名次卡 → 下一项
 *   meetEnd                 总成绩 + 奖励
 * 逻辑全在 core/sports.js，渲染在 render/sports.js；这里只做路由、
 * 实时步进（sportsTick，由主循环调）和结算落盘。 */

var SPEVENTS = cfg.sports.events;

/** 打开运动会浮层：从鱼塘按钮进来，总是先到报名页 */
function openSports(env) {
    var state = env.state;
    sportsCore.ensureDay(state, Date.now());
    env.session.sports = {
        open: true,
        phase: 'lineup',
        eventIdx: 0,
        page: 0,
        pick: { race: '', jump: '', grapple: '' },
        meet: null,
        idx: 0,
        endWait: 0
    };
}

/** 当前阶段对应的比赛事件对象（race / jump / grapple） */
function sportsEvOf(sp) {
    if (!sp || !sp.meet || !sp.phase) return null;
    return sp.meet.events[sp.phase] || null;
}

/** 总成绩页「再来一场」：回报名页，保留上次阵容（已不在仓库的鱼自动清掉） */
function sportsBackToLineup(env) {
    var sp = env.session.sports;
    var state = env.state;
    if (!sp) return;
    sp.meet = null;
    sp.phase = 'lineup';
    sp.idx = 0;
    sp.eventIdx = 0;
    sp.page = 0;
    sp.endWait = 0;
    for (var i = 0; i < SPEVENTS.length; i++) {
        var fid = sp.pick[SPEVENTS[i].id];
        if (fid && !sportsCore.findCaught(state, fid)) sp.pick[SPEVENTS[i].id] = '';
    }
}

/**
 * 每帧推进比赛（主循环 → step → 这里）。
 * 竞速 / 跳高 / 搏斗各自 step；分出结果后停一小会儿再切到名次卡，
 * 让玩家看清冲线 / 落地 / 夺冠的那一下。搏斗半决赛结束是 roundEnd，
 * 等玩家点「进入决赛 / 进入季军赛」，不自动跳。
 */
function sportsTick(env, dt) {
    var sp = env.session && env.session.sports;
    if (!sp || !sp.open || !sp.meet) return;
    if (sp.phase !== 'race' && sp.phase !== 'jump' && sp.phase !== 'grapple') return;
    var ev = sportsEvOf(sp);
    if (!ev) return;

    if (!ev.over) {
        if (sp.phase === 'race') sportsCore.raceStep(ev, dt);
        else if (sp.phase === 'jump') sportsCore.jumpStep(ev, dt);
        else sportsCore.grappleStep(ev, dt);

        if (!ev.over) return;
        sp.endWait = sp.phase === 'jump' ? 0.75 : 0.9;
        return;
    }
    if (sp.phase === 'grapple' && ev.phase === 'roundEnd') return;
    if (sp.endWait > 0) {
        sp.endWait -= dt;
        return;
    }
    sp.phase = 'eventEnd';
}

/** 报名页点击：项目卡切换 / 翻页 / 点鱼指派 / 自动推荐 / 开始 */
function sportsLineupTap(x, y, env) {
    var session = env.session;
    var state = env.state;
    var sp = session.sports;

    for (var k = 0; k < SPEVENTS.length; k++) {
        if (U.inRect(x, y, L.sportsEventCardRect(k))) {
            sp.eventIdx = k;
            return;
        }
    }

    var list = sportsCore.candidates(state);
    var pageCount = Math.max(1, Math.ceil(list.length / L.SP_PER_PAGE));
    if (sp.page >= pageCount) sp.page = pageCount - 1;
    if (sp.page < 0) sp.page = 0;
    if (U.inRect(x, y, L.sportsPickerPrevRect())) {
        if (sp.page > 0) sp.page -= 1;
        return;
    }
    if (U.inRect(x, y, L.sportsPickerNextRect())) {
        if (sp.page < pageCount - 1) sp.page += 1;
        return;
    }

    /* 鱼格：点空位 = 指派，点已选中的同一条 = 换下，
     * 点到已上别的项目的鱼 = 两项互换（当前项目的鱼挪过去） */
    var base = sp.page * L.SP_PER_PAGE;
    for (var i = 0; i < L.SP_PER_PAGE; i++) {
        var idx = base + i;
        if (idx >= list.length) break;
        if (!U.inRect(x, y, L.sportsPickCellRect(i))) continue;
        var fid = list[idx].id;
        var curEv = SPEVENTS[sp.eventIdx];
        var cur = sp.pick[curEv.id] || '';
        if (cur === fid) {
            sp.pick[curEv.id] = '';
            return;
        }
        var otherId = '';
        for (var e = 0; e < SPEVENTS.length; e++) {
            if (SPEVENTS[e].id !== curEv.id && sp.pick[SPEVENTS[e].id] === fid) otherId = SPEVENTS[e].id;
        }
        sp.pick[curEv.id] = fid;
        if (otherId) sp.pick[otherId] = cur;
        return;
    }

    if (U.inRect(x, y, L.sportsAutoBtnRect())) {
        var best = sportsCore.autoPick(state);
        if (!best) {
            session.showToast('仓库里至少要有 3 条鱼才能参赛');
            return;
        }
        sp.pick = best;
        session.showToast('已按三项战力自动排好阵容');
        return;
    }

    if (U.inRect(x, y, L.sportsStartBtnRect())) {
        var v = sportsCore.validateLineup(state, sp.pick);
        if (!v.ok) {
            if (v.reason === 'empty') session.showToast('三项都要选鱼才能开始');
            else if (v.reason === 'dup') session.showToast('同一条鱼不能参加两项');
            else session.showToast('有鱼已经不在仓库了，重新选一条');
            return;
        }
        if (sportsCore.attemptsLeft(state, Date.now()) <= 0) {
            session.showToast('今日次数已用完，明天再来');
            return;
        }
        var made = sportsCore.createMeet(state, sp.pick);
        if (!made.ok) {
            session.showToast('报名失败，请重新选鱼');
            return;
        }
        sportsCore.consumeAttempt(state, Date.now());
        sp.meet = made.meet;
        sp.idx = 0;
        sp.phase = 'race';
        sp.endWait = 0;
        if (env.saveNow) env.saveNow();
        return;
    }
}

/** 运动会浮层点击总入口（tap 路由到这里） */
function handleSports(x, y, env) {
    var session = env.session;
    var sp = session.sports;
    if (!sp || !sp.open) return;

    /* 右上角关闭：任意阶段都能退出（次数已在开始时扣掉） */
    if (U.inRect(x, y, L.sportsCloseRect())) {
        session.sports = null;
        return;
    }

    if (sp.phase === 'lineup') {
        sportsLineupTap(x, y, env);
        return;
    }

    if (sp.phase === 'race') {
        var rev = sp.meet && sp.meet.events.race;
        if (!rev) return;
        if (rev.over) { sp.endWait = 0; return; }
        sportsCore.raceTap(rev);
        return;
    }

    if (sp.phase === 'jump') {
        /* 按住 / 松手走 press() / release()；能走到 tap 说明不是蓄力按住，
         * 只在结果停顿时点一下直接看成绩、飞行中跳过动画 */
        var jev = sp.meet && sp.meet.events.jump;
        if (!jev) return;
        if (jev.over) { sp.endWait = 0; return; }
        if (jev.flying) jev.flyT = 999;
        return;
    }

    if (sp.phase === 'grapple') {
        var gev = sp.meet && sp.meet.events.grapple;
        if (!gev) return;
        if (gev.over) { sp.endWait = 0; return; }
        if (gev.phase === 'roundEnd') {
            if (gev.round === 'semi') sportsCore.grappleBeginNext(gev);
            return;
        }
        sportsCore.grappleTap(gev);
        return;
    }

    if (sp.phase === 'eventEnd') {
        if (!U.inRect(x, y, L.sportsEventEndBtnRect())) return;
        var me = sp.meet;
        if (!me) return;
        if (sp.idx < me.order.length - 1) {
            sp.idx += 1;
            sp.phase = me.order[sp.idx];
            sp.endWait = 0;
            if (env.saveNow) env.saveNow();
            return;
        }
        /* 三项都打完了：结算发奖（只能结一次，内部有 settled 保护） */
        var res = sportsCore.settle(env.state, me, Date.now());
        if (res && env.saveNow) env.saveNow();
        sp.phase = 'meetEnd';
        return;
    }

    if (sp.phase === 'meetEnd') {
        if (U.inRect(x, y, L.sportsMeetEndBtnRect(0))) {
            sportsBackToLineup(env);
            return;
        }
        if (U.inRect(x, y, L.sportsMeetEndBtnRect(1))) {
            session.sports = null;
        }
    }
}

function tap(x, y, env) {
    var session = env.session;
    var state = env.state;

    /* 1. 弹窗：阻塞一切，优先于调试面板 */
    if (session.modal) {
        if (U.inRect(x, y, modalRender.btnRect(session.modal))) {
            session.modal = null;
            env.saveNow();
        }
        return;
    }

    /* 1.2 开宝箱演出：盖在商店面板之上，点一下跳过 / 关掉 */
    if (session.chest) {
        chestRender.tap(session);
        return;
    }

    /* 1.45 存档码浮层：从系统弹层进来，比它高一层 */
    if (session.codeOpen) {
        handleCode(x, y, env);
        return;
    }

    /* 1.5 云存档浮层：从系统弹层进来，比它还高一层 */
    if (session.cloudOpen) {
        handleCloud(x, y, env);
        return;
    }

    /* 1.5 系统弹层：同样阻塞一切 */
    if (session.sysOpen) {
        handleSys(x, y, env);
        return;
    }

    /* 1.6 繁育浮层：盖在面板之上，进来之后先吃点击 */
    if (session.breedOpen) {
        handleBreed(x, y, env);
        return;
    }

    /* 1.6.5 抛竿钓鱼浮层：鱼饵攒够 20 个后进入的抛竿小游戏（0.32.0） */
    if (session.pondGame && session.pondGame.open) {
        handlePondGame(x, y, env);
        return;
    }

    /* 1.6.6 词牌阵浮层：从鱼塘页进入的肉鸽小玩法（1.1.0） */
    if (session.word && session.word.open) {
        handleWord(x, y, env);
        return;
    }

    /* 1.7 小鱼运动会浮层：同样盖在面板之上 */
    if (session.sports && session.sports.open) {
        handleSports(x, y, env);
        return;
    }

    /* 2. 调试面板 */
    if (debugPanel.tap(x, y, session, env)) return;

    /* 3. 连点金币胶囊开调试面板 */
    debugPanel.registerTap(x, y, session, L);

    /* 4. 缸内不再有缩放按钮：缩放靠双指、平移靠滑动，这里直接放行。
     *    （M10 删掉了原来的 +/− 命中区，玻璃整块还给鱼） */

    /* 5. 鱼缸切换：标签在顶部，商店面板挡不到，所以放在商店之前 */
    var tankN = storage.tankCountOf(state);
    var tankMax = storage.maxTanks();
    if (tankMax > 1) {
        for (var ti = 0; ti < tankMax; ti++) {
            if (!U.inRect(x, y, L.tankTabRect(ti, tankMax))) continue;
            if (ti >= tankN) {
                session.showToast('还没有这个缸 · 去商店开一个');
                return;
            }
            env.sim.setActiveTank(state, ti, C.viewport);
            /* 换缸后相机回到新缸最左端，免得停在上一个缸滑到的位置 */
            view.reset();
            return;
        }
    }

    /* 5. 商店 */
    if (session.sheetOpen || session.sheetEase > 0.05) {
        /* 开合动画的第一帧 ease 还是 0，此时 sheetTop() 等于整屏高，
         * 任何点击都会被当成「点在面板外面」而把刚打开的面板关掉。
         * 极快连点时遇到过，这里直接吞掉动画中的点击。 */
        if (session.sheetOpen && session.sheetEase < 0.05) return;
        handleSheet(x, y, env);
        return;
    }

    /* 5.5 鱼缸右上角悬浮按钮：一键捕捞成鱼 / 独立繁育入口（M17）
     *      放在点鱼和撒食之前，点按钮不会被当成点水面或误选后面的鱼。 */
    if (U.inRect(x, y, L.actBtnRect(0))) {
        doHarvestAdults(env);
        return;
    }
    if (U.inRect(x, y, L.actBtnRect(1))) {
        openBreed(env);
        return;
    }

    /* 6. 点鱼：选中并弹出信息卡（捞出 / 吞噬都在卡上） */
    if (handleFish(x, y, env)) return;

    /* 7. 底栏五入口：商店 / 仓库 / 鱼塘 / 图鉴 / 系统。
     *    前四个直接打开面板并对准页签，省掉「先开面板再点页签」的一步；
     *    「系统」开自己的弹层，不再借商店面板当系统入口。 */
    var bar = [
        { r: L.STORE_BTN, tab: 0 },
        { r: L.BAG_BTN, tab: 4 },
        { r: L.POND_BTN, tab: 3 },
        { r: L.CODEX_BTN, tab: 2 }
    ];
    for (var bi = 0; bi < bar.length; bi++) {
        if (!U.inRect(x, y, bar[bi].r)) continue;
        session.sheetOpen = true;
        session.sheetTab = bar[bi].tab;
        session.codexDetail = null;
        session.bagSels = [];
        return;
    }
    if (U.inRect(x, y, L.SYS_BTN)) {
        session.sysOpen = true;
        session.sysArmed = 0;
        return;
    }

    /* 8. 点水面撒食。
     * 缸盖和底座不是水，点在上面的空白处不该凭空掉饲料。 */
    if (y < C.TANK_TOP || y > C.TANK_BOTTOM) return;
    var fw = view.toWorld(x, y);
    env.sim.feed(state, fw.x, Math.min(fw.y, C.ground - 40), env.sim.pelletsFor(state, require('../config/index.js').economy.feeding.pelletsTap), C.viewport);
}

function dist(a, b) {
    var dx = a.clientX - b.clientX;
    var dy = a.clientY - b.clientY;
    return Math.sqrt(dx * dx + dy * dy);
}

function mid(a, b) {
    return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
}

function attach(env) {
    var platform = require('../platform.js');
    var pending = null;   /* 还没决定是「点」还是「拖」 */
    var drag = null;
    var pinch = null;
    var lastTap = null;

    function nowMs() { return platform.now(); }

    platform.onTouchStart(function (e) {
        var ts = e.touches && e.touches.length ? e.touches : [];

        /* 三指同时点屏：切换诊断条。正常游戏里不可能误触 */
        if (ts.length >= 3) {
            var diag = require('./diag.js');
            diag.state.forceShow = !diag.state.forceShow;
            pending = drag = pinch = null;
            hold = null;
            return;
        }

        if (ts.length >= 2) {
            var m = mid(ts[0], ts[1]);
            pinch = { d: dist(ts[0], ts[1]), x: m.x, y: m.y };
            pending = null;
            drag = null;
            hold = null;
            view.stop();
            return;
        }

        if (ts.length === 1) {
            var x = ts[0].clientX;
            var y = ts[0].clientY;
            pending = { x: x, y: y };
            drag = { x: x, y: y, t: nowMs(), lastMoveAt: 0, vx: 0, vy: 0 };

            /* 按住鱼饵购买键 = 准备连买，计时由 step() 推进 */
            press(x, y, env);
        }
    });

    platform.onTouchMove(function (e) {
        var ts = e.touches && e.touches.length ? e.touches : [];

        if (pinch) {
            if (ts.length < 2) return;
            var d = dist(ts[0], ts[1]);
            if (pinch.d > 0) view.pinch(d / pinch.d);
            var c = mid(ts[0], ts[1]);
            view.pan(c.x - pinch.x, c.y - pinch.y);
            pinch.d = d;
            pinch.x = c.x;
            pinch.y = c.y;
            return;
        }

        if (!drag || !ts.length) return;
        var p = ts[0];

        /* 长按中手指滑出按钮太远：取消这次长按，交给普通拖动 */
        if (hold) {
            hold.x = p.clientX;
            hold.y = p.clientY;
            if (Math.abs(p.clientX - hold.ox) > 14 || Math.abs(p.clientY - hold.oy) > 14) hold = null;
        }

        var moved = dist(p, { clientX: drag.x, clientY: drag.y });
        if (moved < 8) return;

        /* 单指在玻璃里滑动 = 平移（0.24.0 起 1× 就能沿宽鱼缸左右滑；
         * 放大后上下左右都能滑，clamp 会兜住边界）。
         * 一旦判定为拖动，这次抬手就不再当成点击（不会误撒食/误卖鱼）。 */
        var dx = p.clientX - drag.x;
        var dy = p.clientY - drag.y;
        var canPan = view.inGlass(drag.x, drag.y);
        if (canPan) view.pan(dx, dy);

        /* 记录速度给抬手后的惯性用，做一次平滑免得单帧抖动把画面甩飞 */
        var t = nowMs();
        var dms = Math.max(1, t - drag.t);
        drag.vx = drag.vx * 0.3 + (dx / dms * 1000) * 0.7;
        drag.vy = drag.vy * 0.3 + (dy / dms * 1000) * 0.7;
        drag.t = t;
        drag.lastMoveAt = t;
        drag.x = p.clientX;
        drag.y = p.clientY;
        pending = null;
    });

    platform.onTouchEnd(function (e) {
        if (pinch) {
            if (!(e.touches && e.touches.length >= 2)) pinch = null;
            pending = null;
            drag = null;
            return;
        }

        /* 长按连买已经出过手 / 跳高松手起跳：这次抬手不再当成一次点击 */
        if (release(env)) {
            pending = null;
            drag = null;
            return;
        }

        if (!pending) {
            /* 这是一次拖动：把最后的余速交给惯性，让画面再滑一小段 */
            if (drag && drag.lastMoveAt && nowMs() - drag.lastMoveAt < 140) {
                var cap = 2400;
                var vx = Math.max(-cap, Math.min(cap, drag.vx));
                var vy = Math.max(-cap, Math.min(cap, drag.vy));
                if (Math.abs(vx) > 120 || Math.abs(vy) > 120) view.fling(vx, vy);
            }
            drag = null;
            return;
        }

        var p = pending;
        pending = null;
        drag = null;

        /* 放大状态下双击鱼缸还原；未放大时仍走正常点击，不影响连续撒食。 */
        var nowT = Date.now();
        if (view.state.zoom > 1.001 && lastTap && nowT - lastTap.t < 350 &&
            Math.abs(p.x - lastTap.x) < 28 && Math.abs(p.y - lastTap.y) < 28) {
            lastTap = null;
            view.reset();
            env.session.showToast('鱼缸已还原');
            return;
        }
        lastTap = { x: p.x, y: p.y, t: nowT };
        tap(p.x, p.y, env);
    });
}

/* ---------------- 抛竿钓鱼（0.32.0，参考百鬼夜行）----------------
 * 进入要满足：鱼饵 ≥ minBait(20)、该塘有鱼、鱼篓没满。
 * 进场不扣饵；每抛一竿扣 1 个。用剩的鱼饵、钓到的鱼苗都直接进存档。
 * 关浮层 / 自动收竿时落盘一次，避免钓到一半切后台丢鱼。 */

function pondGameReasonText(r) {
    if (r.reason === 'low_bait') {
        return '鱼饵不足 ' + r.need + ' 个（当前 ×' + r.bait + '）· 去商店买';
    }
    if (r.reason === 'bag_full') {
        return '鱼篓满了 · 去仓库放缸或卖几条';
    }
    return '这个鱼塘暂时没鱼可钓';
}

function openPondGame(env) {
    var state = env.state;
    var r = pondGameCore.start(state, L.pondGamePondRect());
    if (!r.ok) {
        env.session.showToast(pondGameReasonText(r));
        return false;
    }
    env.session.pondGame = r.game;
    return true;
}

function closePondGame(env) {
    var had = !!(env.session && env.session.pondGame);
    if (env.session) env.session.pondGame = null;
    if (had && env.saveNow) env.saveNow();
}

function pondGameTick(env, dt) {
    var game = env.session && env.session.pondGame;
    if (!game || !game.open) return;
    var wasPlay = game.phase === 'play';
    pondGameCore.step(env.state, game, dt);
    if (wasPlay && game.phase === 'done' && env.saveNow) env.saveNow();
}

function handlePondGame(x, y, env) {
    var game = env.session.pondGame;
    var state = env.state;
    if (!game || !game.open) return;

    /* 右上角关闭：随时可收竿离开（已钓到的鱼苗已进仓库，剩余鱼饵保留） */
    if (U.inRect(x, y, L.pondGameCloseRect())) {
        closePondGame(env);
        return;
    }

    /* 结算卡：再钓一次 / 回鱼塘 */
    if (game.phase === 'done') {
        if (U.inRect(x, y, L.pondGameEndBtnRect(0))) {
            closePondGame(env);
            openPondGame(env);
            return;
        }
        if (U.inRect(x, y, L.pondGameEndBtnRect(1))) {
            closePondGame(env);
            return;
        }
        return;
    }

    /* 只在池塘矩形内抛竿：落点就是手指位置，要预判鱼游到哪 */
    var pond = L.pondGamePondRect();
    if (!U.inRect(x, y, pond)) return;
    var r = pondGameCore.cast(state, game, x, y);
    if (!r.ok) {
        if (r.reason === 'no_bait') env.session.showToast('鱼饵用完了 · 去商店买');
        else if (r.reason === 'no_casts') env.session.showToast('这一场的抛竿次数用完了');
        else if (r.reason === 'over') env.session.showToast('这一场已经收竿了');
    }
}

/* ---------------- 词牌阵 · 词条对战（1.2.0）----------------
 * 每日 3 次免费；开局即扣次数并落盘。5 轮每轮从自己的词条库 3 选 1，
 * NPC 同步出牌；第 5 轮结束发奖励鱼苗。赢了先抽对手一张牌收入词条库，
 * 再进结算卡。中途关闭算放弃（次数已扣，没奖励）。 */

function wordLimitText() {
    return '今日词牌阵次数用完了（每日 ' + ((cfg.word && cfg.word.dailyLimit) || 3) + ' 次，0 点重置）';
}

function wordNoLibText() {
    return '词条库还是空的：先养几条带词条的小鱼，再来对战';
}

function openWord(env) {
    var r = wordCore.start(env.state, Date.now());
    if (!r.ok) {
        env.session.showToast(r.reason === 'no_lib' ? wordNoLibText() : wordLimitText());
        return false;
    }
    env.session.word = r.run;
    if (env.saveNow) env.saveNow();
    return true;
}

function closeWord(env) {
    if (env.session) env.session.word = null;
    if (env.saveNow) env.saveNow();
}

function wordTick(env, dt) {
    var run = env.session && env.session.word;
    if (!run || !run.open) return;
    run.t = (run.t || 0) + dt;
    if (run.phase === 'pick') {
        run.offerAnim = Math.min(1, (run.offerAnim || 0) + dt * 3.2);
    } else if (run.phase === 'steal') {
        run.stealAnim = Math.min(1, (run.stealAnim || 0) + dt * 4.0);
    } else if (run.phase === 'done') {
        run.doneAnim = Math.min(1, (run.doneAnim || 0) + dt * 4.5);
    }
}

function handleWord(x, y, env) {
    var run = env.session.word;
    var state = env.state;
    if (!run || !run.open) return;

    /* 右上角关闭：随时可退；进行中的局视为放弃（次数不返还） */
    if (U.inRect(x, y, L.wordCloseRect())) {
        closeWord(env);
        return;
    }

    /* 胜利抽牌阶段：点对手 5 张牌里的任意一张收入词条库，或跳过 */
    if (run.phase === 'steal') {
        if (U.inRect(x, y, L.wordStealSkipRect())) {
            wordCore.skipSteal(run);
            return;
        }
        for (var si = 0; si < run.npcHand.length && si < 5; si++) {
            if (!U.inRect(x, y, L.wordStealCardRect(si))) continue;
            var stRes = wordCore.steal(state, run, si, Date.now());
            if (stRes && stRes.ok && env.saveNow) env.saveNow();
            return;
        }
        return;
    }

    /* 结算卡：再来一局 / 回鱼塘 */
    if (run.phase === 'done') {
        if (U.inRect(x, y, L.wordResultBtnRect(0))) {
            if (wordCore.attemptsLeft(state, Date.now()) <= 0) {
                env.session.showToast(wordLimitText());
                return;
            }
            closeWord(env);
            openWord(env);
            return;
        }
        if (U.inRect(x, y, L.wordResultBtnRect(1))) {
            closeWord(env);
            return;
        }
        return;
    }

    /* 选牌阶段：点任意一张待选词条牌（来自自己的词条库） */
    if (run.phase === 'pick') {
        for (var i = 0; i < run.offers.length; i++) {
            if (!U.inRect(x, y, L.wordOfferRect(i))) continue;
            var res = wordCore.pick(state, run, i, Date.now());
            if (res && res.ok) {
                if (res.finished && env.saveNow) env.saveNow();
                return;
            }
        }
    }
}

module.exports = {
    attach: attach,
    tap: tap,
    step: step,
    press: press,
    release: release,
    openSports: openSports,
    handleSports: handleSports,
    openPondGame: openPondGame,
    handlePondGame: handlePondGame,
    openWord: openWord,
    handleWord: handleWord
};

/* 浏览器预览/截图壳用：把运动会/钓鱼入口挂到 window（小游戏里没有 window，不影响线上） */
if (typeof window !== 'undefined') {
    window.__sports = {
        open: openSports,
        tap: handleSports,
        press: press,
        release: release,
        step: step,
        core: sportsCore
    };
    window.__fishgame = {
        open: openPondGame,
        close: closePondGame,
        tick: pondGameTick,
        core: pondGameCore
    };
    window.__word = {
        open: openWord,
        close: closeWord,
        tick: wordTick,
        handle: handleWord,
        core: wordCore
    };
}
