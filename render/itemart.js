/* ============================================================
 * render/itemart.js · 商店道具图标（纯矢量手画）
 *
 * 原来图标是「一块色底 + 一个汉字」（料 / 珊 / 自 / 仓 / 缸）。
 * 问题有三个：
 *   1. 18px 的汉字在真机上笔画会糊成一坨，尤其「珊」「缸」；
 *   2. 汉字本身不带形状语义，玩家得先读一遍才知道是饲料还是鱼缸；
 *   3. 和 Q 版那套手绘小鱼不是一个语言（一个是字体，一个是贝塞尔）。
 * 所以改成和鱼同一套画法：色底块里放白色扁平造型 + 一条细墨线。
 *
 * 坐标约定：所有图形都在「图标边长 = 1」的本地坐标里画，
 * 原点在中心，范围约 -0.5 ~ 0.5。draw() 负责缩放到目标尺寸，
 * 于是 26px 的商店卡片和将来 80px 的大图用的是同一份路径。
 *
 * 注意：这里绝不改 globalAlpha —— 面板淡入时外层设了 globalAlpha，
 * 图标跟着一起淡才是对的；一旦写死 1 就会在打开动画里「先亮后暗」。
 * ============================================================ */

var U = require('./util.js');
var sprite = require('./sprite.js');

var INK = '#1a1526';
var INK_SOFT = 'rgba(26,21,38,0.78)';

/* 统一描边：细到 26px 也不糊，但要足够压住白色块 */
function line(ctx, w) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = w;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
}

/* 深色模式：底部悬浮按钮是奶油底，白图标在上面会糊成一块。
 * 给 draw() 传一个 tint 色，white() 就换成这个颜色画，
 * 图标仍然是「同一条路径 + 同一个描边」，只是换了填充。 */
var tint = null;

function white(ctx, a) {
    var alpha = (a === undefined ? 1 : a);
    ctx.fillStyle = tint
        ? U.hexA(tint, alpha)
        : 'rgba(255,255,255,' + alpha + ')';
    ctx.fill();
}

/* ---------------- 五个图标 ---------------- */

/* 高级饲料：罐头（盖 + 标签带 + 三颗颗粒）
 * 试过「盖和罐身一样宽」的版本 —— 两个白方块叠在一起，27px 下读成一块芯片。
 * 罐身必须比盖窄、并且有一条深色标签带，才会被认成「容器」。 */
function feed(ctx) {
    /* 罐身 */
    U.roundRect(ctx, -0.35, -0.31, 0.70, 0.77, 0.14);
    white(ctx, 1);
    line(ctx, 0.075);

    /* 标签带：裁进罐身再铺，四角不会戳出来 */
    ctx.save();
    U.roundRect(ctx, -0.35, -0.31, 0.70, 0.77, 0.14);
    ctx.clip();
    ctx.fillStyle = INK_SOFT;
    ctx.fillRect(-0.40, 0.00, 0.80, 0.16);
    ctx.restore();

    /* 盖 */
    U.roundRect(ctx, -0.45, -0.47, 0.90, 0.19, 0.08);
    white(ctx, 1);
    line(ctx, 0.075);

    /* 三颗颗粒落在标签带上，错开摆才不会读成「三个点」 */
    var dots = [[-0.13, 0.08], [0.14, 0.08], [0.00, 0.08]];
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (var i = 0; i < dots.length; i++) {
        ctx.beginPath();
        ctx.arc(dots[i][0], dots[i][1], 0.062, 0, 6.2832);
        ctx.fill();
    }
}

/* 珊瑚摆件：礁石 + 三根粗细不同的圆头指枝
 * 这一格试错最多，记下来省得再走一遍：
 *   v1 三根细枝 → 读成字母「Y」；
 *   v2 三个圆球 + 礁石 → 读成雪人 / 熊猫头（球一叠就有眼睛的错觉）。
 * 结论：小尺寸要靠「粗细 + 高低差」，所以改成三根圆头柱，
 * 长短错开、宽窄错开，剪影就只可能是珊瑚丛。 */
