# Cave Sokoban PNGs as a second skin — assessment

Historical assessment written before the skin switch existed; the
result is the `tileset.png`/`dudeset.png` beside this file. Source
graphics were downloaded from the Cave Sokoban page (see
`level-data/cave-sokoban.sok` provenance) but the third-party dumps
were not kept in the repo — re-download if the mapping must be
re-derived.

## What the repo skin needs (from main.css / main.js today)

- `images/tileset.png` (80×80, 16px cells), one image chosen per
  `data-what` in `main.css`: back-building `(0,0)`, building
  `(-32,0)`, dest `(-48,0)`, ground `(0,-16)`, ground-water
  `(0,-32)`, water `(0,-48)`, crate `(0,-64)`; void is hidden.
  `sokoban/core.js` `tile()` picks back-building vs building by
  whether the cell below is a wall, and water vs ground-water by the
  cell above.
- `images/dudeset.png` (120×100) for `#worker` (20×20 div):
  walk cycle (`walk` animation, 5 steps), facing flip, plus
  `slump` and `glee` (solved) animations.
- No skin/theme mechanism exists: `main.css` hardcodes both images.
  Adding a skin means adding a switch (e.g. a `skin` query param
  beside the existing `level-data` param, a class on the board,
  and per-skin `background-image`/`background-position` rules).

## What the Cave Sokoban PNGs contain

All 16×16 with alpha (colormap PNGs with tRNS), matching the repo
grid exactly. Frames inventoried from `data.json` object definitions
(exact atlas rectangles in `shared-0-sheet1.png` / `shared-0-sheet2.png`):

- `tile_map` tileset: 112×80 region at atlas (0,1), 7×5 tiles.
  Wall sets: purple brick tiles (0,1,2,7,9,14,15,16 — corner/edge
  pieces) and brown brick tiles (3,4,10,11). Floor: grey tiles
  21,22,23,24,28,29. Goal tile 25: yellow dashed outline with a
  transparent centre. Tiles 32/33: plain grey fill (void dressing).
- `spr_box`: one 16×16 crate frame at sheet2 (1,97).
- `spr_player`: IDLE 1 frame (101,33), WALK 2 frames (1,33),(33,33),
  PUSH 1 frame (37,65) — one facing only.
- `spr_box_slot`: frames at (91,97)/(109,97) are solid red/green
  squares — the game's own goal-state indicators, not needed by the
  repo renderer (dest tile + crate overlay already express it).
- UI art (buttons, arrows, title/win text) is present but the repo
  UI does not use sprite buttons.

Chosen-tile mapping for a cave skin tileset is straightforward:
building ← brown brick, back-building ← purple brick top piece,
ground ← grey floor tile 21 (or 28), dest ← tile 25 composited over
tile 21 (its centre is transparent), crate ← `spr_box` frame.

## Gaps

1. **Water**: no cave water art. `%` fixtures occur only in
   `level-data/levels.sok`. A cave skin must fall back to the
   current skin's water/ground-water tiles (copy those two cells
   into the generated tileset) or leave water levels mis-skinned.
2. **Worker animation**: cave has idle + 2-frame walk + push; the
   repo's `slump` and `glee` states and 5-step walk have no cave
   equivalents. Skin CSS overrides needed (2-step walk in 16×16
   cells, slump/glee mapped to idle/push or dropped), plus the
   20×20 worker div geometry adjusted to 16×16 frames.
3. **No switch exists** (above): the skin job includes adding the
   mechanism, not just dropping in PNGs.
4. **Provenance/licence**: the art is from a Lagged game by
   Anderson Antonello. Committing derived skin assets to this repo
   redistributes it; worth a conscious call (and attribution) by
   the Director before `save` pushes it.

## Verdict

**Complete enough to offer as a second skin**, with the composited
tileset (dest-over-floor, water cells copied from the current
tileset) and CSS overrides for worker size/animation. No core or
shell changes needed; the work is one generated `tileset.png` +
worker strip, a small CSS block, and a skin switch in `main.js`.
Not implemented here — this was the assessment job; say the word
to build it.

## Built (after assessment)

Director asked for the sheets in `images/` as `tileset-alt.png` /
`dudeset-alt.png`, selected with `&skin=alt`. Built by
`make-alt.py` (same-editor proof first, then wired): alt sheets
transplant cave tiles/frames into the standard sheets' exact cells
(water cells copied from the standard tileset as fallback; walk row
ping-pongs the 2 cave walk frames; glee = PUSH; slump = IDLE
repeated; 16px frames inset 2px in 20px worker cells).
`browser-client.js` parses `skin` (only `alt` recognized, else
default), `main.js` adds a `skin-alt` body class, `main.css`
overrides only the two `background-image` URLs under that class.
Verified: unit asserts, `deno task check`, headless Chrome
screenshots of Cave Sokoban Level 1 with and without `&skin=alt`
(`.work/skin-*.png`).
