# ============================================================
# tools/fix-fish-belly.py · 把鱼腹部下方那对像「腿」的腹鳍修掉
#
# 素材是 AI 生成的整体剪影：腹部下方挂着两个圆头小鳍，
# 缩到缸里的尺寸时会被读成「两条腿」。做法不重画，只两步：
#   1. 用一条二次贝塞尔「腹线」把超出的凸起裁掉（软边）
#   2. 沿腹线补一条同色描边，让轮廓看起来是画出来的
#
# 每条鱼的腹线锚点是看着放大图手调的（见 CUT）。
# 原图备份在 tools/assets/cartoon/fish/_orig/，脚本每次都从备份读，
# 所以可以反复用同一套参数跑。
#
# 运行：
#   python tools/fix-fish-belly.py --board   写回素材并输出对照图
#   python tools/fix-fish-belly.py --dry     只算不写
# 依赖：Pillow
# ============================================================

import os
import shutil
import sys

from PIL import Image, ImageDraw

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets', 'cartoon', 'fish')
ORIG = os.path.join(BASE, '_orig')
SHOTS = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '.shots'))
SS = 3  # 超采样倍数

# 腹线：二次贝塞尔 (a, ya) -> (b, yb)，中点落在 apex
# 只在腹鳍那一段生效，两端和原轮廓对齐
CUT = {
    1: {'a': 38, 'ya': 147, 'b': 118, 'yb': 154, 'apex': 160},
    2: {'a': 70, 'ya': 162, 'b': 118, 'yb': 155, 'apex': 166},
    3: {'a': 52, 'ya': 150, 'b': 92, 'yb': 146, 'apex': 158},
    5: {'a': 64, 'ya': 155, 'b': 118, 'yb': 146, 'apex': 168},
    7: {'a': 26, 'ya': 143, 'b': 110, 'yb': 154, 'apex': 169},
    11: {'a': 26, 'ya': 143, 'b': 112, 'yb': 153, 'apex': 170},
}
# 4 鲨鱼胸鳍 / 6 海马尾 / 8 斗鱼长鳍 / 9 剑鱼鳍 / 10 龙鱼拖尾：
# 本来就是鳍的造型，不动
SKIP = (4, 6, 8, 9, 10)


def alpha_l(im):
    return im.split()[3]


def bottom_profile(im):
    W, H = im.size
    a = alpha_l(im).load()
    prof = []
    for x in range(W):
        b = None
        for y in range(H - 1, -1, -1):
            if a[x, y] > 24:
                b = y
                break
        prof.append(b)
    return prof


def bezier_curve(c, x0, x1):
    """返回 {x: y}，x 为整数列"""
    a, ya, b, yb, apex = c['a'], c['ya'], c['b'], c['yb'], c['apex']
    y1 = 2 * apex - 0.5 * (ya + yb)
    out = {}
    for x in range(x0, x1 + 1):
        t = (x - a) / float(b - a)
        t = min(1.0, max(0.0, t))
        mt = 1 - t
        out[x] = mt * mt * ya + 2 * mt * t * y1 + t * t * yb
    return out