function coral(ctx) {
    /* 每根从礁石里「长」出来：以根部为轴转一点角度，向外张开 */
    var arms = [
        [-0.26, 0.40, 0.165, -0.18],   /* 左矮，往左倒 */
        [0.24, 0.46, 0.160, 0.16],     /* 右中，往右倒 */
        [0.00, 0.70, 0.200, 0.00]      /* 中间最高最粗，直立 */
    ];
    for (var i = 0; i < arms.length; i++) {
        var a = arms[i];
        ctx.save();
        ctx.translate(a[0], 0.30);
        ctx.rotate(a[3]);
        U.roundRect(ctx, -a[2] / 2, -a[1], a[2], a[1] + 0.10, a[2] / 2);
        white(ctx, 1);
        line(ctx, 0.07);
        ctx.restore();
    }

    /* 礁石压在最下面，遮住枝根 */
    U.roundRect(ctx, -0.42, 0.27, 0.84, 0.21, 0.10);
    white(ctx, 0.95);
    line(ctx, 0.07);
}

/* 自动喂食器：齿轮（八齿 + 轴孔） */
function auto(ctx, bg) {
    for (var i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI / 4);
        U.roundRect(ctx, -0.10, -0.49, 0.20, 0.21, 0.05);
        white(ctx, 1);
        line(ctx, 0.06);
        ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(0, 0, 0.34, 0, 6.2832);
    white(ctx, 1);
    line(ctx, 0.075);

    /* 轴孔填底色才像「洞」；用半透明墨色在深色块上会发灰 */
    ctx.beginPath();
    ctx.arc(0, 0, 0.145, 0, 6.2832);
    ctx.fillStyle = bg || '#8a6d2f';
    ctx.fill();
}

/* 仓库扩容：木箱（外框 + 内框 + 交叉板条） */
/* 仓库：带盖储物箱（箱盖 + 箱体 + 锁扣）
 * 原来是「方框 + 对角封条」，26px 下被读成信封 —— 底栏导航里特别容易误会。
 * 换成上下两段的箱子，横向那道盖缝是唯一必需的识别特征。 */
function warehouse(ctx) {
    /* 箱体：比箱盖窄一点，箱盖才会像「盖上去」 */
    U.roundRect(ctx, -0.42, -0.10, 0.84, 0.52, 0.07);
    white(ctx, 1);
    line(ctx, 0.075);

    /* 箱盖 */
    U.roundRect(ctx, -0.46, -0.40, 0.92, 0.30, 0.07);
    white(ctx, 1);
    line(ctx, 0.075);

    /* 锁扣：跨在盖缝上，深色小块 */
    U.roundRect(ctx, -0.09, -0.17, 0.18, 0.22, 0.04);
    ctx.fillStyle = INK_SOFT;
    ctx.fill();
}

/* 新鱼缸：圆口玻璃缸（水 + 一条小鱼 + 缸口 + 底座）
 * 方缸试了两版都读成「显示器」—— 方框 + 一条横的水位线，
 * 和屏幕太像了。换成金鱼缸的圆肚剪影，一眼就不会认错。 */
function tank(ctx) {
    var R = 0.38;          /* 缸肚半径 */
    var CY = 0.02;         /* 缸肚中心 */

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, CY, R, 0, 6.2832);
    ctx.clip();

    /* 水面：两条反向二次曲线，才是「晃着的水」 */
    ctx.beginPath();
    ctx.moveTo(-R - 0.02, CY - 0.04);
    ctx.quadraticCurveTo(-R * 0.42, CY - 0.12, 0, CY - 0.04);
    ctx.quadraticCurveTo(R * 0.42, CY + 0.04, R + 0.02, CY - 0.05);
    ctx.lineTo(R + 0.02, CY + R + 0.05);
    ctx.lineTo(-R - 0.02, CY + R + 0.05);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();

    /* 小鱼：缸里唯一的深色块，视线先落这儿 */
    ctx.fillStyle = INK_SOFT;
    ctx.beginPath();
    U.ellipse(ctx, 0.05, CY + 0.19, 0.135, 0.09, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-0.05, CY + 0.19);
    ctx.lineTo(-0.20, CY + 0.10);
    ctx.lineTo(-0.20, CY + 0.28);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    /* 缸肚轮廓 */
    ctx.beginPath();
    ctx.arc(0, CY, R, 0, 6.2832);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.085;
    ctx.stroke();

    /* 缸口：一圈扁椭圆，缸才「开口」了 */
    ctx.beginPath();
    U.ellipse(ctx, 0, CY - R * 0.80, R * 0.86, 0.072, 0);
    white(ctx, 0.9);
    line(ctx, 0.065);

    /* 冒到水面上的两颗气泡 */
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(0.19, CY - 0.14, 0.05, 0, 6.2832);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.09, CY - 0.24, 0.034, 0, 6.2832);
    ctx.fill();

    /* 底座 */
    U.roundRect(ctx, -0.25, CY + R - 0.06, 0.50, 0.15, 0.06);
    white(ctx, 1);
    line(ctx, 0.065);
}

