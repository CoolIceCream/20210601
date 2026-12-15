#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""把 2x2 四帧鱼精灵图（已抠透明底）规整成「4 帧横条」PNG。

用法：python tools/pack-fish-sprites.py <id> [<id> ...]
输入：.tmp/artgen/hp/rgba/<id>.png  (1536x1536 RGBA, 2x2)
输出：tools/assets/cartoon/fish-hp/<id>.png  (4*224 x 224)
"""
import os
import sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '..', '.tmp', 'artgen', 'hp', 'rgba')
OUT = os.path.join(ROOT, 'tools', 'assets', 'cartoon', 'fish-hp')
CELL = 224
PAD = 10


def trim_bbox(cell):
    a = cell.split()[3]
    bbox = a.point(lambda v: 255 if v > 20 else 0).getbbox()
    return bbox


def process(fid):
    src = os.path.join(SRC, fid + '.png')
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    cw, ch = w // 2, h // 2
    cells = []
    for r in range(2):
        for c in range(2):
            cell = im.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))
            bbox = trim_bbox(cell)
            if not bbox:
                raise SystemExit('%s: empty frame r%dc%d' % (fid, r + 1, c + 1))
            cells.append(cell.crop(bbox))
    uw = max(c.width for c in cells)
    uh = max(c.height for c in cells)
    inner = CELL - PAD * 2
    scale = min(inner / float(uw), inner / float(uh))
    strip = Image.new('RGBA', (CELL * 4, CELL), (0, 0, 0, 0))
    for i, c in enumerate(cells):
        nw = max(1, int(round(c.width * scale)))
        nh = max(1, int(round(c.height * scale)))
        rs = c.resize((nw, nh), Image.LANCZOS)
        ox = i * CELL + (CELL - nw) // 2
        oy = (CELL - nh) // 2
        strip.paste(rs, (ox, oy), rs)
    # 调色板量化压体积（保留透明通道）
    alpha = strip.split()[3]
    out = strip.convert('RGB').quantize(colors=255, method=Image.MEDIANCUT, dither=Image.FLOYDSTEINBERG)
    pal = out.getpalette()
    pal = (pal + [0] * (768 - len(pal)))[:768] if len(pal) < 768 else pal[:768]
    out.putpalette(pal)
    opx = out.load()
    apx = alpha.load()
    for y in range(strip.height):
        for x in range(strip.width):
            if apx[x, y] < 8:
                opx[x, y] = 255
    os.makedirs(OUT, exist_ok=True)
    dst = os.path.join(OUT, fid + '.png')
    out.save(dst, optimize=True, transparency=255)
    print('%-16s frames=%s union=%dx%d -> %s (%.1f KB)' % (
        fid, [c.size for c in cells], uw, uh, dst, os.path.getsize(dst) / 1024.0))


if __name__ == '__main__':
    ids = sys.argv[1:]
    if not ids:
        print('usage: pack-fish-sprites.py <id> [...]')
        raise SystemExit(1)
    for fid in ids:
        process(fid)
