/* ============================================================
 * render/fishart.js · 糖果果冻风矢量小鱼（0.29.0 超萌卡通 Q 版化）
 *
 * 0.28 重设计了 14 种鱼的轮廓 / 花纹 / 动作；用户反馈「再卡通可爱一点」，
 * 于是按超萌设定稿（ast_47d9c2fa26）把整体往 kawaii Q 版方向推：
 *   · 头大身短：整体加胖 6%、缩短 2%，梭形 / 修长鱼也变圆润
 *   · 大眼萌：眼睛放大约 30%、下移靠前，虹膜更大 + 大圆高光 + 小圆高光
 *     + 星星闪光，眼白清晰，上眼睑加一条粗粗的可可棕「睫毛弧线」
 *   · 圆钝小鳍：胸鳍 / 腹鳍加厚变圆，尾鳍加一道果冻高光
 *   · 腮红升级：更大更粉，带两道小斜线；小嘴更像微笑小弧
 *   · 更亮的马卡龙糖果配色 + 粗圆描边 + 更亮的果冻高光
 *
 *   1. 体型轮廓 5 种：bean 圆胖 / sleek 梭形 / ball 圆球 / disc 圆盘 / long 修长
 *   2. 尾型 9 种：heart 心形 / fan 扇形 / veil 纱尾 / crescent 新月 /
 *      fork 叉尾 / curl 卷尾 / puff 小扇尾 / moon 细尾丝 / plume 火焰扇
 *   3. 背鳍：round / spike / veil / shark / sickle 镰刀 /
 *      crown 毒棘冠 / tuft 小圆鳍 / comb 帆背 / crest 棘背
 *   4. 物种小部件：腹鳍「小脚」（交替划水）、长须、灯珠、河豚短刺、
 *      鳍条圆点、眼罩带、月牙纹、鳃盖、腮红、果冻高光、可可棕粗描边
 *
 * 动作（全部是时间的纯函数，不改存档，不引入额外状态）：
 *   · 巡游：尾鳍绕尾柄摆（尾尖滞后）、胸鳍错半拍拍水、腹鳍交替划水、
 *           背鳍轻颤、呼吸鼓缩、每几秒眨眼
 *   · 冲刺 dash：身体拉长变流线，尾摆拉满
 *   · 进食 eat：张大嘴 + 鼓腮 + 眼睛弯成月牙 + 河豚鼓成刺球 + 狮子鱼展鳍
 *   · 撒欢 dance：身体划弧扭动、尾鳍狂甩、眼睛笑成月牙
 *   · 饥饿 hungry：半睁眼 + 八字眉 + 撇嘴 + 鱼鳍下垂 + 身体略瘪
 *   · 转身 turn：C 弯甩尾，配合 render/fish.js 的转身挤压
 *
 * 坐标约定：+x 是鱼头方向，原点在身体中心；dir = -1 整体镜像。
 * ============================================================ */

var U = require('./util.js');
var fishLib = require('../core/fish.js');
var sprite = require('./sprite.js');

/* 和 theme.js 的 T.ink 完全一致的可可棕 */
var INK = '#5a3b31';

/* 超萌 Q 版全局比例（draw 与 drawThumb 的包围盒共用）：身体更圆更短 */
var CUTE_A = 0.98;
var CUTE_B = 1.06;

/* 和风配色（保留导出，供其它模块按 palette 取色） */
var PALETTE = [
    ['#f2c15a', '#b8701f'],   /* 0 黄金（小金鱼） */
    ['#9fd8e8', '#2f7f9e'],   /* 1 青瓷蓝（蓝泡泡 / 幽蓝斗鱼） */
    ['#ffd2d8', '#d96a86'],   /* 2 樱粉（桃花鲤） */
    ['#f7d878', '#c08a1c'],   /* 3 金（金灯 / 金龙） */
    ['#c9b6ee', '#6f52b4'],   /* 4 紫藤（紫罗兰） */
    ['#a8e0c4', '#1f8f72'],   /* 5 青（备用） */
    ['#f4a08e', '#b83a2e'],   /* 6 绯红（朱锦鲤 / 红箭） */
    ['#eef2f4', '#8a9bab'],   /* 7 白（备用） */
    ['#b9c6d2', '#4a6276'],   /* 8 鲨鱼墨灰 */
    ['#ffe08a', '#c9842a'],   /* 9 蜜糖（蜜糖河豚） */
    ['#eaf8ff', '#6fa8d8'],   /* 10 月光（月光蝶鱼） */
    ['#ffb28c', '#c83a24']    /* 11 赤焰（赤焰狮子鱼） */
];

/* ---------------- 物种游动个性（保持原接口） ---------------- */
var STYLE = {
    gold_fish:      { scale: 1.00, sx: 1.00, sy: 1.00, wag: 1.00, freq: 1.00, wave: 3.1, bob: 1.00, roll: 1.00 },
    blue_zebra:     { scale: 0.95, sx: 0.93, sy: 1.08, wag: 1.16, freq: 1.16, wave: 3.4, bob: 1.25, roll: 1.10 },
    peach_koi:      { scale: 1.02, sx: 1.09, sy: 0.93, wag: 0.92, freq: 0.82, wave: 2.7, bob: 0.80, roll: 0.90 },
    reef_shark:     { scale: 1.10, sx: 1.15, sy: 0.92, wag: 0.70, freq: 0.80, wave: 2.4, bob: 0.50, roll: 0.55 },
    gold_lamp:      { scale: 0.93, sx: 0.89, sy: 1.11, wag: 1.08, freq: 1.05, wave: 3.2, bob: 1.25, roll: 1.05 },
    violet:         { scale: 1.00, sx: 0.90, sy: 1.08, wag: 0.82, freq: 0.86, wave: 3.9, bob: 1.15, roll: 1.20 },
    jade:           { scale: 1.05, sx: 1.06, sy: 0.96, wag: 1.02, freq: 0.95, wave: 3.0, bob: 0.90, roll: 0.95 },
    dusk_betta:     { scale: 1.09, sx: 0.98, sy: 1.11, wag: 1.26, freq: 0.70, wave: 4.2, bob: 0.90, roll: 1.15 },
    red_arrow:      { scale: 1.08, sx: 1.17, sy: 0.87, wag: 1.24, freq: 1.26, wave: 3.2, bob: 0.60, roll: 0.70 },
    gold_dragon:    { scale: 1.12, sx: 1.18, sy: 0.88, wag: 1.32, freq: 0.78, wave: 4.3, bob: 0.80, roll: 0.80 },
    gold_koi:       { scale: 1.08, sx: 1.06, sy: 0.97, wag: 1.00, freq: 0.90, wave: 3.4, bob: 0.85, roll: 0.85 },
    honey_puffer:   { scale: 0.96, sx: 0.95, sy: 1.04, wag: 0.78, freq: 1.30, wave: 2.1, bob: 1.42, roll: 1.35 },
    moon_butterfly: { scale: 1.04, sx: 0.88, sy: 1.13, wag: 0.74, freq: 0.72, wave: 3.7, bob: 1.10, roll: 1.45 },
    crimson_lion:   { scale: 1.06, sx: 0.97, sy: 1.10, wag: 0.64, freq: 0.64, wave: 3.6, bob: 0.72, roll: 0.98 }
};

function styleOf(speciesId) {
    return STYLE[speciesId] || STYLE.gold_fish;
}

/* ---------------- 物种外形表 ----------------
 *   body        体型：bean 圆胖 / sleek 梭形 / ball 圆球 / disc 圆盘 / long 修长
 *   a / b       身体半长 / 半高（相对绘图基准 S）
 *   tail        尾型：heart / fan / veil / crescent / fork / curl / puff / moon / plume
 *   tailLen     尾长（×a）  spread 尾尖张开（×b）  notch 尾凹
 *   dorsal      背鳍：round / spike / veil / shark / sickle / crown / tuft / comb / crest
 *   dorsalH     背鳍高度（×b）
 *   anal        腹后鳍：{ style: veil|spike|sickle|plume, len }
 *   pectoral    胸鳍大小倍率；pectoralType：fan 普通 / wing 蝶翼 / plume 羽扇
 *   ventral     腹鳍「小脚」倍率（0 = 没有）
 *   eye         眼睛大小系数  eyeStyle：round / big / sparkle / cool / gold
 *   mouth       嘴型：smile / pout / teeth
 *   pat         花纹 id
 *   spines      河豚短刺数量   special：puff 鼓球 / fan 展鳍 / moon 月晕
 *   barbel      龙须    lure 灯珠    teeth 小尖牙
 */
var LOOK = {
    gold_fish: {
        body: 'bean', a: 0.44, b: 0.40, tail: 'heart', tailLen: 0.90, spread: 1.06, notch: 0.46,
        dorsal: 'round', dorsalH: 0.46, pectoral: 1.00, pectoralType: 'fan', ventral: 0.92,
        eye: 1.02, eyeStyle: 'round', mouth: 'smile', pat: null
    },
    blue_zebra: {
        body: 'bean', a: 0.45, b: 0.38, tail: 'fan', tailLen: 0.88, spread: 1.08, notch: 0.42,
        dorsal: 'round', dorsalH: 0.42, pectoral: 1.05, pectoralType: 'fan', ventral: 0.72,
        eye: 0.96, eyeStyle: 'round', mouth: 'smile', pat: 'stripe'
    },
    peach_koi: {
        body: 'long', a: 0.50, b: 0.37, tail: 'fan', tailLen: 0.92, spread: 1.00, notch: 0.46,
        dorsal: 'comb', dorsalH: 0.44, pectoral: 0.90, pectoralType: 'fan', ventral: 0.82,
        eye: 0.92, eyeStyle: 'round', mouth: 'smile', pat: 'koi'
    },
    reef_shark: {
        body: 'sleek', a: 0.60, b: 0.31, tail: 'crescent', tailLen: 0.70, spread: 0.92, notch: 0.62,
        dorsal: 'shark', dorsalH: 0.78, pectoral: 1.15, pectoralType: 'fan', ventral: 0,
        eye: 0.82, eyeStyle: 'cool', mouth: 'teeth', pat: 'shark', teeth: true
    },
    gold_lamp: {
        body: 'ball', a: 0.44, b: 0.42, tail: 'fan', tailLen: 0.78, spread: 0.98, notch: 0.34,
        dorsal: 'tuft', dorsalH: 0.32, pectoral: 0.88, pectoralType: 'fan', ventral: 0.58,
        eye: 1.05, eyeStyle: 'round', mouth: 'smile', pat: 'lamp', lure: true
    },
    violet: {
        body: 'bean', a: 0.42, b: 0.41, tail: 'curl', tailLen: 0.42, spread: 0.90, notch: 0.30,
        dorsal: 'round', dorsalH: 0.38, pectoral: 0.88, pectoralType: 'fan', ventral: 0.55,
        eye: 1.00, eyeStyle: 'sparkle', mouth: 'smile', pat: 'sugar'
    },
    jade: {
        body: 'long', a: 0.50, b: 0.39, tail: 'fan', tailLen: 0.94, spread: 1.06, notch: 0.44,
        dorsal: 'comb', dorsalH: 0.54, pectoral: 0.95, pectoralType: 'fan', ventral: 0.86,
        eye: 0.88, eyeStyle: 'round', mouth: 'smile', pat: 'kohaku', barbel: true
    },
    dusk_betta: {
        body: 'bean', a: 0.42, b: 0.40, tail: 'veil', tailLen: 1.26, spread: 1.24, notch: 0.34,
        dorsal: 'veil', dorsalH: 0.92, anal: { style: 'veil', len: 0.95 }, pectoral: 1.30,
        pectoralType: 'fan', ventral: 0.58, eye: 0.95, eyeStyle: 'round', mouth: 'smile', pat: 'sheen'
    },
    red_arrow: {
        body: 'sleek', a: 0.54, b: 0.31, tail: 'fork', tailLen: 0.78, spread: 0.88, notch: 0.58,
        dorsal: 'spike', dorsalH: 0.46, pectoral: 0.74, pectoralType: 'fan', ventral: 0.38,
        eye: 0.86, eyeStyle: 'cool', mouth: 'smile', pat: null
    },
    gold_dragon: {
        body: 'long', a: 0.58, b: 0.33, tail: 'veil', tailLen: 1.08, spread: 1.06, notch: 0.42,
        dorsal: 'crest', dorsalH: 0.62, anal: { style: 'spike', len: 0.50 }, pectoral: 0.95,
        pectoralType: 'fan', ventral: 0.48, eye: 0.84, eyeStyle: 'gold', mouth: 'smile', pat: 'scales', barbel: true
    },
    gold_koi: {
        body: 'long', a: 0.50, b: 0.39, tail: 'fan', tailLen: 1.02, spread: 1.06, notch: 0.46,
        dorsal: 'comb', dorsalH: 0.56, pectoral: 0.95, pectoralType: 'fan', ventral: 0.90,
        eye: 0.90, eyeStyle: 'gold', mouth: 'smile', pat: 'kohaku2', barbel: true
    },
    /* ---------- 0.28.0 新增：每个稀有度一种 ---------- */
    honey_puffer: {
        body: 'ball', a: 0.46, b: 0.43, tail: 'puff', tailLen: 0.46, spread: 0.82, notch: 0.28,
        dorsal: 'tuft', dorsalH: 0.28, pectoral: 0.72, pectoralType: 'fan', ventral: 0,
        eye: 0.90, eyeStyle: 'round', mouth: 'pout', pat: 'honey', spines: 12, special: 'puff'
    },
    moon_butterfly: {
        body: 'disc', a: 0.42, b: 0.48, tail: 'moon', tailLen: 0.42, spread: 0.70, notch: 0.30,
        dorsal: 'sickle', dorsalH: 0.92, anal: { style: 'sickle', len: 0.86 }, pectoral: 1.00,
        pectoralType: 'wing', ventral: 0, eye: 0.80, eyeStyle: 'big', mouth: 'smile', pat: 'mask', special: 'moon'
    },
    crimson_lion: {
        body: 'bean', a: 0.46, b: 0.38, tail: 'plume', tailLen: 0.80, spread: 1.02, notch: 0.42,
        dorsal: 'crown', dorsalH: 0.92, anal: { style: 'plume', len: 0.62 }, pectoral: 1.50,
        pectoralType: 'plume', ventral: 0, eye: 0.90, eyeStyle: 'gold', mouth: 'smile', pat: 'lion', special: 'fan'
    }
};

