# Generates transparent keycap PNGs from the 212 Keyboard font
# (../../fonts/212Keyboard.otf; license in
# ../../fonts/212Keyboard-LICENSE.txt).
#
# The font's glyphs are black outlines on transparency: keycap
# border, drop shadow, and printed legend in one silhouette with a
# transparent face. Each glyph is rendered, its exterior flooded
# off, and the enclosed face flood-filled with a white-to-light-grey
# gradient -- leaving a white physical key with a black legend.
# Function keys are the font's lowercase glyphs (c=Ctrl, m=Esc,
# g=Shift, q/r/s/t=arrows, w=Space, ...; see the license file).
#
# Usage (from repo root):
#   PYTHONPATH=.work/pylibs python3 images/keys/make-keys.py
# (Pillow fetched into scratch .work/pylibs by pip.)

import os
import string

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
FONT_PATH = os.path.join(ROOT, "fonts", "212Keyboard.otf")
SIZE = 200
MARKER = (255, 0, 255, 255)


def render(ch):
    font = ImageFont.truetype(FONT_PATH, SIZE)
    probe = Image.new("RGBA", (8, 8))
    box = ImageDraw.Draw(probe).textbbox((0, 0), ch, font=font)
    img = Image.new("RGBA", (box[2] + 80, box[3] + 80), (0, 0, 0, 0))
    ImageDraw.Draw(img).text((40 - box[0], 40 - box[1]), ch, font=font,
                             fill=(0, 0, 0, 255))
    return img


def gradient_at(y, h):
    t = y / max(h - 1, 1)
    return tuple(int(255 + (214 - 255) * t) for _ in range(3)) + (255,)