/* 招财贝壳：扇贝（扇形壳 + 放射肋 + 底部铰点）
 * 关键是把「铰点」留在下方、壳面朝上张开 —— 倒过来会读成一把扇子 / 降落伞。
 * 放射肋用深浅交替，26px 下仍能认出是贝壳而不是一块饼。 */
function shell(ctx) {
    /* 壳面：以底部铰点为圆心的扇形，张角略小于半圆 */
    var cy = 0.34;
    var R = 0.82;
    var a0 = -Math.PI * 0.90;
    var a1 = -Math.PI * 0.10;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.arc(0, cy, R, a0, a1);
    ctx.closePath();
    white(ctx, 1);
    line(ctx, 0.075);

    /* 放射肋：从铰点扇出，裁进壳面不越界 */
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.arc(0, cy, R, a0, a1);
    ctx.closePath();
    ctx.clip();
    ctx.beginPath();
    for (var i = 1; i < 7; i++) {
        var a = a0 + (a1 - a0) * i / 7;
        ctx.moveTo(0, cy + 0.02);
        ctx.lineTo(Math.cos(a) * R, cy + Math.sin(a) * R);
    }
    ctx.strokeStyle = INK_SOFT;
    ctx.lineWidth = 0.045;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    /* 底部铰点：一小块收口，扇贝的「根」 */
    ctx.beginPath();
    U.ellipse(ctx, 0, cy + 0.01, 0.13, 0.085, 0);
    white(ctx, 1);
    line(ctx, 0.065);
}

/* 鱼饵：一条弯成 S 的蚯蚓
 * 不能用直线 —— 直条在 26px 下会被读成一根棍子 / 刀。
 * 先描粗墨线再压一条白芯，「软体」的感觉就出来了。 */
function bait(ctx) {
    ctx.beginPath();
    ctx.moveTo(-0.24, -0.27);
    ctx.bezierCurveTo(0.30, -0.34, -0.32, 0.08, 0.22, 0.14);
    ctx.bezierCurveTo(0.34, 0.24, 0.00, 0.37, -0.22, 0.30);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.27;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.96)';
    ctx.lineWidth = 0.15;
    ctx.stroke();

    /* 头端一个墨点，读起来才是一条虫而不是一根绳 */
    ctx.beginPath();
    ctx.arc(-0.22, -0.28, 0.075, 0, 6.2832);
    ctx.fillStyle = INK;
    ctx.fill();
}

/* 珍珠贝：微张的贝 + 中间一颗珍珠
 * 和「招财贝壳」区分开 —— 那个是规则扇贝，这个是圆肚牡蛎抱珠。 */