/* 合法体型（view-test 用） */
var BODIES = ['bean', 'sleek', 'ball', 'disc', 'long'];

/* ---------------- 每物种糖果配色（0.29 调亮调鲜：更接近马卡龙软糖） ---------------- */
var SKIN = {
    gold_fish:      { top: '#ffe3a6', main: '#ffa63c', deep: '#ef7a1e', belly: '#fff4dc', fin: '#ffc272', finDeep: '#ff8a2e', finTip: '#fff1d2', accent: '#ff6a2c' },
    blue_zebra:     { top: '#e8fbff', main: '#92e1f9', deep: '#48b2df', belly: '#f7feff', fin: '#c4f2fd', finDeep: '#66c9ec', finTip: '#f4fdff', accent: '#ffffff' },
    peach_koi:      { top: '#fff0f4', main: '#ffb9cd', deep: '#f288a7', belly: '#fffaf8', fin: '#ffc9d8', finDeep: '#f596b2', finTip: '#fff4f7', accent: '#ff86a4' },
    reef_shark:     { top: '#d6e6f2', main: '#9dbcd2', deep: '#6a8ca6', belly: '#f5fafc', fin: '#b0cade', finDeep: '#7496b0', finTip: '#eef6fb', accent: '#ffffff' },
    gold_lamp:      { top: '#fff6bf', main: '#ffd85e', deep: '#f0a828', belly: '#fffae0', fin: '#ffe88c', finDeep: '#f5b43a', finTip: '#fff8d6', accent: '#ffe27a' },
    violet:         { top: '#f1e2ff', main: '#c79bf7', deep: '#9a6bdb', belly: '#fbf5ff', fin: '#ddc2fc', finDeep: '#b184e8', finTip: '#f8f0ff', accent: '#ffe27a' },
    jade:           { top: '#fffdf8', main: '#fdf1ea', deep: '#ecd0ca', belly: '#ffffff', fin: '#ffdcd5', finDeep: '#f3aa9f', finTip: '#fff6f2', accent: '#ff6355' },
    dusk_betta:     { top: '#93b2f5', main: '#587fe0', deep: '#3448a2', belly: '#b3c8f8', fin: '#7d9fec', finDeep: '#4460bd', finTip: '#ccdbff', accent: '#7de0ff' },
    red_arrow:      { top: '#ffb09a', main: '#ff7059', deep: '#d8423a', belly: '#ffe6da', fin: '#ff9a80', finDeep: '#e65a4a', finTip: '#ffeadf', accent: '#ffd166' },
    gold_dragon:    { top: '#ffefb0', main: '#ffcf58', deep: '#dd9426', belly: '#fff7d6', fin: '#ffe07c', finDeep: '#e8aa3c', finTip: '#fff4c9', accent: '#ff7a3c' },
    gold_koi:       { top: '#fff3d2', main: '#ffd998', deep: '#de9648', belly: '#fff8e6', fin: '#ffd28e', finDeep: '#e39a46', finTip: '#fff0cc', accent: '#ff5f3c' },
    honey_puffer:   { top: '#fff8d8', main: '#ffe08c', deep: '#eab04a', belly: '#fffdf0', fin: '#ffeaa8', finDeep: '#f0b954', finTip: '#fffae2', accent: '#b96c2c' },
    moon_butterfly: { top: '#ffffff', main: '#e0f3ff', deep: '#8dc3ea', belly: '#ffffff', fin: '#bfe7ff', finDeep: '#5e9fdc', finTip: '#f4fcff', accent: '#2a3b98' },
    crimson_lion:   { top: '#fffbf5', main: '#fff1e4', deep: '#f2c2ac', belly: '#fffefb', fin: '#ff9268', finDeep: '#e8492c', finTip: '#ffd9b4', accent: '#ef4529' }
};

/* 进化阶染色：阶数越高越往赤金靠 */
function skinOf(sp, evo) {
    var base = SKIN[sp.id];
    if (!base) {
        var pair = PALETTE[sp.palette] || PALETTE[0];
        base = {
            top: mix(pair[0], '#ffffff', 0.45), main: pair[0], deep: pair[1],
            belly: mix(pair[0], '#ffffff', 0.8), fin: mix(pair[0], '#ffffff', 0.25),
            finDeep: pair[1], finTip: mix(pair[0], '#ffffff', 0.6), accent: pair[1]
        };
    }
    if (!evo) return base;
    var k = evo >= 3 ? 0.34 : 0.18;
    return {
        top: mix(base.top, '#fff3c4', k * 0.6),
        main: mix(base.main, evo >= 3 ? '#ffc45a' : '#ffe0a0', k),
        deep: mix(base.deep, evo >= 3 ? '#c9651f' : '#d08a2e', k * 0.7),
        belly: base.belly,
        fin: mix(base.fin, evo >= 3 ? '#ffb347' : '#ffe2a6', k),
        finDeep: mix(base.finDeep, '#d27a20', k * 0.6),
        finTip: mix(base.finTip, evo >= 3 ? '#ffe6a8' : '#fff4d6', k),
        accent: evo >= 3 ? '#ff5a2e' : mix(base.accent, '#ff6a3d', k * 0.5)
    };
}

/* ---------------- 颜色小工具 ---------------- */

