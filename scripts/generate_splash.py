"""Generate transparent launch artwork. Expo supplies the light and dark backgrounds."""
from PIL import Image, ImageDraw

from generate_app_icons import ASSETS, icon


if __name__ == '__main__':
    side = 384  # 96 dp at 4x density
    mask = Image.new('L', (side * 3, side * 3))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, side * 3 - 1, side * 3 - 1), radius=round(side * 0.72), fill=255)
    logo = icon(side)
    logo.putalpha(mask.resize((side, side), Image.Resampling.LANCZOS))
    logo.save(ASSETS / 'splash.png')
