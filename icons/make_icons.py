"""Generate the app icons: a soft green circle with a white leaf.

Run once from the project folder:  python icons/make_icons.py
Needs Pillow:                       python -m pip install pillow
"""
import math
from PIL import Image, ImageDraw

BG = (247, 244, 239)        # #F7F4EF background
PRIMARY = (63, 111, 104)    # #3F6F68
LIGHT = (143, 181, 172)     # lighter green for the soft gradient
WHITE = (255, 255, 255)


def make_icon(size):
    s = size * 4  # draw 4x bigger, then shrink: smooth (anti-aliased) edges
    img = Image.new("RGB", (s, s), BG)
    draw = ImageDraw.Draw(img)
    c = s / 2

    # Soft radial gradient circle: many circles from the edge inwards, light -> dark
    radius = s * 0.40       # fits Android's "maskable" safe zone (80% diameter)
    steps = 60
    for i in range(steps):
        t = i / (steps - 1)
        r = radius * (1 - 0.35 * t)
        colour = tuple(round(p + (l - p) * t) for p, l in zip(PRIMARY, LIGHT))
        draw.ellipse([c - r, c - r, c + r, c + r], fill=colour)

    # White leaf: half-width follows a sine curve along its length, rotated 45 degrees
    length, width, angle = s * 0.46, s * 0.15, math.radians(-45)
    def point(x, y):
        return (c + x * math.cos(angle) - y * math.sin(angle),
                c + x * math.sin(angle) + y * math.cos(angle))
    xs = [-length / 2 + length * i / 100 for i in range(101)]
    top = [point(x, width * math.sin(math.pi * (x + length / 2) / length)) for x in xs]
    bottom = [point(x, -width * math.sin(math.pi * (x + length / 2) / length)) for x in reversed(xs)]
    draw.polygon(top + bottom, fill=WHITE)

    # Leaf vein and a short stem
    draw.line([point(-length / 2 - s * 0.05, 0), point(length / 2 * 0.8, 0)], fill=LIGHT, width=round(s * 0.012))

    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    for size in (192, 512):
        make_icon(size).save(f"icons/icon-{size}.png")
        print(f"saved icons/icon-{size}.png")