function rgbOf(hex) {
    if (hex.indexOf('rgb') === 0) {
        var m = hex.match(/\d+/g) || [0, 0, 0];
        return [Number(m[0]) || 0, Number(m[1]) || 0, Number(m[2]) || 0];
    }
    var s = hex.replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

/* c1 向 c2 混合，t=0 全 c1 */
function mix(c1, c2, t) {
    if (c1 === c2 || t <= 0) return c1;
    var x = rgbOf(c1);
    var y = rgbOf(c2);
    return 'rgb(' +
        Math.round(x[0] + (y[0] - x[0]) * t) + ',' +
        Math.round(x[1] + (y[1] - x[1]) * t) + ',' +
        Math.round(x[2] + (y[2] - x[2]) * t) + ')';
}

/* ---------------- 身体轮廓（5 种） ---------------- */

function bodyPath(ctx, a, b, form) {
    ctx.beginPath();
    if (form === 'ball') {
        /* 圆球（河豚 / 金灯）：接近正圆，尾根略收 */
        ctx.moveTo(a, 0);
        ctx.bezierCurveTo(a, -b * 0.56, a * 0.56, -b, -a * 0.02, -b);
        ctx.bezierCurveTo(-a * 0.58, -b, -a * 0.88, -b * 0.56, -a * 0.88, 0);
        ctx.bezierCurveTo(-a * 0.88, b * 0.56, -a * 0.58, b, -a * 0.02, b);
        ctx.bezierCurveTo(a * 0.56, b, a, b * 0.56, a, 0);
    } else if (form === 'disc') {
        /* 圆盘（蝶鱼）：高而扁的圆盘，尾柄处收窄 */
        ctx.moveTo(a, 0);
        ctx.bezierCurveTo(a, -b * 0.50, a * 0.50, -b, 0, -b);
        ctx.bezierCurveTo(-a * 0.52, -b, -a * 0.80, -b * 0.52, -a * 0.78, -b * 0.08);
        ctx.lineTo(-a * 0.78, b * 0.08);
        ctx.bezierCurveTo(-a * 0.80, b * 0.52, -a * 0.52, b, 0, b);
        ctx.bezierCurveTo(a * 0.50, b, a, b * 0.50, a, 0);
    } else if (form === 'sleek') {
        /* 梭形（鲨鱼 / 红箭）：尖头细尾 */
        ctx.moveTo(a, 0);
        ctx.bezierCurveTo(a * 0.97, -b * 0.36, a * 0.58, -b * 0.98, a * 0.04, -b);
        ctx.bezierCurveTo(-a * 0.38, -b, -a * 0.72, -b * 0.56, -a * 0.86, -b * 0.16);
        ctx.lineTo(-a * 0.86, b * 0.16);
        ctx.bezierCurveTo(-a * 0.72, b * 0.56, -a * 0.38, b, a * 0.04, b);
        ctx.bezierCurveTo(a * 0.58, b * 0.98, a * 0.97, b * 0.36, a, 0);
    } else if (form === 'long') {
        /* 修长（鲤 / 龙）：长身、缓弧背、窄尾根 */
        ctx.moveTo(a, 0);
        ctx.bezierCurveTo(a * 0.98, -b * 0.42, a * 0.64, -b * 0.92, a * 0.10, -b * 0.96);
        ctx.bezierCurveTo(-a * 0.36, -b, -a * 0.72, -b * 0.62, -a * 0.88, -b * 0.16);
        ctx.lineTo(-a * 0.88, b * 0.16);
        ctx.bezierCurveTo(-a * 0.72, b * 0.62, -a * 0.36, b, a * 0.10, b * 0.96);
        ctx.bezierCurveTo(a * 0.64, b * 0.92, a * 0.98, b * 0.42, a, 0);
    } else {
        /* bean 圆胖豆子（金鱼 / 蓝泡泡 / 紫罗兰 / 斗鱼 / 狮子鱼） */
        ctx.moveTo(a, 0);
        ctx.bezierCurveTo(a, -b * 0.40, a * 0.80, -b * 0.92, a * 0.26, -b * 1.02);
        ctx.bezierCurveTo(-a * 0.26, -b * 1.04, -a * 0.74, -b * 0.56, -a * 0.86, -b * 0.10);
        ctx.lineTo(-a * 0.86, b * 0.10);
        ctx.bezierCurveTo(-a * 0.74, b * 0.56, -a * 0.26, b * 1.04, a * 0.26, b * 1.02);
        ctx.bezierCurveTo(a * 0.80, b * 0.92, a, b * 0.40, a, 0);
    }
    ctx.closePath();
}

/* ---------------- 背鳍（原点在背线中点，向上画） ---------------- */

function dorsalPath(ctx, a, b, lk) {
    ctx.beginPath();
    var dh = lk.dorsalH || 0.4;
    if (lk.dorsal === 'shark') {
        /* 0.29 超萌：小鲨鱼的背鳍变短变圆钝（原来像一把大尖刀） */
        ctx.moveTo(a * 0.22, b * 0.08);
        ctx.quadraticCurveTo(a * 0.10, -b * dh * 0.72, -a * 0.06, -b * dh * 1.34);
        ctx.quadraticCurveTo(-a * 0.20, -b * dh * 0.80, -a * 0.34, b * 0.04);
        ctx.closePath();
    } else if (lk.dorsal === 'spike') {
        ctx.moveTo(a * 0.24, b * 0.06);
        ctx.quadraticCurveTo(a * 0.06, -b * dh * 0.72, -a * 0.10, -b * dh * 1.25);
        ctx.quadraticCurveTo(-a * 0.22, -b * dh * 0.58, -a * 0.38, b * 0.04);
        ctx.closePath();
    } else if (lk.dorsal === 'veil') {
        ctx.moveTo(a * 0.26, b * 0.06);
        ctx.bezierCurveTo(a * 0.14, -b * dh * 0.90, -a * 0.02, -b * dh * 1.42, -a * 0.26, -b * dh * 1.30);
        ctx.bezierCurveTo(-a * 0.44, -b * dh * 1.18, -a * 0.58, -b * dh * 0.62, -a * 0.52, b * 0.04);
        ctx.closePath();
    } else if (lk.dorsal === 'comb') {
        /* 帆背（鲤）：前高后低，后缘带小锯齿感 */
        ctx.moveTo(a * 0.28, b * 0.06);
        ctx.bezierCurveTo(a * 0.20, -b * dh * 0.78, a * 0.06, -b * dh * 1.22, -a * 0.08, -b * dh * 1.20);
        ctx.quadraticCurveTo(-a * 0.20, -b * dh * 0.92, -a * 0.26, -b * dh * 0.72);
        ctx.quadraticCurveTo(-a * 0.36, -b * dh * 0.48, -a * 0.44, b * 0.04);
        ctx.closePath();
    } else if (lk.dorsal === 'tuft') {
        /* 小圆鳍（河豚 / 金灯）：靠后的小扇片 */
        ctx.moveTo(a * 0.06, b * 0.06);
        ctx.bezierCurveTo(a * 0.00, -b * dh * 1.10, -a * 0.20, -b * dh * 1.26, -a * 0.26, -b * dh * 0.72);
        ctx.quadraticCurveTo(-a * 0.30, -b * dh * 0.30, -a * 0.28, b * 0.04);
        ctx.closePath();
    } else if (lk.dorsal === 'crest') {
        /* 棘背（金龙）：一排向后倒的小棘 */
        ctx.moveTo(a * 0.22, b * 0.06);
        for (var c = 0; c < 4; c++) {
            var x0 = a * (0.20 - c * 0.17);
            var x1 = x0 - a * 0.10;
            var hh = b * dh * (0.95 - c * 0.16);
            ctx.quadraticCurveTo(x0 - a * 0.02, -hh, x1, -hh * 0.72);
            ctx.quadraticCurveTo(x1 + a * 0.02, -hh * 0.34, x1 - a * 0.04, b * 0.04);
        }
        ctx.closePath();
    } else {
        ctx.moveTo(a * 0.26, b * 0.06);
        ctx.bezierCurveTo(a * 0.18, -b * dh * 0.86, a * 0.04, -b * dh * 1.24, -a * 0.10, -b * dh * 1.16);
        ctx.bezierCurveTo(-a * 0.26, -b * dh * 1.06, -a * 0.38, -b * dh * 0.52, -a * 0.34, b * 0.04);
        ctx.closePath();
    }
}

/* ---------------- 尾鳍（原点在尾柄，向 -x 画） ---------------- */

function tailPath(ctx, a, b, lk, lag) {
    ctx.beginPath();
    var tl = a * lk.tailLen;
    var sp = b * lk.spread;
    var bend = lag * b * 0.16;
    var nx = -tl * (1 - lk.notch);

    if (lk.tail === 'crescent') {
        ctx.moveTo(0, -b * 0.22);
        ctx.quadraticCurveTo(-tl * 0.45, -sp * 0.72, -tl * 0.92, -sp * 1.18 + bend);
        ctx.quadraticCurveTo(-tl * 0.54, -sp * 0.30, -tl * 0.36, bend * 0.25);
        ctx.quadraticCurveTo(-tl * 0.56, sp * 0.30, -tl * 1.02, sp * 0.86 + bend);
        ctx.quadraticCurveTo(-tl * 0.46, sp * 0.56, 0, b * 0.22);
        ctx.closePath();
    } else if (lk.tail === 'fork') {
        ctx.moveTo(0, -b * 0.20);
        ctx.quadraticCurveTo(-tl * 0.48, -sp * 0.40, -tl, -sp + bend);
        ctx.quadraticCurveTo(-tl * 0.52, -sp * 0.16, nx * 0.9, bend * 0.25);
        ctx.quadraticCurveTo(-tl * 0.52, sp * 0.16, -tl, sp + bend);
        ctx.quadraticCurveTo(-tl * 0.48, sp * 0.40, 0, b * 0.20);
        ctx.closePath();
    } else if (lk.tail === 'veil') {
        ctx.moveTo(0, -b * 0.24);
        ctx.bezierCurveTo(-tl * 0.24, -sp * 0.72, -tl * 0.62, -sp * 1.06, -tl * 0.98, -sp + bend);
        ctx.bezierCurveTo(-tl * 0.92, -sp * 0.52, -tl * 0.76, -sp * 0.26, nx, bend * 0.3);
        ctx.bezierCurveTo(-tl * 0.76, sp * 0.26, -tl * 0.92, sp * 0.52, -tl * 0.98, sp + bend);
        ctx.bezierCurveTo(-tl * 0.62, sp * 1.06, -tl * 0.24, sp * 0.72, 0, b * 0.24);
        ctx.closePath();
    } else if (lk.tail === 'puff') {
        /* 河豚小扇尾：圆钝的三瓣小扇 */
        ctx.moveTo(0, -b * 0.16);
        ctx.bezierCurveTo(-tl * 0.30, -sp * 0.62, -tl * 0.86, -sp * 0.78, -tl, -sp * 0.30 + bend);
        ctx.quadraticCurveTo(-tl * 0.74, bend * 0.5, -tl, sp * 0.30 + bend);
        ctx.bezierCurveTo(-tl * 0.86, sp * 0.78, -tl * 0.30, sp * 0.62, 0, b * 0.16);
        ctx.closePath();
    } else if (lk.tail === 'plume') {
        /* 狮子鱼火焰扇尾：后缘三瓣波浪 */
        ctx.moveTo(0, -b * 0.20);
        ctx.bezierCurveTo(-tl * 0.26, -sp * 0.74, -tl * 0.66, -sp * 1.06, -tl * 0.96, -sp * 0.84 + bend);
        ctx.quadraticCurveTo(-tl * 1.14, -sp * 0.48 + bend, -tl * 0.82, -sp * 0.14 + bend * 0.5);
        ctx.quadraticCurveTo(-tl * 1.16, -sp * 0.06 + bend, -tl * 1.00, sp * 0.26 + bend * 0.7);
        ctx.quadraticCurveTo(-tl * 1.14, sp * 0.62 + bend, -tl * 0.94, sp * 0.86 + bend);
        ctx.bezierCurveTo(-tl * 0.66, sp * 1.06, -tl * 0.26, sp * 0.74, 0, b * 0.20);
        ctx.closePath();
    } else {
        /* heart / fan */
        ctx.moveTo(0, -b * 0.24);
        ctx.bezierCurveTo(-tl * 0.22, -sp * 0.70, -tl * 0.60, -sp * 1.00, -tl, -sp + bend);
        ctx.bezierCurveTo(-tl * 0.80, -sp * 0.60, nx - a * 0.04, -sp * 0.24, nx, bend * 0.35);
        ctx.bezierCurveTo(nx - a * 0.04, sp * 0.24, -tl * 0.80, sp * 0.60, -tl, sp + bend);
        ctx.bezierCurveTo(-tl * 0.60, sp * 1.00, -tl * 0.22, sp * 0.70, 0, b * 0.24);
        ctx.closePath();
    }
}

/* 紫罗兰的卷尾：由粗到细的螺旋软糖（先整条描墨边，再上色） */
function drawCurlTail(ctx, a, b, lk, skin, sw, lw) {
    var tl = a * lk.tailLen;
    var segs = 18;
    var r0 = tl;
    var cx = -tl;
    var pts = [];
    for (var i = 0; i <= segs; i++) {
        var u = i / segs;
        var ang = u * Math.PI * 2.15;
        var rr = r0 * (1 - 0.72 * u);
        pts.push([cx + Math.cos(ang) * rr, Math.sin(ang) * rr + sw * b * 0.05]);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var pass = 0; pass < 2; pass++) {
        for (var k = 0; k < segs; k++) {
            var uu = (k + 0.5) / segs;
            var w = b * (0.42 - 0.30 * uu);
            ctx.beginPath();
            ctx.moveTo(pts[k][0], pts[k][1]);
            ctx.lineTo(pts[k + 1][0], pts[k + 1][1]);
            if (pass === 0) {
                ctx.strokeStyle = INK;
                ctx.lineWidth = w + lw * 1.7;
            } else {
                var tt = Math.min(1, k / (segs - 1) * 1.15);
                ctx.strokeStyle = mix(skin.finDeep, skin.finTip, tt);
                ctx.lineWidth = Math.max(0.8, w);
            }
            ctx.stroke();
        }
    }
    /* 卷尾尖上的糖珠 */
    var tip = pts[segs];
    ctx.beginPath();
    ctx.arc(tip[0], tip[1], Math.max(1.6, b * 0.08), 0, 6.2832);
    ctx.fillStyle = '#fff3c8';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1, lw * 0.6);
    ctx.stroke();
}

/* 月光蝶鱼的尾：小尾扇 + 两条会飘的细长尾丝 */
function drawMoonTail(ctx, a, b, lk, skin, sw, lw, t, ph) {
    var tl = a * 0.44;
    ctx.beginPath();
    ctx.moveTo(0, -b * 0.13);
    ctx.bezierCurveTo(-tl * 0.40, -b * 0.42, -tl * 0.94, -b * 0.48, -tl, -b * 0.14);
    ctx.quadraticCurveTo(-tl * 0.78, 0, -tl, b * 0.14);
    ctx.bezierCurveTo(-tl * 0.94, b * 0.48, -tl * 0.40, b * 0.42, 0, b * 0.13);
    ctx.closePath();
    var tg = ctx.createLinearGradient(0, 0, -tl, 0);
    U.stop(tg, 0, skin.finDeep);
    U.stop(tg, 0.5, skin.fin);
    U.stop(tg, 1, skin.finTip);
    ctx.fillStyle = tg || skin.fin;
    ctx.fill();
    ctx.strokeStyle = U.hexA(INK, 0.72);
    ctx.lineWidth = Math.max(1.2, lw * 0.7);
    ctx.lineJoin = 'round';
    ctx.stroke();

    var len = a * 1.35;
    for (var s = -1; s <= 1; s += 2) {
        var seg = 10;
        var pts = [];
        for (var i = 0; i <= seg; i++) {
            var u = i / seg;
            var px = -tl * 0.55 - u * len;
            var py = s * (b * 0.05 + u * b * 0.30) +
                Math.sin(u * 4.4 - t * 3.2 + ph + s * 1.2) * b * 0.26 * u + sw * b * 0.10 * u;
            pts.push([px, py]);
        }
        for (var pass = 0; pass < 3; pass++) {
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (i = 1; i <= seg; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            if (pass === 0) {
                ctx.strokeStyle = INK;
                ctx.lineWidth = Math.max(1.4, lw * 0.85);
            } else if (pass === 1) {
                ctx.strokeStyle = '#79b3e4';
                ctx.lineWidth = Math.max(1.4, lw * 0.5);
            } else {
                ctx.strokeStyle = 'rgba(255,255,255,0.78)';
                ctx.lineWidth = Math.max(0.8, lw * 0.18);
            }
            ctx.stroke();
        }
    }
}

/* 镰刀形大帆鳍（月光蝶鱼的背鳍 / 臀鳍）：原点在鳍根（身体边缘），dir = -1 向上 / +1 向下
 * 前缘鼓起、后缘内凹，像一片向后飘的月牙纱帆。 */
function sickleH(b, len) {
    return b * (0.55 + len * 0.95);
}

function sicklePath(ctx, a, b, len, dir) {
    ctx.beginPath();
    var H = sickleH(b, len);
    var tipX = -a * (0.50 + len * 0.42);
    var tipY = dir * H;
    ctx.moveTo(a * 0.30, dir * b * 0.04);
    ctx.bezierCurveTo(a * 0.12, dir * H * 0.55, -a * 0.08, dir * H * 0.95, tipX, tipY);
    ctx.bezierCurveTo(-a * (0.22 + len * 0.24), dir * H * 0.58, -a * 0.42, dir * H * 0.10, -a * 0.44, -dir * b * 0.02);
    ctx.closePath();
}

function drawSickleFin(ctx, a, b, len, dir, skin, lw, detail) {
    sicklePath(ctx, a, b, len, dir);
    var H = sickleH(b, len);
    var tipX = -a * (0.50 + len * 0.42);
    var tipY = dir * H;
    var g = ctx.createLinearGradient(0, 0, tipX, tipY);
    U.stop(g, 0, skin.finDeep);
    U.stop(g, 0.42, skin.fin);
    U.stop(g, 0.82, skin.finTip);
    U.stop(g, 1, 'rgba(255,255,255,0.95)');
    ctx.fillStyle = g || skin.fin;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw * 0.85;
    ctx.lineJoin = 'round';
    ctx.stroke();
    if (detail) {
        /* 鳍条：从根部往外扇形散开 */
        ctx.strokeStyle = U.hexA(INK, 0.13);
        ctx.lineWidth = Math.max(1, a * 0.028);
        ctx.lineCap = 'round';
        for (var r = -1; r <= 1; r++) {
            var k = 0.42 + (r + 1) * 0.22;
            ctx.beginPath();
            ctx.moveTo(a * (0.16 - (r + 1) * 0.14), dir * b * 0.02);
            ctx.quadraticCurveTo(
                -a * 0.10, dir * H * (0.32 + k * 0.20),
                tipX * (0.80 + 0.06 * r) - a * 0.06 * r, dir * H * (0.40 + k * 0.52)
            );
            ctx.stroke();
        }
        /* 前缘的月白高光 */
        ctx.strokeStyle = 'rgba(255,255,255,0.72)';
        ctx.lineWidth = Math.max(1.2, lw * 0.5);
        ctx.beginPath();
        ctx.moveTo(a * 0.26, dir * b * 0.02);
        ctx.bezierCurveTo(a * 0.10, dir * H * 0.50, -a * 0.08, dir * H * 0.90, tipX * 0.96, tipY * 0.96);
        ctx.stroke();
    }
}

/* 狮子鱼毒棘冠：从背线放射出去的一排火焰状长棘，棘尖带小圆珠 */
function drawCrown(ctx, a, b, lk, skin, lw, t, spread) {
    var n = 6;
    for (var i = 0; i < n; i++) {
        var u = i / (n - 1);
        var bx = a * (0.24 - u * 0.56);
        var by = -b * 0.76;
        var baseAng = -Math.PI / 2 - (u - 0.34) * 1.10;
        var sway = Math.sin(t * 2.0 + i * 0.7) * 0.035 + Math.sin(t * 3.2 + i) * 0.055 * spread;
        var ang = baseAng - sway;
        var len = b * (0.66 + 0.46 * u) * (0.86 + 0.28 * spread);
        var bend = -0.34 - 0.10 * u;
        var dx = Math.cos(ang), dy = Math.sin(ang);
        var px = -dy, py = dx;
        var w0 = Math.max(2.2, b * 0.26);
        var tx = bx + Math.cos(ang + bend * 1.3) * len;
        var ty = by + Math.sin(ang + bend * 1.3) * len;
        var cx = bx + Math.cos(ang + bend * 0.45) * len * 0.52;
        var cy = by + Math.sin(ang + bend * 0.45) * len * 0.52;
        ctx.beginPath();
        ctx.moveTo(bx + px * w0 * 0.5, by + py * w0 * 0.5);
        ctx.quadraticCurveTo(cx + px * w0 * 0.62, cy + py * w0 * 0.62, tx, ty);
        ctx.quadraticCurveTo(cx - px * w0 * 0.62, cy - py * w0 * 0.62, bx - px * w0 * 0.5, by - py * w0 * 0.5);
        ctx.closePath();
        var g = ctx.createLinearGradient(bx, by, tx, ty);
        U.stop(g, 0, skin.finDeep);
        U.stop(g, 0.55, skin.fin);
        U.stop(g, 0.9, skin.finTip);
        ctx.fillStyle = g || skin.fin;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.2, lw * 0.8);
        ctx.lineJoin = 'round';
        ctx.stroke();
        /* 中脉 */
        ctx.strokeStyle = U.hexA(INK, 0.2);
        ctx.lineWidth = Math.max(1, lw * 0.4);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(cx, cy, tx * 0.96 + bx * 0.04, ty * 0.96 + by * 0.04);
        ctx.stroke();
        /* 棘尖圆珠 */
        ctx.beginPath();
        ctx.arc(tx, ty, Math.max(1.5, b * 0.075), 0, 6.2832);
        ctx.fillStyle = '#ffe2b8';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1, lw * 0.6);
        ctx.stroke();
    }
}