function oyster(ctx) {
    /* 一整片圆鼓的贝壳（不是上下两片叠着 —— 那样会读成一只眼睛），
     * 顶部收成铰点、底部圆，中间抱一颗珍珠。 */
    ctx.beginPath();
    ctx.moveTo(0, -0.43);
    ctx.bezierCurveTo(0.34, -0.41, 0.47, 0.02, 0.37, 0.33);
    ctx.bezierCurveTo(0.23, 0.45, -0.23, 0.45, -0.37, 0.33);
    ctx.bezierCurveTo(-0.47, 0.02, -0.34, -0.41, 0, -0.43);
    ctx.closePath();
    /* 壳用冷白（偏蓝），和中间的淡紫珍珠拉开层次，否则 28px 下糊成一团白 */
    ctx.fillStyle = 'rgba(222,234,248,0.98)';
    ctx.fill();
    line(ctx, 0.075);

    /* 放射纹：从顶部铰点扇开，裁进壳里 */
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, -0.43);
    ctx.bezierCurveTo(0.34, -0.41, 0.47, 0.02, 0.37, 0.33);
    ctx.bezierCurveTo(0.23, 0.45, -0.23, 0.45, -0.37, 0.33);
    ctx.bezierCurveTo(-0.47, 0.02, -0.34, -0.41, 0, -0.43);
    ctx.closePath();
    ctx.clip();
    ctx.beginPath();
    for (var i = -2; i <= 2; i++) {
        if (i === 0) continue;
        ctx.moveTo(0, -0.40);
        ctx.lineTo(i * 0.24, 0.46);
    }
    ctx.strokeStyle = 'rgba(26,21,38,0.30)';
    ctx.lineWidth = 0.042;
    ctx.stroke();
    ctx.restore();

    /* 珍珠：偏冷白 + 淡紫，和金色招财贝壳彻底分开 */
    var g = ctx.createRadialGradient(-0.06, -0.04, 0.02, 0, 0.02, 0.19);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, '#e8ddfb');
    g.addColorStop(1, '#9c7fc9');
    ctx.beginPath();
    ctx.arc(0, 0.02, 0.175, 0, 6.2832);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,66,140,0.75)';
    ctx.lineWidth = 0.05;
    ctx.stroke();
}

/* 珍珠：一颗圆珠，冷白 + 淡紫反光，左上一点高光 */
function pearl(ctx) {
    var g = ctx.createRadialGradient(-0.12, -0.14, 0.02, 0, 0, 0.42);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, '#f4eeff');
    g.addColorStop(1, '#bfa9e0');
    ctx.beginPath();
    ctx.arc(0, 0, 0.40, 0, 6.2832);
    ctx.fillStyle = g;
    ctx.fill();
    line(ctx, 0.07);

    ctx.beginPath();
    ctx.arc(-0.13, -0.15, 0.075, 0, 6.2832);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fill();
}

/* 系统：四宫格（代替原来的店铺图标） */
function menu(ctx) {
    var s = 0.30;
    var gap = 0.10;
    var pts = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (var i = 0; i < pts.length; i++) {
        var cx = pts[i][0] * (s + gap) / 2;
        var cy = pts[i][1] * (s + gap) / 2;
        U.roundRect(ctx, cx - s / 2, cy - s / 2, s, s, 0.06);
        white(ctx, 1);
        line(ctx, 0.065);
    }
}

/* 金币：唯一一个「不白」的图标 —— 白圆加内圈在 28px 下会读成靶心，
 * 金币本身就该是金的，干脆直接上金色渐变，放在任何色底上都成立。 */
