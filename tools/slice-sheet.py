# ============================================================
# tools/slice-sheet.py · 把 AI 生成的素材图切成独立透明 PNG
#
# 输入是 2K 白底精灵表单（4×3 / 4×4 等距网格）。
# 处理：
#   1. 从四角 floodfill near-white 去底（内部白色高光不会被挖掉）
#   2. 按网格切格，取每格 alpha 包围盒
#   3. 等比缩放 + 方形透明画布，统一显示尺寸
# 顺带输出一张带编号的对照图，人工核对后按编号改名。
#
# 运行：
#   python tools/slice-sheet.py <sheet.png> <outdir> <cols> <rows> <size> [prefix]
# ============================================================

import os
import sys
from PIL import Image, ImageDraw

WHITE = (252, 252, 252)


def cut_white(im, thresh=26):
    """从四边向内填充白色，返回 RGBA。"""
    rgb = im.convert('RGB')
    w, h = rgb.size
    seeds = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1),
             (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]

    # 用洋红标记背景（素材里不会出现这个颜色）
    for s in seeds:
        try:
            ImageDraw.floodfill(rgb, s, (255, 0, 255), thresh=thresh)
        except Exception:
            pass

    out = im.convert('RGBA')
    px = out.load()
    rp = rgb.load()
    for y in range(h):
        for x in range(w):
            if rp[x, y] == (255, 0, 255):
                px[x, y] = (0, 0, 0, 0)
    return out


def trim_square(im, size, pad=0.06):
    bbox = im.split()[3].getbbox()
    if not bbox:
        return None
    im = im.crop(bbox)
    w, h = im.size
    side = int(max(w, h) * (1 + pad * 2))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.alpha_composite(im, ((side - w) // 2, (side - h) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def main():
    if len(sys.argv) < 6:
        print(__doc__)
        return 1
    src, outdir = sys.argv[1], sys.argv[2]
    cols, rows, size = int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
    prefix = sys.argv[6] if len(sys.argv) > 6 else 'item'

    sheet = cut_white(Image.open(src))
    W, H = sheet.size
    os.makedirs(outdir, exist_ok=True)

    cw, ch = W / cols, H / rows
    made = []
    for r in range(rows):
        for c in range(cols):
            cell = sheet.crop((int(c * cw), int(r * ch), int((c + 1) * cw), int((r + 1) * ch)))
            if cell.split()[3].getbbox() is None:
                continue
            idx = r * cols + c + 1
            sq = trim_square(cell, size)
            if not sq:
                continue
            name = '%s-%02d.png' % (prefix, idx)
            sq.save(os.path.join(outdir, name))
            made.append((idx, name))

    # 对照图：按网格放大排开，标上编号
    cols_n = min(6, max(2, len(made)))
    cell_s = 180
    rows_n = (len(made) + cols_n - 1) // cols_n
    board = Image.new('RGBA', (cols_n * cell_s, rows_n * cell_s), (245, 240, 228, 255))
    d = ImageDraw.Draw(board)
    for i, (idx, name) in enumerate(made):
        im = Image.open(os.path.join(outdir, name))
        im.thumbnail((cell_s - 26, cell_s - 26))
        x = (i % cols_n) * cell_s + (cell_s - im.size[0]) // 2
        y = (i // cols_n) * cell_s + 18
        board.alpha_composite(im, (x, y))
        d.text(((i % cols_n) * cell_s + 6, (i // cols_n) * cell_s + 2),
               '#%d' % idx, fill=(30, 30, 30, 255))
    board_path = os.path.join(outdir, '_contact.png')
    board.convert('RGB').save(board_path)
    print('切成 %d 张 → %s' % (len(made), outdir))
    print('对照图 →', board_path)
    return 0


if __name__ == '__main__':
    sys.exit(main())