/* 狮子鱼的羽状大扇胸鳍：从原点向后（-x）呈扇形展开，每根鳍条末端带圆点 */
function drawFanFin(ctx, a, b, skin, lw, spread, t, ph, sc) {
    var n = 7;
    var span = 1.00 + 0.95 * spread;
    var lenBase = a * (0.72 + 0.34 * spread) * sc;
    var w = Math.max(1.6, a * 0.088 * sc);
    for (var i = 0; i < n; i++) {
        var u = i / (n - 1);
        var ang = Math.PI - span / 2 + span * u + Math.sin(t * 2.1 + ph + i * 0.55) * 0.035;
        var len = lenBase * (0.74 + 0.34 * Math.sin(u * Math.PI));
        ctx.save();
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.42, -w * 1.75, len * 0.94, -w * 1.05);
        ctx.quadraticCurveTo(len * 1.06, 0, len * 0.94, w * 1.05);
        ctx.quadraticCurveTo(len * 0.42, w * 1.75, 0, 0);
        ctx.closePath();
        var g = ctx.createLinearGradient(0, 0, len, 0);
        U.stop(g, 0, skin.finDeep);
        U.stop(g, 0.55, skin.fin);
        U.stop(g, 1, skin.finTip);
        ctx.fillStyle = g || skin.fin;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.2, lw * 0.72);
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.strokeStyle = U.hexA(INK, 0.16);
        ctx.lineWidth = Math.max(1, lw * 0.34);
        ctx.beginPath();
        ctx.moveTo(len * 0.10, 0);
        ctx.lineTo(len * 0.82, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(len * 0.88, 0, Math.max(1.6, w * 0.62), 0, 6.2832);
        ctx.fillStyle = '#fff3e2';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1, lw * 0.52);
        ctx.stroke();
        ctx.restore();
    }
    ctx.beginPath();
    U.ellipse(ctx, 0, 0, a * 0.10 * sc + 2, b * 0.14 * sc + 2, 0);
    ctx.fillStyle = skin.fin;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.2, lw * 0.72);
    ctx.stroke();
}

/* ---------------- 腹后鳍（臀鳍）：veil 纱 / spike 棘 / sickle 镰刀 / plume 火焰 ---------------- */

function drawAnalFin(ctx, a, b, lk, skin, lw, ang, detail) {
    var an = lk.anal;
    if (!an) return;
    var len = an.len || 0.6;
    ctx.save();
    if (an.style === 'sickle') {
        ctx.translate(-a * 0.04, b * 0.82);
        ctx.rotate(-ang);
        drawSickleFin(ctx, a, b, len, 1, skin, lw, detail);
    } else if (an.style === 'veil') {
        ctx.translate(-a * 0.14, b * 0.80);
        ctx.rotate(ang * 0.7);
        ctx.beginPath();
        ctx.moveTo(a * 0.26, -b * 0.04);
        ctx.bezierCurveTo(a * 0.10, b * len * 0.70, -a * 0.18, b * len * 1.02, -a * 0.56, b * len * 0.86);
        ctx.bezierCurveTo(-a * 0.66, b * len * 0.52, -a * 0.50, b * len * 0.22, -a * 0.34, -b * 0.02);
        ctx.closePath();
        var g = ctx.createLinearGradient(0, 0, -a * 0.3, b * len);
        U.stop(g, 0, skin.finDeep);
        U.stop(g, 0.55, skin.fin);
        U.stop(g, 1, skin.finTip);
        ctx.fillStyle = g || skin.fin;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = lw * 0.85;
        ctx.lineJoin = 'round';
        ctx.stroke();
        if (detail) {
            ctx.strokeStyle = U.hexA(INK, 0.14);
            ctx.lineWidth = Math.max(1, a * 0.03);
            ctx.lineCap = 'round';
            for (var r = -1; r <= 1; r++) {
                ctx.beginPath();
                ctx.moveTo(a * 0.14, b * 0.04);
                ctx.quadraticCurveTo(-a * 0.10, b * len * (0.50 + r * 0.10), -a * 0.48, b * len * (0.72 + r * 0.08));
                ctx.stroke();
            }
        }
    } else if (an.style === 'plume') {
        ctx.translate(-a * 0.18, b * 0.78);
        ctx.rotate(0.20 + ang * 0.6);
        var sp = b * len * 1.10;
        ctx.beginPath();
        ctx.moveTo(a * 0.24, -b * 0.04);
        ctx.bezierCurveTo(a * 0.04, sp * 0.50, -a * 0.16, sp * 0.96, -a * 0.46, sp * 0.84);
        ctx.quadraticCurveTo(-a * 0.62, sp * 0.54, -a * 0.40, sp * 0.28);
        ctx.quadraticCurveTo(-a * 0.64, sp * 0.08, -a * 0.38, -b * 0.08);
        ctx.closePath();
        var pg = ctx.createLinearGradient(0, 0, -a * 0.3, sp);
        U.stop(pg, 0, skin.finDeep);
        U.stop(pg, 0.5, skin.fin);
        U.stop(pg, 1, skin.finTip);
        ctx.fillStyle = pg || skin.fin;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = lw * 0.82;
        ctx.lineJoin = 'round';
        ctx.stroke();
        if (detail) {
            ctx.strokeStyle = U.hexA(INK, 0.14);
            ctx.lineWidth = Math.max(1, a * 0.026);
            ctx.lineCap = 'round';
            for (var pi = 0; pi < 3; pi++) {
                ctx.beginPath();
                ctx.moveTo(a * 0.12, b * 0.02);
                ctx.quadraticCurveTo(-a * 0.10, sp * (0.42 + pi * 0.14), -a * (0.30 + pi * 0.06), sp * (0.72 - pi * 0.10));
                ctx.stroke();
            }
        }
    } else {
        ctx.translate(-a * 0.12, b * 0.82);
        ctx.rotate(ang * 0.8);
        ctx.beginPath();
        ctx.moveTo(a * 0.22, 0);
        ctx.quadraticCurveTo(a * 0.02, b * len * 0.90, -a * 0.32, b * len * 0.74);
        ctx.quadraticCurveTo(-a * 0.18, b * len * 0.34, -a * 0.26, 0);
        ctx.closePath();
        var sg = ctx.createLinearGradient(0, 0, -a * 0.2, b * len);
        U.stop(sg, 0, skin.finDeep);
        U.stop(sg, 0.6, skin.fin);
        U.stop(sg, 1, skin.finTip);
        ctx.fillStyle = sg || skin.fin;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = lw * 0.85;
        ctx.lineJoin = 'round';
        ctx.stroke();
    }
    ctx.restore();
}

/* ---------------- 胸鳍（原点在胸鳍根，拍动） ---------------- */

function drawPectoral(ctx, a, b, lk, skin, ang, lw) {
    var k = (lk.pectoral == null ? 1 : lk.pectoral) * 1.14;   /* 0.29 超萌：小鳍加厚变圆 */
    if (!k) return;
    var wing = lk.pectoralType === 'wing';
    ctx.save();
    ctx.translate(a * (wing ? 0.10 : 0.06), b * (wing ? 0.36 : 0.26));
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    if (wing) {
        ctx.bezierCurveTo(-a * 0.10, b * 0.36 * k, -a * 0.30, b * 0.52 * k, -a * 0.40 * k, b * 0.34 * k);
        ctx.bezierCurveTo(-a * 0.38 * k, b * 0.14 * k, -a * 0.18, b * 0.02, 0, 0);
    } else {
        /* 圆钝的小花瓣鳍 */
        ctx.bezierCurveTo(-a * 0.05, b * 0.26 * k, -a * 0.19, b * 0.49 * k, -a * 0.32 * k, b * 0.37 * k);
        ctx.bezierCurveTo(-a * 0.34 * k, b * 0.16 * k, -a * 0.15, b * 0.03, 0, 0);
    }
    ctx.closePath();
    var g = ctx.createLinearGradient(0, 0, -a * 0.52 * k, b * 0.58 * k);
    U.stop(g, 0, skin.finDeep);
    U.stop(g, 0.55, skin.fin);
    U.stop(g, 1, skin.finTip);
    ctx.save();
    ctx.globalAlpha = 0.96;
    ctx.fillStyle = g || skin.fin;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw * 0.86;
    ctx.lineJoin = 'round';
    ctx.stroke();
    /* 鳍面高光 */
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(1, lw * 0.42);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-a * 0.08, b * 0.10 * k);
    ctx.quadraticCurveTo(-a * 0.16, b * 0.26 * k, -a * 0.24 * k, b * 0.32 * k);
    ctx.stroke();
    ctx.restore();
}

/* ---------------- 腹鳍「小脚」（两条小鳍交替划水） ---------------- */

function drawVentral(ctx, a, b, lk, skin, lw, wt) {
    var k = lk.ventral ? lk.ventral * 1.12 : 0;   /* 0.29 超萌：小脚更圆更明显 */
    if (!k) return;
    for (var i = 0; i < 2; i++) {
        var fx = a * (0.06 - i * 0.22);
        var fy = b * 0.90;
        var sw = Math.sin(wt * 0.95 + i * Math.PI) * 0.22;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(sw);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(a * 0.04 * k, b * 0.24 * k, -a * 0.06 * k, b * 0.38 * k, -a * 0.19 * k, b * 0.28 * k);
        ctx.bezierCurveTo(-a * 0.21 * k, b * 0.13 * k, -a * 0.09 * k, b * 0.02 * k, 0, 0);
        ctx.closePath();
        var g = ctx.createLinearGradient(0, 0, -a * 0.16 * k, b * 0.30 * k);
        U.stop(g, 0, skin.finDeep);
        U.stop(g, 0.55, skin.fin);
        U.stop(g, 1, skin.finTip);
        ctx.fillStyle = g || skin.fin;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = lw * 0.8;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
    }
}

/* ---------------- 河豚短刺（鼓球时竖起） ---------------- */

var SPIKE_ANG = [0.60, 0.90, 1.26, 1.62, 1.96, 2.30];

