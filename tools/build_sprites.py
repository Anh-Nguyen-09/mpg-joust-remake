"""Build the game's sprite files from Anh's original Astraeum art.

Usage (run from the repo root):
  python3 tools/build_sprites.py <Downloads/Game folder> <studio astraeum assets folder>

Example:
  python3 tools/build_sprites.py ~/Downloads/Game ~/studio-main/games/astraeum-tower/assets

Outputs PNG files into ./assets. Re-run only if the source art changes.
"""
import colorsys
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageSequence

OUT = Path(__file__).resolve().parent.parent / "assets"


def hue_shift(img, shift, sat=1.0, val=1.0):
    """Return a copy of img with every visible pixel's hue rotated by `shift` (0..1)."""
    img = img.convert("RGBA")
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            h = (h + shift) % 1.0
            s = min(1.0, s * sat)
            v = min(1.0, v * val)
            r2, g2, b2 = colorsys.hsv_to_rgb(h, s, v)
            px[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)
    return img


def strip(frames):
    w, h = frames[0].size
    sheet = Image.new("RGBA", (w * len(frames), h), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        sheet.paste(f, (i * w, 0), f)
    return sheet


def main():
    game = Path(sys.argv[1]).expanduser()
    studio = Path(sys.argv[2]).expanduser()
    OUT.mkdir(exist_ok=True)

    # Dragons: 9-frame flying-east animation, 92x92 per frame.
    gif = game / "Bonded beasts/moving sprites/1_fire dragon/flying east.gif"
    frames = [f.convert("RGBA") for f in ImageSequence.Iterator(Image.open(gif))]
    variants = {
        "dragon-ember": (0.0, 1.0, 1.0),     # player 1: original fire dragon
        "dragon-gold": (0.11, 1.0, 1.1),     # player 2: golden dragon
        "dragon-shade": (0.72, 0.8, 0.8),    # enemy tier 1: violet
        "dragon-frost": (0.55, 0.9, 1.0),    # enemy tier 2: icy blue
        "dragon-void": (0.83, 0.5, 0.45),    # enemy tier 3: dark
    }
    for name, (shift, sat, val) in variants.items():
        sheet = strip([hue_shift(f, shift, sat, val) if shift or sat != 1 or val != 1 else f for f in frames])
        sheet.save(OUT / f"{name}.png")

    # Riders: first walking-east frame, cropped to head and torso.
    riders = {
        "rider-aries": "1_aries/1_walking east/1_walking east_01.png",
        "rider-leo": "5_leo/5_walking east/5_walking east_01.png",
        "rider-scorpio": "8_scorpio/8_walking east/8_walking east_01.png",
        "rider-capricorn": "10_capricorn/10_walking east/10_walking east_01.png",
        "rider-aquarius": "11_aquarius/11_walking east/11_walking east_01.png",
    }
    for name, rel in riders.items():
        img = Image.open(game / "Characters_png" / rel).convert("RGBA")
        img.crop((16, 12, 80, 60)).save(OUT / f"{name}.png")

    # Tower props and terrain from the Astraeum Studio assets.
    wang = Image.open(studio / "damp-corridors-wang.png").convert("RGBA")
    wang.crop((0, 96, 32, 128)).save(OUT / "stone.png")
    wang.crop((64, 32, 96, 64)).save(OUT / "stone-top.png")
    for name in ["amethyst.png", "sapphire.png", "candle.png", "rune.png"]:
        shutil.copyfile(studio / name, OUT / name)
    print("Wrote", len(list(OUT.glob("*.png"))), "files to", OUT)


if __name__ == "__main__":
    main()