def ink_color(im, prof, curve):
    """沿原轮廓取描边色：腹线往上 1~3px 那圈是深色描边"""
    px = im.load()
    cols = []
    for x in sorted(curve):
        if prof[x] is None:
            continue
        for dy in (1, 2, 3):
            yy = int(curve[x]) - dy
            if 0 <= yy < im.size[1]:
                r, g, b, al = px[x, yy]
                if al > 200 and (r + g + b) < 380:
                    cols.append((r, g, b))
    if not cols:
        return (130, 72, 26)
    cols.sort(key=lambda c: sum(c))
    return cols[len(cols) // 2]


def save_small(im, path):
    """压成调色板再存：卡通图本来颜色就少，255 色 + 透明索引，
    体积只有 RGBA 的三分之一，肉眼几乎看不出差别。"""
    q = im.convert('RGBA').quantize(colors=255, method=Image.FASTOCTREE, dither=Image.NONE)
    q.save(path, optimize=True)


def repair(idx, dry=False):
    src = os.path.join(BASE, 'fish-%02d.png' % idx)
    bak = os.path.join(ORIG, 'fish-%02d.png' % idx)
    if not os.path.exists(bak):
        os.makedirs(ORIG, exist_ok=True)
        shutil.copy2(src, bak)

    im = Image.open(bak).convert('RGBA')
    W, H = im.size
    if idx in SKIP or idx not in CUT:
        if not dry:
            save_small(im, src)
        return im, 'skip'

    c = CUT[idx]
    prof = bottom_profile(im)
    curve = bezier_curve(c, c['a'], c['b'])
    ink = ink_color(im, prof, curve)

    # ---- 裁：腹线以下抹掉（3x 超采样 -> 边缘平滑） ----
    m = Image.new('L', (W * SS, H * SS), 255)
    md = ImageDraw.Draw(m)
    poly = [(c['a'] * SS, H * SS)]
    for x in sorted(curve):
        poly.append((x * SS, int(round(curve[x] * SS))))
    poly.append((c['b'] * SS, H * SS))
    md.polygon(poly, fill=0)
    m = m.resize((W, H), Image.LANCZOS)

    src_a = alpha_l(im)
    sp = src_a.load()
    mp = m.load()
    out_a = Image.new('L', (W, H), 0)
    op = out_a.load()
    for y in range(H):
        for x in range(W):
            op[x, y] = int(sp[x, y] * mp[x, y] / 255)
    im.putalpha(out_a)

    # ---- 补肚皮：腹鳍根部那两道深色描边会留在肚子里像划痕，
    # 用腹线内侧 16px 的本地颜色盖一条带子（逐列取样后横向平滑，
    # 否则相邻列的颜色差会被放大成竖条） ----
    px = im.load()
    band = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    bp = band.load()
    xs = sorted(curve)
    cols = []
    for x in xs:
        yarc = int(curve[x])
        smp = []
        for y in range(max(0, yarc - 30), max(1, yarc - 6)):
            p = px[x, y]
            if p[3] > 200:
                smp.append((p[0], p[1], p[2]))
        if not smp:
            smp = [(200, 140, 90)]
        smp.sort(key=lambda q: q[0] + q[1] + q[2])
        cols.append(smp[len(smp) // 2])
    sm = []
    for i in range(len(cols)):
        acc = [0, 0, 0]
        n = 0
        for k in range(-5, 6):
            j = i + k
            if 0 <= j < len(cols):
                acc[0] += cols[j][0]
                acc[1] += cols[j][1]
                acc[2] += cols[j][2]
                n += 1
        sm.append(tuple(int(v / n) for v in acc))
    for i, x in enumerate(xs):
        yarc = int(curve[x])
        y0 = max(0, yarc - 16)
        col = sm[i]
        for y in range(y0, min(H, yarc + 1)):
            t = (y - y0) / float(max(1, yarc - y0))
            a = int(255 * min(1.0, (y - y0) / 5.0))
            k = 1.0 - 0.10 * t
            bp[x, y] = (int(col[0] * k), int(col[1] * k), int(col[2] * k), a)
    im.alpha_composite(band)

    # ---- 补描边：两端按切线各外延 2px，和原来的轮廓搭上 ----
    lay = Image.new('RGBA', (W * SS, H * SS), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lay)
    pts = []
    y1 = 2 * c['apex'] - 0.5 * (c['ya'] + c['yb'])
    s0 = 2.0 * (y1 - c['ya']) / (c['b'] - c['a'])
    s1 = 2.0 * (c['yb'] - y1) / (c['b'] - c['a'])
    for x in range(c['a'] - 2, c['b'] + 3):
        if x < c['a']:
            y = c['ya'] + (x - c['a']) * s0
        elif x > c['b']:
            y = c['yb'] + (x - c['b']) * s1
        else:
            t = (x - c['a']) / float(c['b'] - c['a'])
            mt = 1 - t
            y = mt * mt * c['ya'] + 2 * mt * t * y1 + t * t * c['yb']
        pts.append((x * SS, int(round(y * SS))))
    ld.line(pts, fill=(ink[0], ink[1], ink[2], 255), width=int(3.0 * SS), joint='curve')
    lay = lay.resize((W, H), Image.LANCZOS)
    im.alpha_composite(lay)

    if not dry:
        save_small(im, src)
    return im, 'cut %d-%d' % (c['a'], c['b'])


def board(rows):
    cell = 230
    cols = 4
    n = len(rows)
    r = (n + cols - 1) // cols
    out = Image.new('RGBA', (cols * cell, r * cell), (238, 243, 247, 255))
    for i, im in enumerate(rows):
        t = im.resize((cell - 26, cell - 26), Image.LANCZOS)
        out.alpha_composite(t, ((i % cols) * cell + 13, (i // cols) * cell + 13))
    p = os.path.join(SHOTS, 'fish-fix-board.png')
    out.convert('RGB').save(p)
    print('board ->', p)


def main():
    dry = '--dry' in sys.argv
    rows = []
    for i in range(1, 12):
        im, msg = repair(i, dry)
        rows.append(im)
        print('fish-%02d: %s' % (i, msg))
    if '--board' in sys.argv:
        board(rows)


if __name__ == '__main__':
    main()