def erase_legend(img):
    # The glyph's printed legend is a set of black components fully
    # inside the border (the border/shadow component touches the
    # crop edges). Erase interior components back to face gradient
    # so a larger legend can be printed below.
    w, h = img.size
    px = img.load()
    black = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 128 and r < 200 and g < 200 and b < 200:
                black[y * w + x] = 1
    seen = bytearray(w * h)
    for start in range(w * h):
        if not black[start] or seen[start]:
            continue
        stack = [start]
        seen[start] = 1
        component = []
        touches_edge = False
        while stack:
            i = stack.pop()
            component.append(i)
            x, y = i % w, i // w
            if x == 0 or y == 0 or x == w - 1 or y == h - 1:
                touches_edge = True
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < w and 0 <= ny < h:
                    j = ny * w + nx
                    if black[j] and not seen[j]:
                        seen[j] = 1
                        stack.append(j)
        if not touches_edge and len(component) < 0.15 * w * h:
            members = set(component)
            for i in component:
                px[i % w, i // w] = gradient_at(i // w, h)
            # Dilate 3px to catch the anti-aliased fringe, but never
            # eat core-black pixels belonging to the border/shadow.
            for i in component:
                cx, cy = i % w, i // w
                for yy in range(max(0, cy - 3), min(h, cy + 4)):
                    for xx in range(max(0, cx - 3), min(w, cx + 4)):
                        if yy * w + xx in members:
                            continue
                        r, g, b, a = px[xx, yy]
                        if not (a > 128 and r < 200 and g < 200 and b < 200):
                            px[xx, yy] = gradient_at(yy, h)
    return img


def face_rect(img):
    # Bounding box of the cap's top face: the largest connected
    # component of flood-filled gradient pixels. (The side bevel is
    # a separate component across the groove line; including it
    # would skew the center left.)
    w, h = img.size
    px = img.load()
    face = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 255 and r == g == b and 200 <= r <= 255:
                face[y * w + x] = 1
    seen = bytearray(w * h)
    best = None
    for start in range(w * h):
        if not face[start] or seen[start]:
            continue
        stack = [start]
        seen[start] = 1
        minx = maxx = start % w
        miny = maxy = start // w
        size = 0
        while stack:
            i = stack.pop()
            size += 1
            x, y = i % w, i // w
            minx, maxx = min(minx, x), max(maxx, x)
            miny, maxy = min(miny, y), max(maxy, y)
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < w and 0 <= ny < h:
                    j = ny * w + nx
                    if face[j] and not seen[j]:
                        seen[j] = 1
                        stack.append(j)
        if best is None or size > best[0]:
            best = (size, minx, miny, maxx, maxy)
    return best[1], best[2], best[3], best[4]


def draw_legend(img, label=None, arrow=None):
    # Legend and arrows are centered on the actual face interior,
    # measured per glyph (border/shadow excluded).
    w, h = img.size
    x0, y0, x1, y1 = face_rect(img)
    fw, fh = x1 - x0 + 1, y1 - y0 + 1
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    draw = ImageDraw.Draw(img)
    if arrow:
        # Printed arrow legend (shaft + head), centered on the face.
        half = int(min(fw, fh) * 0.31)
        head_w = int(min(fw, fh) * 0.20)
        head_l = int(min(fw, fh) * 0.22)
        thick = max(2, int(min(fw, fh) * 0.055))
        ink = (0, 0, 0, 255)
        if arrow in ("up", "down"):
            s = -1 if arrow == "up" else 1
            tip = (cx, cy + s * half)
            base_y = cy + s * (half - head_l)
            draw.polygon([tip, (cx - head_w, base_y), (cx + head_w, base_y)], fill=ink)
            draw.rectangle([cx - thick, min(base_y, cy - s * half), cx + thick,
                            max(base_y, cy - s * half)], fill=ink)
        else:
            s = -1 if arrow == "left" else 1
            tip = (cx + s * half, cy)
            base_x = cx + s * (half - head_l)
            draw.polygon([tip, (base_x, cy - head_w), (base_x, cy + head_w)], fill=ink)
            draw.rectangle([min(base_x, cx - s * half), cy - thick,
                            max(base_x, cx - s * half), cy + thick], fill=ink)
        return img
    font = None
    for size in range(int(fh * 0.62), 12, -2):  # +20% over the first cut
        trial = ImageFont.truetype(LABEL_FONT, size)
        box = draw.textbbox((0, 0), label, font=trial)
        if box[2] - box[0] <= fw * 0.84 and box[3] - box[1] <= fh * 0.66:
            font = trial
            break
    if font is None:
        font = ImageFont.truetype(LABEL_FONT, 14)
    box = draw.textbbox((0, 0), label, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    draw.text((cx - tw // 2 - box[0], cy - th // 2 - box[1]), label,
              font=font, fill=(0, 0, 0, 255))
    return img


def flood_face(img):
    # Flood the exterior (connected to the canvas corners) with a
    # marker; every remaining transparent pixel is enclosed face.
    ImageDraw.floodfill(img, (0, 0), MARKER)
    w, h = img.size
    px = img.load()
    for y in range(h):
        c = gradient_at(y, h)
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                px[x, y] = c
            elif (r, g, b, a) == MARKER:
                px[x, y] = (0, 0, 0, 0)
    return img.crop(img.getbbox())


FUNCTION_KEYS = {
    "a": "enter", "b": "alt", "c": "ctrl", "d": "fn", "e": "tab",
    "f": "capslock", "g": "shift", "h": "backspace", "i": "insert",
    "j": "home", "k": "delete", "l": "end", "m": "esc",
    "n": "command", "o": "option", "p": "numlock",
    "q": "arrow-up", "r": "arrow-down", "s": "arrow-left",
    "t": "arrow-right", "u": "pgdn", "v": "pgup", "w": "space",
    "x": "printscreen", "y": "windowskey",
}
PUNCT_NAMES = {
    ".": "period", ",": "comma", "/": "slash", ";": "semicolon",
    "'": "quote", "[": "bracket-left", "]": "bracket-right",
    "\\": "backslash", "-": "minus", "=": "equals", "`": "grave",
    "~": "tilde", "!": "exclaim", "@": "at", "#": "hash",
    "$": "dollar", "%": "percent", "^": "circumflex", "&": "ampersand",
    "*": "asterisk", "(": "paren-left", ")": "paren-right",
    "_": "underscore", "+": "plus", "{": "brace-left",
    "}": "brace-right", "|": "pipe", ":": "colon",
    '"': "quotedbl", "<": "less", ">": "greater", "?": "question",
}
KEEP = {"style-samples.png", "font-samples-212.png", "flood-samples.png"}
LABEL_FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
FUNCTION_LABELS = {
    "enter": "Enter", "alt": "Alt", "ctrl": "Ctrl", "fn": "Fn",
    "tab": "Tab", "capslock": "Caps Lock", "shift": "Shift",
    "backspace": "Backspace", "insert": "Insert", "home": "Home",
    "delete": "Delete", "end": "End", "esc": "Esc",
    "command": "Command", "option": "Option", "numlock": "Num Lock",
    "pgdn": "PgDn", "pgup": "PgUp", "space": "Space",
    "printscreen": "Print Screen", "windowskey": "Windows",
}


def finished(ch, label=None, arrow=None):
    return draw_legend(erase_legend(flood_face(render(ch))), label, arrow)


def main():
    keys = {}
    for ch in string.ascii_uppercase + string.digits:
        keys[ch] = finished(ch, label=ch)
    arrows = {"arrow-up", "arrow-down", "arrow-left", "arrow-right"}
    for ch, name in FUNCTION_KEYS.items():
        if name in arrows:
            keys[name] = finished(ch, arrow=name.split("-")[1])
        else:
            keys[name] = finished(ch, label=FUNCTION_LABELS[name])
    for ch, name in PUNCT_NAMES.items():
        keys[name] = finished(ch, label=ch)

    for stale in os.listdir(HERE):
        if stale.endswith(".png") and stale not in KEEP:
            os.remove(os.path.join(HERE, stale))
    for name, img in keys.items():
        img.save(os.path.join(HERE, f"{name}.png"))
    write_preview(keys)
    print(f"wrote {len(keys)} keycap PNGs to {HERE}")


def write_preview(keys):
    names = (["ctrl", "shift", "alt", "enter", "tab", "esc", "backspace", "space"]
             + ["arrow-up", "arrow-down", "arrow-left", "arrow-right"]
             + list(string.ascii_uppercase))
    cell_w, cell_h = 320, 200
    cols = 6
    rows = (len(names) + cols - 1) // cols
    checker = Image.new("RGBA", (cols * cell_w, rows * cell_h), (255, 255, 255, 255))
    cd = ImageDraw.Draw(checker)
    for yy in range(0, checker.height, 20):
        for xx in range(0, checker.width, 20):
            if (xx // 20 + yy // 20) % 2:
                cd.rectangle([xx, yy, xx + 19, yy + 19], fill=(200, 200, 200, 255))
    for i, name in enumerate(names):
        img = keys[name].copy()
        img.thumbnail((cell_w - 16, cell_h - 16))
        x = (i % cols) * cell_w + (cell_w - img.width) // 2
        y = (i // cols) * cell_h + (cell_h - img.height) // 2
        checker.alpha_composite(img, (x, y))
    checker.save(os.path.join(HERE, "preview.png"))


if __name__ == "__main__":
    main()