function drawSpines(ctx, a, b, lk, skin, lw, puff) {
    var n = SPIKE_ANG.length;
    var baseW = b * 0.17;
    var len = b * (0.13 + 0.40 * puff);
    for (var side = -1; side <= 1; side += 2) {
        for (var i = 0; i < n; i++) {
            var th = SPIKE_ANG[i] * side;
            var cs = Math.cos(th), sn = Math.sin(th);
            var bx = cs * a * 0.90, by = sn * b * 0.90;
            var tx = bx + cs * len, ty = by + sn * len;
            var px = -sn * baseW, py = cs * baseW;
            ctx.beginPath();
            ctx.moveTo(bx + px, by + py);
            ctx.quadraticCurveTo(bx + cs * len * 0.8 + px * 0.45, by + sn * len * 0.8 + py * 0.45, tx, ty);
            ctx.quadraticCurveTo(bx + cs * len * 0.8 - px * 0.45, by + sn * len * 0.8 - py * 0.45, bx - px, by - py);
            ctx.closePath();
            ctx.fillStyle = mix(skin.fin, skin.belly, 0.25);
            ctx.fill();
            ctx.strokeStyle = INK;
            ctx.lineWidth = lw * 0.72;
            ctx.lineJoin = 'round';
            ctx.stroke();
        }
    }
}

/* ---------------- 花纹（裁在身体轮廓里画） ---------------- */

function crescentPath(ctx, cx, cy, r, rot) {
    ctx.beginPath();
    var a0 = 0.42, a1 = Math.PI * 2 - 0.42;
    ctx.arc(cx, cy, r, a0 + rot, a1 + rot);
    ctx.arc(cx + r * 0.42, cy - r * 0.04, r * 0.86, a1 - 0.18 + rot, a0 + 0.18 + rot, true);
    ctx.closePath();
}

function drawPattern(ctx, sp, a, b, lk, skin, detail, t) {
    var i, x, y, r, c;
    if (lk.pat === 'stripe') {
        /* 蓝泡泡：白色斑马竖纹 + 小水泡圈 */
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        for (i = 0; i < 3; i++) {
            x = a * (0.14 - i * 0.27);
            ctx.beginPath();
            U.ellipse(ctx, x, 0, a * 0.055, b * 0.90, -0.10);
            ctx.fill();
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = Math.max(1, a * 0.035);
        x = a * 0.26;
        y = b * 0.30;
        ctx.beginPath();
        ctx.arc(x, y, b * 0.12, 0, 6.2832);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x - a * 0.14, y + b * 0.22, b * 0.075, 0, 6.2832);
        ctx.stroke();
    } else if (lk.pat === 'koi') {
        /* 桃花鲤：粉色花瓣斑 + 一朵五瓣小桃花 */
        ctx.fillStyle = U.hexA(skin.accent, 0.72);
        ctx.beginPath(); U.ellipse(ctx, -a * 0.12, -b * 0.46, a * 0.26, b * 0.24, 0); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, a * 0.38, -b * 0.52, a * 0.15, b * 0.16, 0); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.50, b * 0.14, a * 0.15, b * 0.18, 0); ctx.fill();
        if (detail) {
            var fx = a * 0.14, fy = b * 0.16, fr = b * 0.075;
            ctx.fillStyle = 'rgba(255,255,255,0.86)';
            for (i = 0; i < 5; i++) {
                var fa = i * Math.PI * 2 / 5 - Math.PI / 2;
                ctx.beginPath();
                ctx.arc(fx + Math.cos(fa) * fr, fy + Math.sin(fa) * fr, fr * 0.62, 0, 6.2832);
                ctx.fill();
            }
            ctx.fillStyle = '#ffd166';
            ctx.beginPath();
            ctx.arc(fx, fy, fr * 0.42, 0, 6.2832);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.6)';
            ctx.beginPath(); U.ellipse(ctx, -a * 0.20, -b * 0.28, a * 0.05, b * 0.05, 0); ctx.fill();
            ctx.beginPath(); U.ellipse(ctx, a * 0.30, -b * 0.40, a * 0.04, b * 0.04, 0); ctx.fill();
        }
    } else if (lk.pat === 'shark') {
        /* 小鲨鱼：三道鳃裂 */
        ctx.strokeStyle = U.hexA(INK, 0.36);
        ctx.lineWidth = Math.max(1, a * 0.028);
        ctx.lineCap = 'round';
        for (i = 0; i < 3; i++) {
            x = a * (0.22 - i * 0.09);
            ctx.beginPath();
            ctx.moveTo(x, -b * 0.12);
            ctx.quadraticCurveTo(x - a * 0.04, b * 0.08, x - a * 0.01, b * 0.26);
            ctx.stroke();
        }
    } else if (lk.pat === 'sugar') {
        /* 紫罗兰：软糖光斑 + 糖粒 + 糖果漩涡纹 */
        ctx.fillStyle = 'rgba(255,255,255,0.34)';
        ctx.beginPath(); U.ellipse(ctx, -a * 0.16, -b * 0.42, a * 0.22, b * 0.16, -0.3); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.46, b * 0.22, a * 0.15, b * 0.14, 0); ctx.fill();
        if (detail) {
            ctx.strokeStyle = 'rgba(255,255,255,0.42)';
            ctx.lineWidth = Math.max(1.2, b * 0.085);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-a * 0.40, b * 0.10);
            ctx.quadraticCurveTo(-a * 0.14, -b * 0.40, a * 0.02, b * 0.02);
            ctx.quadraticCurveTo(a * 0.10, b * 0.24, -a * 0.14, b * 0.34);
            ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,238,172,0.95)';
        for (i = 0; i < 3; i++) {
            x = a * (0.02 - i * 0.20);
            y = b * (0.06 + (i % 2) * 0.26);
            ctx.beginPath();
            ctx.arc(x, y, b * 0.05, 0, 6.2832);
            ctx.fill();
        }
    } else if (lk.pat === 'kohaku') {
        /* 朱锦鲤：白底红块 */
        ctx.fillStyle = U.hexA(skin.accent, 0.92);
        ctx.beginPath(); U.ellipse(ctx, a * 0.40, -b * 0.72, a * 0.34, b * 0.40, 0.15); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.34, -b * 0.44, a * 0.28, b * 0.34, -0.2); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.12, b * 0.56, a * 0.16, b * 0.18, 0); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath(); U.ellipse(ctx, a * 0.42, -b * 0.82, a * 0.16, b * 0.10, 0.1); ctx.fill();
    } else if (lk.pat === 'kohaku2') {
        /* 金鲤鱼：暖金底 + 橘红块 + 金鳞弧（和朱锦鲤的白底红块区分开） */
        ctx.fillStyle = U.hexA(skin.accent, 0.88);
        ctx.beginPath(); U.ellipse(ctx, a * 0.34, -b * 0.64, a * 0.26, b * 0.30, 0.12); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.36, -b * 0.40, a * 0.22, b * 0.26, -0.15); ctx.fill();
        ctx.beginPath(); U.ellipse(ctx, -a * 0.02, b * 0.52, a * 0.14, b * 0.14, 0); ctx.fill();
        if (detail) {
            ctx.fillStyle = 'rgba(255,250,225,0.55)';
            for (i = 0; i < 6; i++) {
                x = a * (0.18 - (i % 3) * 0.22);
                y = b * (0.04 + Math.floor(i / 3) * 0.34);
                ctx.beginPath();
                ctx.arc(x, y, b * 0.055, 0, 6.2832);
                ctx.fill();
            }
            ctx.strokeStyle = 'rgba(176,104,32,0.34)';
            ctx.lineWidth = Math.max(1, a * 0.022);
            for (r = 0; r < 2; r++) {
                for (c = 0; c < 4; c++) {
                    x = a * (0.10 - c * 0.19 + r * 0.08);
                    y = b * (0.08 + r * 0.28);
                    ctx.beginPath();
                    ctx.arc(x, y, a * 0.078, Math.PI * 0.16, Math.PI * 0.84);
                    ctx.stroke();
                }
            }
        }
    } else if (lk.pat === 'scales') {
        /* 金龙：背上橘红 + 鳞片弧 */
        ctx.fillStyle = U.hexA(skin.accent, 0.42);
        ctx.beginPath(); U.ellipse(ctx, -a * 0.05, -b * 0.90, a * 0.78, b * 0.36, 0); ctx.fill();
        if (detail) {
            ctx.strokeStyle = 'rgba(255,248,215,0.62)';
            ctx.lineWidth = Math.max(1, a * 0.022);
            for (r = 0; r < 3; r++) {
                for (c = 0; c < 5; c++) {
                    x = a * (0.22 - c * 0.20 + (r % 2) * 0.09);
                    y = b * (-0.34 + r * 0.30);
                    ctx.beginPath();
                    ctx.arc(x, y, a * 0.085, Math.PI * 0.18, Math.PI * 0.82);
                    ctx.stroke();
                }
            }
        }
    } else if (lk.pat === 'sheen') {
        /* 幽蓝斗鱼：侧线的虹彩 + 两道流动的水光 */
        ctx.fillStyle = 'rgba(160,225,255,0.28)';
        ctx.beginPath(); U.ellipse(ctx, -a * 0.16, -b * 0.30, a * 0.30, b * 0.15, -0.25); ctx.fill();
        ctx.fillStyle = 'rgba(200,160,255,0.24)';
        ctx.beginPath(); U.ellipse(ctx, -a * 0.36, b * 0.16, a * 0.22, b * 0.14, 0.2); ctx.fill();
        if (detail) {
            ctx.strokeStyle = 'rgba(210,235,255,0.42)';
            ctx.lineWidth = Math.max(1.2, b * 0.06);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(a * 0.22, b * 0.06);
            ctx.quadraticCurveTo(-a * 0.10, b * 0.24, -a * 0.46, b * 0.04);
            ctx.stroke();
        }
    } else if (lk.pat === 'lamp') {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath(); U.ellipse(ctx, -a * 0.20, -b * 0.50, a * 0.22, b * 0.12, -0.2); ctx.fill();
        if (detail) {
            /* 腮盖后的小光点 */
            var gl = 0.28 + 0.16 * Math.sin(t * 2.6);
            var gg = ctx.createRadialGradient(a * 0.22, b * 0.06, 1, a * 0.22, b * 0.06, b * 0.42);
            U.stop(gg, 0, 'rgba(255,250,210,' + gl.toFixed(3) + ')');
            U.stop(gg, 1, 'rgba(255,250,210,0)');
            ctx.fillStyle = gg;
            ctx.beginPath();
            ctx.arc(a * 0.22, b * 0.06, b * 0.42, 0, 6.2832);
            ctx.fill();
        }
    } else if (lk.pat === 'honey') {
        /* 蜜糖河豚：蜂蜜棕小圆斑 + 背上糖霜高光 + 小片弧纹 */
        var spots = [
            [-0.46, -0.52, 0.13], [-0.16, -0.66, 0.10], [0.14, -0.56, 0.12],
            [-0.56, -0.14, 0.11], [-0.30, -0.18, 0.08], [0.46, -0.30, 0.07],
            [-0.36, 0.30, 0.09], [-0.06, 0.48, 0.07]
        ];
        ctx.fillStyle = U.hexA(skin.accent, 0.78);
        for (i = 0; i < spots.length; i++) {
            ctx.beginPath();
            ctx.arc(a * spots[i][0], b * spots[i][1], b * spots[i][2], 0, 6.2832);
            ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        for (i = 0; i < spots.length; i += 2) {
            ctx.beginPath();
            ctx.arc(a * spots[i][0] - b * 0.03, b * spots[i][1] - b * 0.035, b * spots[i][2] * 0.34, 0, 6.2832);
            ctx.fill();
        }
        if (detail) {
            ctx.strokeStyle = U.hexA(INK, 0.14);
            ctx.lineWidth = Math.max(1, a * 0.03);
            ctx.lineCap = 'round';
            for (i = 0; i < 4; i++) {
                x = a * (0.26 - i * 0.22);
                y = b * (0.20 + (i % 2) * 0.10);
                ctx.beginPath();
                ctx.arc(x, y, b * 0.08, Math.PI * 0.15, Math.PI * 0.85);
                ctx.stroke();
            }
        }
    } else if (lk.pat === 'mask') {
        /* 月光蝶鱼：深靛蓝眼罩带 + 白点 + 体侧月牙纹 + 珍珠光点 */
        ctx.save();
        ctx.strokeStyle = U.hexA(skin.accent, 0.96);
        ctx.lineWidth = b * 0.27;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a * 0.88, -b * 0.14);
        ctx.quadraticCurveTo(a * 0.36, -b * 0.32, -a * 0.26, b * 0.04);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.94)';
        var dots = [[0.72, -0.16], [0.44, -0.20], [0.14, -0.13], [-0.14, -0.01]];
        for (i = 0; i < dots.length; i++) {
            ctx.beginPath();
            ctx.arc(a * dots[i][0], b * dots[i][1], b * 0.04, 0, 6.2832);
            ctx.fill();
        }
        ctx.restore();
        /* 体侧月牙 */
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        crescentPath(ctx, -a * 0.34, b * 0.30, b * 0.20, -0.35);
        ctx.fill();
        /* 鳍下珍珠光 */
        if (detail) {
            ctx.fillStyle = 'rgba(186,228,255,0.55)';
            for (i = 0; i < 3; i++) {
                ctx.beginPath();
                ctx.arc(a * (0.10 - i * 0.20), b * (0.44 + (i % 2) * 0.10), b * 0.055, 0, 6.2832);
                ctx.fill();
            }
        }
    } else if (lk.pat === 'lion') {
        /* 赤焰狮子鱼：红橙竖条纹（微弯，脸部留白）+ 条纹上的小高光 */
        ctx.save();
        ctx.strokeStyle = U.hexA(skin.accent, 0.93);
        ctx.lineCap = 'round';
        for (i = 0; i < 4; i++) {
            x = a * (0.32 - i * 0.28);
            ctx.lineWidth = b * (i % 2 === 0 ? 0.14 : 0.11);
            ctx.beginPath();
            ctx.moveTo(x + a * 0.05, -b * 1.1);
            ctx.quadraticCurveTo(x - a * 0.08, 0, x + a * 0.04, b * 1.1);
            ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(255,236,214,0.42)';
        ctx.lineWidth = Math.max(1, b * 0.04);
        for (i = 0; i < 4; i += 2) {
            x = a * (0.32 - i * 0.28);
            ctx.beginPath();
            ctx.moveTo(x + a * 0.02, -b * 0.55);
            ctx.quadraticCurveTo(x - a * 0.03, -b * 0.20, x - a * 0.02, b * 0.10);
            ctx.stroke();
        }
        ctx.restore();
    }
}

