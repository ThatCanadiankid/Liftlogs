#!/usr/bin/env python3
"""Regenerate the app icons (a barbell loaded with Push/Pull/Legs/Core plate colours) into app/. Needs Pillow."""
import os
from PIL import Image, ImageDraw

APP = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app')
BG = (22, 26, 35)                                                  # dark --bg #161a23
PLATES = [(242, 87, 93), (91, 141, 255), (245, 184, 61), (60, 198, 138)]  # dark --c0..--c3
S = 2048                                                           # draw large, then downsample


def draw():
    im = Image.new('RGB', (S, S), BG); d = ImageDraw.Draw(im); k = S / 512
    R = lambda x0, y0, x1, y1, r, c: d.rounded_rectangle([x0 * k, y0 * k, x1 * k, y1 * k], radius=r * k, fill=c)
    R(56, 246, 456, 266, 10, (207, 212, 225))   # bar
    R(214, 238, 298, 274, 10, (150, 158, 178))  # grip
    heights, w, gap, start = [330, 288, 240, 190], 30, 8, 36
    for i, (c, h) in enumerate(zip(PLATES, heights)):
        off = start + i * (w + gap)
        for x0 in (256 + off, 256 - off - w):
            R(x0, 256 - h / 2, x0 + w, 256 + h / 2, 12, c)
    return im


if __name__ == '__main__':
    base = draw()
    for name, size in (('icon-512.png', 512), ('icon-192.png', 192), ('apple-touch-icon.png', 180)):
        base.resize((size, size), Image.LANCZOS).save(os.path.join(APP, name)); print('wrote', name)
