"""Render the TimeFlow emblem and launcher assets from geometry (Pillow)."""
from math import cos, sin, radians
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets'
STORE = ROOT / 'store_assets'
BLUE = '#2B50EC'
INDIGO = '#4F46E5'


def gradient(size):
    strip = Image.new('RGB', (1, 2), BLUE)
    strip.paste(INDIGO, (0, 1, 1, 2))
    return strip.resize((size, size), Image.Resampling.BILINEAR, box=(0, 0.5, 1, 1.5))


def emblem(size, scale=1):
    # Cubic curves in a 1024-unit square. Use the same alpha mask for themed icons.
    mask = Image.new('L', (size * 3, size * 3))
    draw = ImageDraw.Draw(mask)
    k = size * 3 * scale / 1024

    def point(x, y):
        return (round(size * 1.5 + (x - 512) * k), round(size * 1.5 + (y - 512) * k))

    def circle(x, y, r, fill=255):
        draw.ellipse([point(x-r, y-r), point(x+r, y+r)], fill=fill)

    def path(start, *segments):
        points = [point(*start)]
        for a, b, end in segments:
            for i in range(1, 81):
                t = i / 80
                u = 1 - t
                points.append(point(*(u**3*p + 3*u*u*t*q + 3*u*t*t*r + t**3*s
                                      for p, q, r, s in zip(start, a, b, end))))
            start = end
        return points

    loop = path((560, 637), ((672, 777), (876, 684), (876, 514)),
                ((876, 336), (683, 247), (512, 409)),
                ((377, 233), (148, 332), (148, 520)),
                ((148, 728), (416, 802), (519, 592)))
    draw.line(loop, fill=255, width=round(54*k), joint='curve')
    draw.polygon(path((494, 581), ((574, 416), (716, 395), (763, 420)),
                      ((654, 417), (599, 489), (542, 607)),
                      ((528, 601), (514, 594), (494, 581))), fill=255)
    circle(519, 592, 27)
    # Clock with four major marks and rounded hands.
    for deg in range(0, 360, 90):
        dx, dy = cos(radians(deg)), sin(radians(deg))
        for r in (113, 144):
            circle(345+r*dx, 521+r*dy, 9)
        draw.line([point(345+r*dx, 521+r*dy) for r in (113, 144)], 255, round(18*k))
    draw.line([point(263, 458), point(345, 521), point(520, 410)], 255, round(27*k))
    circle(263, 458, 13.5)
    circle(345, 521, 26)
    draw.polygon(path((512, 359), ((490, 335), (467, 311), (467, 288)),
                      ((467, 228), (557, 228), (557, 288)),
                      ((557, 311), (534, 335), (512, 359))), fill=255)
    circle(512, 288, 18, 0)
    white = Image.new('RGB', (size, size), 'white')
    white.putalpha(mask.resize((size, size), Image.Resampling.LANCZOS))
    return white


def icon(size):
    background = gradient(size)
    background.paste('white', (0, 0, size, size), emblem(size).getchannel('A'))
    return background


if __name__ == '__main__':
    icon(1254).save(STORE / 'app_icon_master_1254.png')
    icon(1024).save(ASSETS / 'icon.png')
    gradient(1024).save(ASSETS / 'adaptive-background.png')
    emblem(1024, 0.66).save(ASSETS / 'adaptive-icon.png')
    play = icon(512)
    play.save(STORE / 'app_icon_512x512.png')
    play.save(STORE / 'timeflow_icon_512.png')
    play.save(STORE / 'app_icon_512x512.jpg', quality=98, subsampling=0)