/* ---------------- 眼睛（0.29 超萌大眼：大虹膜 + 三点高光 + 上睫毛弧线） ---------------- */

function drawEye(ctx, a, b, er, ex, ey, skin, blink, hungry, lw, happy, eyeStyle) {
    if (happy) {
        ctx.save();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(2.0, lw * 1.12);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey + er * 0.20, er * 0.76, Math.PI * 1.10, Math.PI * 1.90);
        ctx.stroke();
        ctx.restore();
        return;
    }
    var lid = Math.max(blink, hungry ? 0.46 : 0, eyeStyle === 'cool' ? 0.24 : 0);
    if (lid >= 0.97) {
        ctx.save();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.6, lw * 1.0);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey - er * 0.15, er * 0.84, 0.16 * Math.PI, 0.84 * Math.PI);
        ctx.stroke();
        ctx.restore();
        return;
    }
    ctx.save();
    /* 眼白（更亮更干净） */
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, 6.2832);
    ctx.fillStyle = '#fffefa';
    ctx.fill();
    ctx.strokeStyle = U.hexA(INK, 0.82);
    ctx.lineWidth = Math.max(1.1, lw * 0.70);
    ctx.stroke();
    /* 虹膜：占眼睛约 3/4，棕渐变（金瞳换琥珀金）+ 下缘反光 + 深色瞳孔圈 */
    var ir = er * (hungry ? 0.56 : 0.74);
    var ix = ex + er * 0.12;
    var iy = ey + er * 0.05;
    var ig = ctx.createLinearGradient(0, iy - ir, 0, iy + ir);
    if (eyeStyle === 'gold') {
        U.stop(ig, 0, '#fff0bc');
        U.stop(ig, 0.48, '#e0a233');
        U.stop(ig, 1, '#8a4c12');
    } else {
        U.stop(ig, 0, '#8a5c38');
        U.stop(ig, 0.48, '#56311e');
        U.stop(ig, 1, '#2a150d');
    }
    ctx.beginPath();
    ctx.arc(ix, iy, ir, 0, 6.2832);
    ctx.fillStyle = ig || '#3a2418';
    ctx.fill();
    /* 下缘反光（糖果色眼美瞳感） */
    ctx.beginPath();
    ctx.arc(ix, iy, ir * 0.76, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.strokeStyle = U.hexA(skin.accent, 0.78);
    ctx.lineWidth = Math.max(1.2, ir * 0.26);
    ctx.stroke();
    /* 瞳孔中心再压深一点 */
    ctx.beginPath();
    ctx.arc(ix + ir * 0.04, iy + ir * 0.02, ir * 0.42, 0, 6.2832);
    ctx.fillStyle = eyeStyle === 'gold' ? 'rgba(78,40,8,0.42)' : 'rgba(18,8,5,0.42)';
    ctx.fill();
    /* 三点高光：大圆 + 小圆 + 微小反光 */
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ix - ir * 0.34, iy - ir * 0.38, ir * 0.42, 0, 6.2832);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ix + ir * 0.36, iy + ir * 0.36, ir * 0.20, 0, 6.2832);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.beginPath();
    ctx.arc(ix - ir * 0.46, iy + ir * 0.16, ir * 0.11, 0, 6.2832);
    ctx.fill();
    /* 星星眼：多一颗小星芒 */
    if (eyeStyle === 'sparkle') {
        ctx.fillStyle = '#fff6c8';
        ctx.beginPath();
        for (var k = 0; k < 8; k++) {
            var ang = -Math.PI / 2 + k * Math.PI / 4;
            var rr = k % 2 === 0 ? ir * 0.54 : ir * 0.18;
            var px = ex + er * 0.30 + Math.cos(ang) * rr;
            var py = ey - er * 0.32 + Math.sin(ang) * rr;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
    }
    /* 粗粗的上睫毛弧线（可可棕眼线，外眼角带一根小翘睫） */
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.9, lw * 1.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(ex, ey, er * 1.0, Math.PI * 1.06, Math.PI * 1.94);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.5, lw * 0.88);
    ctx.beginPath();
    ctx.moveTo(ex - er * 0.90, ey - er * 0.40);
    ctx.lineTo(ex - er * 1.16, ey - er * 0.60);
    ctx.stroke();
    /* 眼睑：从眼白顶部往下盖（眨眼 / 饿了半睁 / 酷酷半眯） */
    if (lid > 0.02) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(ex, ey, er, 0, 6.2832);
        ctx.clip();
        var top = ey - er;
        var hh = er * 2 * lid;
        ctx.fillStyle = mix(skin.main, skin.deep, 0.28);
        ctx.fillRect(ex - er - 1, top - 1, er * 2 + 2, hh + 1);
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.2, lw * 0.75);
        ctx.beginPath();
        ctx.moveTo(ex - er, top + hh);
        ctx.lineTo(ex + er, top + hh);
        ctx.stroke();
        ctx.restore();
    }
    /* 眉毛：酷酷的斜眉 / 饥饿的八字眉 */
    if (eyeStyle === 'cool') {
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.5, lw * 0.86);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ex - er * 0.82, ey - er * 1.30);
        ctx.quadraticCurveTo(ex, ey - er * 1.44, ex + er * 0.92, ey - er * 1.14);
        ctx.stroke();
    } else if (hungry) {
        ctx.strokeStyle = U.hexA(INK, 0.85);
        ctx.lineWidth = Math.max(1.2, lw * 0.68);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ex - er * 0.78, ey - er * 1.10);
        ctx.quadraticCurveTo(ex, ey - er * 1.34, ex + er * 0.78, ey - er * 1.10);
        ctx.stroke();
    }
    ctx.restore();
}

/* ---------------- 嘴（微笑 / 吃食张嘴 / 河豚嘟嘴 / 鲨鱼尖牙 / 饥饿撇嘴） ---------------- */

function drawMouth(ctx, a, b, lk, chew, t, ph, hungry, lw, happy) {
    var style = lk.mouth || (lk.teeth ? 'teeth' : 'smile');
    var mx = a * (style === 'pout' ? 0.94 : 0.86);
    var my = b * 0.16;
    var open = chew > 0.04 ? (0.35 + 0.65 * Math.abs(Math.sin(t * 20 + ph))) * chew : 0;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (open > 0.18) {
        var rx = a * (style === 'pout' ? 0.10 : 0.085) * (0.55 + open * 0.65);
        var ry = b * (style === 'pout' ? 0.16 : 0.14) * (0.55 + open * 0.75);
        ctx.beginPath();
        U.ellipse(ctx, mx, my + ry * 0.35, rx, ry, 0.15);
        ctx.fillStyle = '#7c3a3e';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.2, lw * 0.72);
        ctx.stroke();
        ctx.beginPath();
        U.ellipse(ctx, mx + a * 0.01, my + ry * 0.80, rx * 0.62, ry * 0.42, 0.1);
        ctx.fillStyle = '#ff8d9b';
        ctx.fill();
    } else if (style === 'pout' && !happy) {
        /* 河豚：嘟嘟小圆嘴 */
        var lx = a * 0.97, ly = b * 0.12;
        var lr = Math.max(2.2, b * 0.165);
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, 6.2832);
        ctx.fillStyle = '#ff9aa8';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.2, lw * 0.72);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(lx + lr * 0.14, ly, lr * 0.46, 0, 6.2832);
        ctx.fillStyle = '#e06a80';
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.beginPath();
        ctx.arc(lx - lr * 0.30, ly - lr * 0.32, lr * 0.24, 0, 6.2832);
        ctx.fill();
    } else if (style === 'teeth') {
        /* 鲨鱼：宽宽的笑 + 三颗小尖牙 */
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.5, lw * 0.88);
        ctx.beginPath();
        ctx.moveTo(a * 0.68, b * 0.10);
        ctx.quadraticCurveTo(a * 0.82, b * 0.44, a * 0.95, b * 0.08);
        ctx.stroke();
        ctx.fillStyle = '#fffdf6';
        for (var ti = 0; ti < 3; ti++) {
            var tx = a * (0.745 + ti * 0.062);
            ctx.beginPath();
            ctx.moveTo(tx, b * 0.20);
            ctx.lineTo(tx + a * 0.026, b * 0.36);
            ctx.lineTo(tx + a * 0.052, b * 0.20);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = U.hexA(INK, 0.55);
            ctx.lineWidth = Math.max(0.8, lw * 0.4);
            ctx.stroke();
        }
    } else if (hungry) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.4, lw * 0.82);
        ctx.beginPath();
        ctx.moveTo(a * 0.78, b * 0.30);
        ctx.quadraticCurveTo(a * 0.88, b * 0.12, a * 0.96, b * 0.26);
        ctx.stroke();
    } else if (happy) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.7, lw * 0.92);
        ctx.beginPath();
        ctx.moveTo(a * 0.72, b * 0.02);
        ctx.quadraticCurveTo(a * 0.85, b * 0.46, a * 0.97, b * 0.02);
        ctx.stroke();
    } else {
        /* 微笑小弧：更短更圆更深，像一颗小 U */
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.5, lw * 0.90);
        ctx.beginPath();
        ctx.moveTo(a * 0.78, b * 0.06);
        ctx.quadraticCurveTo(a * 0.845, b * 0.34, a * 0.94, b * 0.045);
        ctx.stroke();
    }
    ctx.restore();
}

/* 词条鱼身后的金色光晕 */
function traitGlow(ctx, a) {
    var r = a * 1.85;
    var g = ctx.createRadialGradient(0, 0, a * 0.15, 0, 0, r);
    U.stop(g, 0, 'rgba(255,226,122,0.34)');
    U.stop(g, 0.55, 'rgba(255,214,106,0.15)');
    U.stop(g, 1, 'rgba(255,214,106,0)');
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 6.2832);
    ctx.fillStyle = g;
    ctx.fill();
}

/* 月光蝶鱼的月晕 */
function moonGlow(ctx, a, t, ph) {
    var r = a * (2.25 + 0.10 * Math.sin(t * 1.5 + ph));
    var g = ctx.createRadialGradient(0, 0, a * 0.25, 0, 0, r);
    U.stop(g, 0, 'rgba(190,232,255,0.42)');
    U.stop(g, 0.55, 'rgba(160,214,255,0.18)');
    U.stop(g, 1, 'rgba(160,214,255,0)');
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 6.2832);
    ctx.fillStyle = g;
    ctx.fill();
}

/* 金灯鱼头顶的小灯珠 */
function drawLure(ctx, a, b, skin, t, ph, lw) {
    var sway = Math.sin(t * 3.2 + ph) * 0.10;
    var bx = a * 0.40;
    var by = -b * 0.92;
    var tx = a * 0.62 + sway * a * 0.6;
    var ty = -b * 1.76 + sway * b * 0.2;
    var r = b * 0.20;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.4, lw * 0.62);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(a * 0.66, -b * 1.40, tx, ty);
    ctx.stroke();
    var g = ctx.createRadialGradient(tx, ty, r * 0.3, tx, ty, r * 3.4);
    U.stop(g, 0, 'rgba(255,235,140,0.55)');
    U.stop(g, 0.5, 'rgba(255,225,120,0.18)');
    U.stop(g, 1, 'rgba(255,225,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(tx, ty, r * 3.4, 0, 6.2832);
    ctx.fill();
    var og = ctx.createRadialGradient(tx - r * 0.3, ty - r * 0.35, r * 0.1, tx, ty, r);
    U.stop(og, 0, '#fffbe6');
    U.stop(og, 0.55, '#ffe27a');
    U.stop(og, 1, '#ffb53d');
    ctx.beginPath();
    ctx.arc(tx, ty, r, 0, 6.2832);
    ctx.fillStyle = og || '#ffe27a';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.2, lw * 0.66);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(tx - r * 0.3, ty - r * 0.34, r * 0.28, 0, 6.2832);
    ctx.fill();
    ctx.restore();
}