function coin(ctx) {
    var g = ctx.createLinearGradient(0, -0.4, 0, 0.4);
    g.addColorStop(0, '#ffe680');
    g.addColorStop(0.55, '#f8c62e');
    g.addColorStop(1, '#e09a12');

    ctx.beginPath();
    ctx.arc(0, 0, 0.40, 0, 6.2832);
    ctx.fillStyle = g;
    ctx.fill();
    line(ctx, 0.075);

    ctx.beginPath();
    ctx.arc(0, 0, 0.255, 0, 6.2832);
    ctx.strokeStyle = 'rgba(140,84,6,0.6)';
    ctx.lineWidth = 0.05;
    ctx.stroke();

    ctx.beginPath();
    var R = 0.155, r = 0.05;
    for (var i = 0; i < 8; i++) {
        var a = -Math.PI / 2 + i * Math.PI / 4;
        var rad = (i % 2 === 0) ? R : r;
        var px = Math.cos(a) * rad;
        var py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(150,90,8,0.85)';
    ctx.fill();

    /* 左上角一点高光，金色才有金属感 */
    ctx.beginPath();
    ctx.arc(-0.13, -0.15, 0.075, 0, 6.2832);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
}

/* 商店：遮阳棚 + 店面 + 门
 * 原来的两条深色条纹在 30px 下会糊成一块黑，反而看不出是棚子。
 * 改成波浪下沿：小尺寸里「一排小圆弧」比竖条纹更好认，也不吃对比度。 */
function shop(ctx) {
    /* 店面 */
    U.roundRect(ctx, -0.36, -0.02, 0.72, 0.42, 0.06);
    white(ctx, 1);
    line(ctx, 0.07);

    /* 遮阳棚：上宽下窄的梯形，下沿三个波浪 */
    ctx.beginPath();
    ctx.moveTo(-0.48, -0.40);
    ctx.lineTo(0.48, -0.40);
    ctx.lineTo(0.40, -0.10);
    ctx.quadraticCurveTo(0.30, -0.02, 0.20, -0.10);
    ctx.quadraticCurveTo(0.10, -0.02, 0, -0.10);
    ctx.quadraticCurveTo(-0.10, -0.02, -0.20, -0.10);
    ctx.quadraticCurveTo(-0.30, -0.02, -0.40, -0.10);
    ctx.closePath();
    white(ctx, 1);
    line(ctx, 0.075);

    /* 门：整个图标唯一的深色块，视线落点 */
    U.roundRect(ctx, -0.13, 0.10, 0.26, 0.30, 0.04);
    ctx.fillStyle = INK_SOFT;
    ctx.fill();
}

/* 图鉴：合着的书（书脊 + 三条书页线 + 书签带）
 * 书脊靠左，右侧留出文字线；书签带是唯一一处深色，用来打破白块。 */
function book(ctx) {
    U.roundRect(ctx, -0.36, -0.42, 0.72, 0.84, 0.09);
    white(ctx, 1);
    line(ctx, 0.075);

    /* 书脊 */
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.42);
    ctx.lineTo(-0.22, 0.42);
    line(ctx, 0.07);

    /* 书页线 */
    ctx.beginPath();
    ctx.moveTo(-0.11, -0.21);
    ctx.lineTo(0.26, -0.21);
    ctx.moveTo(-0.11, -0.04);
    ctx.lineTo(0.26, -0.04);
    ctx.moveTo(-0.11, 0.13);
    ctx.lineTo(0.16, 0.13);
    line(ctx, 0.062);

    /* 书签带：从书底垂出来，深色小块 */
    ctx.beginPath();
    ctx.moveTo(0.12, -0.42);
    ctx.lineTo(0.24, -0.42);
    ctx.lineTo(0.24, -0.16);
    ctx.lineTo(0.18, -0.22);
    ctx.lineTo(0.12, -0.16);
    ctx.closePath();
    ctx.fillStyle = INK_SOFT;
    ctx.fill();
}

var ART = {
    feed: feed,
    coral: coral,
    auto: auto,
    warehouse: warehouse,
    tank: tank,
    book: book,
    shell: shell,
    bait: bait,
    oyster: oyster,
    pearl: pearl,
    menu: menu,
    coin: coin,
    shop: shop
};

/* ---------------- 卡通贴图（AI 素材） ----------------
 * 每个图标一张 96px 透明 PNG，等比缩到目标尺寸。
 * 贴图本身带颜色，不再走 tint / bg 那套变色逻辑；
 * 图片没解码完时继续画下面的矢量图标。
 */
var ICON_SPRITE = {
    shop: 'icon_shop',
    warehouse: 'icon_warehouse',
    tank: 'icon_tank',
    book: 'icon_book',
    menu: 'icon_menu',
    feed: 'icon_feed',
    bait: 'icon_bait',
    shell: 'icon_shell',
    oyster: 'icon_oyster',
    pearl: 'icon_pearl',
    coin: 'icon_coin',
    coral: 'icon_coral',
    auto: 'icon_auto'
};

/* ---------------- 入口 ---------------- */

/**
 * 在 (cx, cy) 画一个边长 size 的图标。
 * bg  是所在色块的底色，只在「需要挖洞」的图标（齿轮轴孔）里用到。
 * color 传入时切成深色模式（浅色底上用），不传就是原来的白色图标。
 */
function draw(ctx, id, cx, cy, size, bg, color) {
    var sp = ICON_SPRITE[id];
    if (sp && sprite.ready(sp)) {
        sprite.drawFit(ctx, sp, cx - size / 2, cy - size / 2, size, size);
        return;
    }

    var fn = ART[id] || ART.feed;
    var prev = tint;
    tint = color || null;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(size, size);
    fn(ctx, bg);
    ctx.restore();
    tint = prev;
}

module.exports = {
    draw: draw
};