/* ---------------- 主绘制 ----------------
 * opt:
 *   speciesId  物种 id
 *   L          体型基准（约等于鱼苗到成鱼的 38~104）
 *   t          全局时间（秒）
 *   phase      个体相位，避免整缸同步摆尾
 *   dir        1 朝右 / -1 朝左
 *   flip       转身横向缩放（+1 → 0 → -1），缺省用 dir
 *   tilt/roll  俯仰 / 侧倾（弧度）
 *   wag        摆尾幅度 0~1.4
 *   dash       冲刺强度 0~1（身体拉长）
 *   dance      撒欢强度 0~1（扭动 + 月牙眼）
 *   belly      饱腹 0~1
 *   growth     成长 0~100，越小眼睛越大
 *   hunger     饱食度（≤22 饥饿：半睁眼、撇嘴、变暗）
 *   chew       吃食鼓腮 0~1
 *   evo        进化阶 0~3
 *   glow       词条光晕
 *   turn       转身甩尾 -1~1
 *   noBlink    缩略图用：不眨眼
 */
/* ============================================================
 * 0.31.0 暖阳手绘风精灵鱼
 *   AI 手绘 4 帧横条（fishhp_<物种id>）就绪时优先走这里；
 *   Node 测试 / 图片未加载时 ready() 为 false，自动回退下面的矢量画法。
 *   坐标约定与矢量一致：原点在身体中心，+x 朝鱼头，dir=-1 镜像。
 * ============================================================ */
function hpSpanOf(lk, st) {
    var tailSpan;
    if (lk.tail === 'curl') tailSpan = 0.74 + 2 * lk.tailLen;
    else if (lk.tail === 'moon') tailSpan = 0.74 + 0.55 * lk.tailLen + 1.38;
    else tailSpan = 0.74 + lk.tailLen;
    return lk.a * CUTE_A * (1 + tailSpan) * 1.32 * (st.scale || 1);
}

function drawHpFish(ctx, o) {
    var sp = fishLib.speciesById(o.speciesId);
    var name = 'fishhp_' + sp.id;
    if (!sprite.ready(name)) return false;

    var lk = LOOK[sp.id] || LOOK.gold_fish;
    var st = STYLE[sp.id] || STYLE.gold_fish;
    var evo = Math.max(0, Math.min(3, Math.floor(o.evo || 0)));
    var L = o.L || 44;
    var S = L * 1.32;
    var a = S * lk.a * CUTE_A;
    var t = o.t || 0;
    var ph = o.phase || 0;
    var wag = U.clamp(o.wag == null ? 0.6 : o.wag, 0, 1.6);
    var dash = U.clamp(o.dash || 0, 0, 1);
    var dance = U.clamp(o.dance || 0, 0, 1);
    var chew = U.clamp(o.chew || 0, 0, 1);
    var dir = o.dir || 1;
    var flip = o.flip != null ? o.flip : dir;

    /* 4 帧游动：0 尾展 → 1 尾上摆 → 2 尾回摆 → 3 尾下摆，频率跟矢量摆尾相位同步 */
    var cyc = (t * (5.0 + wag * 2.6) * (st.freq || 1) * (1 + dash * 0.8 + dance * 0.5) + ph) / 6.2832;
    var frame = Math.floor((((cyc % 1) + 1) % 1) * 4) % 4;

    var breath = Math.sin(t * 2.1 + ph * 1.6);
    var dw = hpSpanOf(lk, st) * L / 0.90;
    var sx = 1 + breath * 0.018 + chew * 0.045 * Math.sin(t * 19 + ph) + dash * 0.08 +
        dance * 0.05 * Math.sin(t * 9.5 + ph);
    var sy = 1 / Math.sqrt(sx);
    if (lk.special === 'puff') {
        sx *= 1.03 + chew * 0.08 + dance * 0.07;
        sy *= 1.03 + chew * 0.10 + dance * 0.09;
    }

    ctx.save();
    if (o.hunger != null && o.hunger <= 22) ctx.globalAlpha = 0.9;
    ctx.rotate(dir * ((o.tilt || 0) + (o.roll || 0) + Math.sin(t * (5.0 + wag * 2.6) * (st.freq || 1) + ph) * 0.035));

    if (o.glow) traitGlow(ctx, a);
    if (evo >= 3) {
        var dg = ctx.createRadialGradient(0, 0, a * 0.5, 0, 0, a * 1.95);
        U.stop(dg, 0, 'rgba(255,222,140,0.30)');
        U.stop(dg, 0.55, 'rgba(255,214,110,0.12)');
        U.stop(dg, 1, 'rgba(255,214,110,0)');
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(0, 0, a * 1.95, 0, 6.2832);
        ctx.fill();
    }
    if (lk.special === 'moon') moonGlow(ctx, a, t, ph);

    ctx.scale(flip, 1);
    ctx.scale(sx, sy);
    /* 精灵图包围盒中心略偏尾侧，右移一点让身体中心对齐原点 */
    sprite.drawFrame(ctx, name, frame, 4, dw * 0.08, 0, dw, dw);
    ctx.restore();
    return true;
}

function draw(ctx, o) {
    if (drawHpFish(ctx, o)) return;
    var sp = fishLib.speciesById(o.speciesId);
    var lk = LOOK[sp.id] || LOOK.gold_fish;
    var evo = Math.max(0, Math.min(3, Math.floor(o.evo || 0)));
    var skin = skinOf(sp, evo);

    var L = o.L || 44;
    var S = L * 1.32;
    var a = S * lk.a * CUTE_A;
    var b = S * lk.b * CUTE_B;
    var t = o.t || 0;
    var ph = o.phase || 0;
    var belly = U.clamp(o.belly == null ? 0.35 : o.belly, 0, 1);
    var growth = o.growth == null ? 100 : o.growth;
    var hungry = o.hunger != null && o.hunger <= 22;
    var chew = U.clamp(o.chew || 0, 0, 1);
    var wag = U.clamp(o.wag == null ? 0.6 : o.wag, 0, 1.6);
    var dash = U.clamp(o.dash || 0, 0, 1);
    var dance = U.clamp(o.dance || 0, 0, 1);
    var turn = o.turn || 0;
    var st = styleOf(sp.id);
    var lw = Math.max(1.9, Math.min(3.8, S * 0.048));
    var detail = o.detail == null ? S >= 56 : o.detail;
    var eyeStyle = lk.eyeStyle || 'round';
    var happy = chew > 0.28 || dance > 0.25;

    /* 河豚：平时轻微呼吸鼓缩，吃食 / 撒欢时鼓成圆球、短刺竖起 */
    var puff = 0;
    if (lk.special === 'puff') {
        puff = U.clamp(0.10 + 0.07 * Math.sin(t * 1.9 + ph) + chew * 0.85 + dance * 0.72, 0, 1);
        a *= 1 + puff * 0.18;
        b *= 1 + puff * 0.26;
    }
    /* 狮子鱼：大扇胸鳍开合（开心 / 吃食时完全展开） */
    var spread = 0.42 + 0.14 * Math.sin(t * 1.3 + ph);
    if (lk.special === 'fan') spread = U.clamp(spread + chew * 0.50 + dance * 0.55, 0, 1);

    /* 游动主相位：尾鳍绕尾柄摆，身体反相轻扭，胸鳍错半拍拍水 */
    var wt = t * (5.0 + wag * 2.6) * (st.freq || 1) + ph;
    var sw = Math.sin(wt);
    var swLag = Math.sin(wt - 1.15);
    var tailAng = sw * (0.26 + 0.18 * wag) * (lk.tailSwing || 1);
    var breath = Math.sin(t * 2.1 + ph * 1.6);

    /* 每几秒眨一次眼（开心时眼睛弯成月牙，不眨眼） */
    var blink = 0;
    if (!o.noBlink && !happy) {
        var bp = ((t * 0.36 + ph * 0.613 + 0.2) % 1 + 1) % 1;
        if (bp > 0.95) blink = Math.sin((bp - 0.95) / 0.05 * Math.PI);
        if (blink < 0) blink = 0;
    }

    ctx.save();
    ctx.globalAlpha = hungry ? 0.9 : 1;
    ctx.rotate((o.dir || 1) * ((o.tilt || 0) + (o.roll || 0)));
    ctx.scale(o.flip != null ? o.flip : (o.dir || 1), 1);

    if (o.glow) traitGlow(ctx, a);
    if (evo >= 3) {
        var dg = ctx.createRadialGradient(0, 0, a * 0.5, 0, 0, a * 1.95);
        U.stop(dg, 0, 'rgba(255,222,140,0.30)');
        U.stop(dg, 0.55, 'rgba(255,214,110,0.12)');
        U.stop(dg, 1, 'rgba(255,214,110,0)');
        ctx.save();
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(0, 0, a * 1.95, 0, 6.2832);
        ctx.fill();
        ctx.restore();
    }
    if (lk.special === 'moon') moonGlow(ctx, a, t, ph);

    /* 呼吸 + 吃食鼓腮 + 冲刺拉伸 + 撒欢弹跳：整体像果冻一样轻轻鼓缩 */
    var pulse = breath * 0.018 + (chew ? Math.sin(t * 19 + ph) * 0.05 * chew : 0) +
        dance * 0.055 * Math.sin(t * 9.5 + ph);
    ctx.scale(1 + pulse * 1.4 + dash * 0.09, 1 - pulse - dash * 0.075);
    /* 摆尾时身体反相轻扭（头几乎不动，尾根跟着甩）；撒欢时扭得更欢 */
    ctx.rotate(-sw * (0.035 + dance * 0.06) * wag);

    /* 0. 河豚短刺（在身体后面，鼓球时伸出来） */
    if (lk.spines) drawSpines(ctx, a, b, lk, skin, lw, puff);

    /* 0.5 狮子鱼后侧的小扇鳍（藏在身体后面） */
    if (lk.pectoralType === 'plume') {
        ctx.save();
        ctx.translate(-a * 0.34, b * 0.16);
        ctx.rotate(0.16);
        drawFanFin(ctx, a, b, skin, lw, spread, t, ph, 0.60);
        ctx.restore();
    }

    /* 1. 背鳍（在身体后面，轻颤） */
    if (lk.dorsal === 'crown') {
        drawCrown(ctx, a, b, lk, skin, lw, t, spread);
    } else {
        ctx.save();
        if (lk.dorsal === 'sickle') {
            ctx.translate(-a * 0.06, -b * 0.84);
            ctx.rotate(Math.sin(wt - 0.6) * 0.07 + turn * 0.10 + dance * 0.12 * Math.sin(t * 9 + ph));
            drawSickleFin(ctx, a, b, lk.dorsalH || 0.92, -1, skin, lw, detail);
        } else {
            ctx.translate(-a * 0.04, -b * 0.90);
            ctx.rotate(Math.sin(wt - 0.6) * 0.06 + turn * 0.10 + (hungry ? 0.12 : 0) +
                dance * 0.12 * Math.sin(t * 9 + ph));
            dorsalPath(ctx, a, b, lk);
            var dg2 = ctx.createLinearGradient(0, -b * (lk.dorsalH || 0.4) * 1.5, 0, 0);
            U.stop(dg2, 0, skin.finTip);
            U.stop(dg2, 0.55, skin.fin);
            U.stop(dg2, 1, skin.finDeep);
            ctx.fillStyle = dg2 || skin.fin;
            ctx.fill();
            ctx.strokeStyle = INK;
            ctx.lineWidth = lw * 0.85;
            ctx.lineJoin = 'round';
            ctx.stroke();
            if (detail && lk.dorsal === 'veil') {
                ctx.strokeStyle = U.hexA(INK, 0.14);
                ctx.lineWidth = Math.max(1, S * 0.012);
                ctx.lineCap = 'round';
                for (var dr = -1; dr <= 1; dr++) {
                    ctx.beginPath();
                    ctx.moveTo(a * 0.14, 0);
                    ctx.quadraticCurveTo(-a * 0.08, -b * (lk.dorsalH || 0.8) * (0.6 + dr * 0.1), -a * (0.30 + dr * 0.06), -b * (lk.dorsalH || 0.8) * (0.92 + dr * 0.10) + swLag * b * 0.08);
                    ctx.stroke();
                }
            }
        }
        ctx.restore();
    }

    /* 1.5 腹后鳍（臀鳍） */
    if (lk.anal) {
        drawAnalFin(ctx, a, b, lk, skin, lw,
            Math.sin(wt - 0.35) * 0.10 + turn * 0.12 + dance * 0.16 * Math.sin(t * 9 + ph + 0.6), detail);
    }

    /* 2. 尾鳍（绕尾柄摆动，尾尖滞后） */
    ctx.save();
    ctx.translate(-a * (lk.body === 'disc' ? 0.74 : 0.80), 0);
    ctx.rotate(tailAng);
    if (lk.tail === 'curl') {
        drawCurlTail(ctx, a, b, lk, skin, sw, lw);
    } else if (lk.tail === 'moon') {
        drawMoonTail(ctx, a, b, lk, skin, sw, lw, t, ph);
    } else {
        var tl = a * lk.tailLen;
        tailPath(ctx, a, b, lk, swLag);
        var tg = ctx.createLinearGradient(0, 0, -tl, 0);
        U.stop(tg, 0, skin.finDeep);
        U.stop(tg, 0.45, skin.fin);
        U.stop(tg, 1, skin.finTip);
        ctx.fillStyle = tg || skin.fin;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = lw * 0.85;
        ctx.lineJoin = 'round';
        ctx.stroke();
        if (detail && lk.tail !== 'crescent' && lk.tail !== 'fork') {
            /* 尾鳍果冻高光（沿上缘的一道亮弧） */
            ctx.strokeStyle = 'rgba(255,255,255,0.42)';
            ctx.lineWidth = Math.max(1.3, lw * 0.52);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-tl * 0.14, -b * 0.16);
            ctx.quadraticCurveTo(-tl * 0.46, -sp * 0.50, -tl * 0.78, -sp * 0.74 + swLag * b * 0.08);
            ctx.stroke();
            /* 鳍条：几道淡淡的放射线 */
            ctx.strokeStyle = U.hexA(INK, 0.16);
            ctx.lineWidth = Math.max(1, S * 0.012);
            ctx.lineCap = 'round';
            for (var fr = -1; fr <= 1; fr++) {
                ctx.beginPath();
                ctx.moveTo(-tl * 0.10, fr * b * 0.10);
                ctx.quadraticCurveTo(-tl * 0.52, fr * b * lk.spread * 0.42, -tl * 0.86, fr * b * lk.spread * 0.80 + swLag * b * 0.12);
                ctx.stroke();
            }
        }
    }
    ctx.restore();

    /* 3. 身体：三段糖果渐变 */
    bodyPath(ctx, a, b, lk.body);
    var bg = ctx.createLinearGradient(0, -b * 1.05, 0, b * 1.05);
    U.stop(bg, 0, skin.top);
    U.stop(bg, 0.40, skin.main);
    U.stop(bg, 1, skin.deep);
    ctx.fillStyle = bg || skin.main;
    ctx.fill();

    /* 4. 身体内部：肚皮 / 暗影 / 花纹 / 果冻高光 / 腮红 / 鳃线（全部裁在轮廓里） */
    ctx.save();
    bodyPath(ctx, a, b, lk.body);
    ctx.clip();

    var bellyK = hungry ? 0.88 : 1;
    var bel = ctx.createLinearGradient(0, -b * 0.06, 0, b * 1.04);
    U.stop(bel, 0, U.hexA(skin.belly, 0));
    U.stop(bel, 0.52, U.hexA(skin.belly, (0.42 + belly * 0.20) * bellyK));
    U.stop(bel, 1, U.hexA(skin.belly, 0.86));
    ctx.fillStyle = bel;
    ctx.fillRect(-a * 1.1, -b * 1.1, a * 2.3, b * 2.25);

    var shd = ctx.createLinearGradient(0, b * 0.35, 0, b * 1.06);
    U.stop(shd, 0, U.hexA(skin.deep, 0));
    U.stop(shd, 1, U.hexA(skin.deep, 0.26));
    ctx.fillStyle = shd;
    ctx.fillRect(-a * 1.1, b * 0.30, a * 2.3, b * 0.85);

    drawPattern(ctx, sp, a, b, lk, skin, detail, t);

    /* 顶部果冻高光（0.29：更大更亮，像软糖表面的反光） */
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    U.ellipse(ctx, a * 0.20, -b * 0.64, a * 0.30, b * 0.135, -0.20);
    ctx.fill();
    if (detail) {
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.beginPath();
        U.ellipse(ctx, a * 0.36, -b * 0.66, a * 0.10, b * 0.05, -0.20);
        ctx.fill();
        /* 头顶边缘的一道弧形亮边 */
        ctx.strokeStyle = 'rgba(255,255,255,0.34)';
        ctx.lineWidth = Math.max(1.2, a * 0.045);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-a * 0.18, -b * 0.90);
        ctx.quadraticCurveTo(a * 0.16, -b * 1.00, a * 0.46, -b * 0.80);
        ctx.stroke();
    }

    /* 腮红（0.29 超萌：更大更粉，带两道小斜线；河豚再加大） */
    var blushK = lk.special === 'puff' ? 1.28 : 1.08;
    var blx = a * 0.20, bly = b * 0.34;
    var blA = happy ? 1.35 : 1;
    ctx.fillStyle = 'rgba(255,112,136,' + (0.20 * blA).toFixed(3) + ')';
    ctx.beginPath();
    U.ellipse(ctx, blx, bly, a * 0.23 * blushK, b * 0.16 * blushK, -0.10);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,112,136,' + (0.32 * blA).toFixed(3) + ')';
    ctx.beginPath();
    U.ellipse(ctx, blx, bly, a * 0.15 * blushK, b * 0.10 * blushK, -0.10);
    ctx.fill();
    if (detail) {
        ctx.strokeStyle = 'rgba(226,84,110,' + (0.52 * blA).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1.1, a * 0.032);
        ctx.lineCap = 'round';
        for (var bi = -1; bi <= 1; bi += 2) {
            ctx.beginPath();
            ctx.moveTo(blx + bi * a * 0.055 - a * 0.02, bly + b * 0.055);
            ctx.lineTo(blx + bi * a * 0.055 + a * 0.028, bly - b * 0.055);
            ctx.stroke();
        }
    }

    /* 鳃线 */
    if (detail) {
        ctx.strokeStyle = U.hexA(INK, 0.20);
        ctx.lineWidth = Math.max(1, S * 0.016);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a * 0.20, -b * 0.06);
        ctx.quadraticCurveTo(a * 0.12, b * 0.16, a * 0.19, b * 0.36);
        ctx.stroke();
    }
    ctx.restore();

    /* 身体描边（可可棕粗线） */
    bodyPath(ctx, a, b, lk.body);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();

    /* 4.5 腹鳍小脚（压在身体下缘，两条交替划水） */
    drawVentral(ctx, a, b, lk, skin, lw, wt);

    /* 5. 胸鳍（压在身体前面，拍动；狮子鱼是展开的大羽扇） */
    if (lk.pectoralType === 'plume') {
        ctx.save();
        ctx.translate(a * 0.06, b * 0.10);
        ctx.rotate(0.10 + Math.sin(wt * 0.9) * 0.05);
        drawFanFin(ctx, a, b, skin, lw, spread, t, ph, 1.0);
        ctx.restore();
    } else {
        var pAng = lk.pectoralType === 'wing'
            ? 0.34 * Math.sin(wt * 1.9 + 0.8) - 0.10
            : 0.30 * Math.sin(wt * 1.5 + 0.8) - 0.15 + (hungry ? 0.22 : 0);
        drawPectoral(ctx, a, b, lk, skin, pAng, lw);
    }

    /* 6. 眼睛（0.29 超萌大眼：更大更靠前；鱼苗眼睛占比更大；饥饿半睁；开心月牙） */
    var eyeK = 1.12 - growth * 0.0014;
    var er = b * 0.40 * (lk.eye || 1) * eyeK;
    drawEye(ctx, a, b, er, a * 0.38, -b * 0.10, skin, blink, hungry, lw, happy, eyeStyle);

    /* 7. 嘴 */
    drawMouth(ctx, a, b, lk, chew, t, ph, hungry, lw, happy);

    /* 8. 龙角（evo ≥ 2） */
    if (evo >= 2) {
        var hornH = b * (0.95 + (evo - 2) * 0.62);
        var hornW = Math.max(2.4, a * (evo >= 3 ? 0.15 : 0.12));
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (var hs = -1; hs <= 1; hs += 2) {
            var hh = hornH * (hs > 0 ? 0.74 : 1);
            var hx = a * 0.20 + hs * a * 0.15;
            var hy0 = -b * 0.92;
            var htx = hx - a * 0.36;
            var hty = hy0 - hh;
            ctx.beginPath();
            ctx.moveTo(hx, hy0);
            ctx.quadraticCurveTo(hx + a * 0.04, hy0 - hh * 0.58, htx, hty);
            ctx.strokeStyle = INK;
            ctx.lineWidth = hornW + lw * 0.9;
            ctx.stroke();
            ctx.strokeStyle = evo >= 3 ? '#ffd76a' : '#e8c26c';
            ctx.lineWidth = hornW;
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,250,228,0.7)';
            ctx.lineWidth = Math.max(1, hornW * 0.32);
            ctx.stroke();
        }
        ctx.restore();
    }

    /* 9. 龙须 */
    if (lk.barbel) {
        var wagB = Math.sin(t * 4.2 + ph) * b * 0.08;
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.4, S * 0.022);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a * 0.92, -b * 0.04);
        ctx.quadraticCurveTo(a * 1.22, b * 0.16 + wagB, a * 1.12, b * 0.62 + wagB);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(a * 0.88, b * 0.14);
        ctx.quadraticCurveTo(a * 1.10, b * 0.38 + wagB, a * 0.98, b * 0.78 + wagB);
        ctx.stroke();
    }

    /* 10. 金灯鱼的小灯珠 */
    if (lk.lure) drawLure(ctx, a, b, skin, t, ph, lw);

    ctx.restore();
}

/* 缩略图：按外形包围盒缩放到格子里并居中（商店 / 仓库 / 图鉴 / 繁育共用） */
function drawThumb(ctx, speciesId, x, y, w, h, opt) {
    opt = opt || {};
    var sp = fishLib.speciesById(speciesId);
    var lk = LOOK[sp.id] || LOOK.gold_fish;

    var tailSpan;
    if (lk.tail === 'curl') tailSpan = 0.74 + 2 * lk.tailLen;
    else if (lk.tail === 'moon') tailSpan = 0.74 + 0.55 * lk.tailLen + 1.38;
    else tailSpan = 0.74 + lk.tailLen;
    var topH;
    if (lk.dorsal === 'veil') topH = 1.30;
    else if (lk.dorsal === 'shark') topH = 0.25 + 0.95 * lk.dorsalH;
    else if (lk.dorsal === 'sickle') topH = 0.43 + 0.95 * lk.dorsalH;
    else if (lk.dorsal === 'crown') topH = 1.10;
    else topH = 0.58;
    if (lk.lure) topH += 0.35;
    if (lk.special === 'puff') topH += 0.20;
    var botH = 0.42;
    if (lk.dorsal === 'veil') botH = 0.55;
    if (lk.anal) {
        if (lk.anal.style === 'sickle') botH = Math.max(botH, 0.43 + 0.95 * lk.anal.len);
        else if (lk.anal.style === 'veil') botH = Math.max(botH, 0.25 + lk.anal.len * 0.72);
        else if (lk.anal.style === 'plume') botH = Math.max(botH, 0.95);
        else botH = Math.max(botH, 0.45 + (lk.anal.len || 0.4) * 0.5);
    }
    if (lk.special === 'puff') botH += 0.20;
    var aC = lk.a * CUTE_A;
    var bC = lk.b * CUTE_B;
    var spanX = aC * (1 + tailSpan) * (lk.barbel ? 1.05 : 1.0);
    var spanY = bC * (1 + topH + botH);
    /* 圆盘 / 圆球太宽或太高时补一点余量 */
    if (lk.body === 'disc') spanY = Math.max(spanY, bC * (topH + botH + 1.0));

    var S = Math.min(w / spanX, h / spanY) * 0.94;
    var L = S / 1.32;
    /* 包围盒中心相对原点的偏移：把整条鱼（含尾）摆正
     * 身体占 +1.0a 侧、尾鳍伸到 -tailSpan·a 侧，中点 = (1 - tailSpan) / 2
     * （尾尖再算上摆动余量 1.02，0.32.0 起修正以前整体偏右约 0.38a 的问题） */
    var cxLocal = aC * (tailSpan - (lk.tail === 'curl' ? 0.26 : 1.02)) / 2;
    var cyLocal = bC * (topH - botH) / 2;

    ctx.save();
    ctx.translate(x + w / 2 + cxLocal * S, y + h / 2 + cyLocal * S);
    draw(ctx, {
        speciesId: speciesId,
        L: L,
        t: opt.t || 0,
        phase: opt.phase || 0,
        dir: 1,
        tilt: 0,
        wag: 0.34,
        belly: 0.7,
        growth: opt.growth == null ? 100 : opt.growth,
        evo: opt.evo || 0,
        detail: true,
        glow: !!opt.glow,
        noBlink: true
    });
    ctx.restore();
}

module.exports = {
    draw: draw,
    drawThumb: drawThumb,
    LOOK: LOOK,
    BODIES: BODIES,
    STYLE: STYLE,
    SKIN: SKIN,
    styleOf: styleOf,
    PALETTE: PALETTE,
    paletteOf: function (speciesId) {
        var sp = fishLib.speciesById(speciesId);
        return PALETTE[sp.palette] || PALETTE[0];
    }
};
