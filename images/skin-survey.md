# Tileset survey of level-data/more-levels.md sites

For spare skins (repo already has hazmat = original, cave = Lagged
Cave Sokoban; auto52 has since been added from §1 below). Research
notes from 2026-12-12: the downloaded third-party graphics, games,
and source dumps behind this survey were not kept in the repo —
re-download from the URLs below if a spare skin is ever built. Repo skin needs, per skin: wall (back-building +
building spots), floor, goal, crate, water/ground-water (no source
below has water art — copy hazmat cells as fallback, as cave does),
and worker frames for idle/walk/(glee)/(slump) rows.

## 1. Auto52 (Yoshio) — complete, simplest extraction

`https://www.ne.jp/asahi/ai/yoshio/sokoban/auto52/index.html` renders
every level as 16×16 `<IMG>` tiles (3328 images), which is itself the
mapping proof (compare against the `.sok` texts, already converted
to `level-data/auto52.sok`):

- `../image/p_block.gif` wall (grey bricks, one variant)
- `../image/p_space.gif` floor (transparent/empty)
- `../image/p_goal.gif` goal (red dot)
- `../image/p_bag.gif` crate; `p_bag_goal.gif` crate-on-goal
- `../image/p_man.gif` worker (single frame)

Downloaded to `auto52/`. Gaps: one wall tile (reuse for
back-building or derive a top-edge variant), transparent floor
(needs compositing on an opaque fill), single-frame worker
(walk/slump/glee rows repeat it), no water.

## 2. SYASokoban via Graysky Games — proper theme system

`https://grayskygames.com/sokoban` (trailing slash 404s) links the
game; the zip there 404s, but the source is on GitHub
(`davidjoffe/sokoban`, BSD-linked on the page). Downloaded tarball;
theme at `data/sokoban/themes/default/`: `sprites{4,8,16,24,32}.bmp`
(128×128 at 16px) plus `borders*.bmp` (window frame, not board
tiles) and PSD sources in `datasrc/`.

Mapping is in the source enum (`src/Sokoban.cpp`/`Sokoban.h`):
`sokBLANK=1`, `sokCRATEDEST=9`, `sokWALL=16..31` (16 directional
wall pieces), `sokWALL_CRACKED=37`, `sokCRATE=39`, `sokCRATEDONE=47`;
grid is row-major over surface width (`djDrawSprite`); transparency
is the green color key `(0,255,0)` set in `STileSet::Load`. Worker
walk frames are the blue character cells in sheet rows 4–5.

Gaps: BMP needs color-keying out; sheet is sparse/mixed (fonts and
UI share the atlas? no — sprites sheet only, but many cells are
worker animation frames); no water; borders sheet is UI chrome,
not needed.

## 3. PeterBox (Bisqwit) — 12 tilesets in one game

`game.js` levels carry `tileset`/`palette` pairs 0–11. Per level the
floor/wall art is pre-rendered into `bg/1/<level>.png` (304×256 =
19×16 cells; e.g. tileset 0 green checkerboard + teal walls,
tileset 1 green studs + purple floor, later ones orange/brown).
Crate/goal overlays are real files per palette/tileset:
`<pal>/<set>/0.gif` crate, `0b.gif` crate-on-goal, `1b.gif` goal
marker (all 16×16 GIFs, verified downloadable). Player frames live
in `player/<n>.png|gif` with walk/grab/push/exit/kick tables in
`game.js` (facing variants exist, but frames are slices of a
taller character — usable with care).

Extraction route with a perfect mapping: the `map` arrays in
`game.js` give tile values per cell (1 floor, 5 dead-zone floor,
4 wall, 6 void; walkable iff `(tile & 3) == 1` per `set_tilemap`),
so wall/floor tiles can be cropped cell-exact from a level's bg
PNG (pick straight wall pieces; bg art is neighbor-shaded).

Gaps: no standalone wall/floor tile files (crop instead), no water,
player frame slicing is fiddly. Upside: up to 12 distinct skins.

## 4. sokoban.dk Frontpage 2018 — screenshots only

The article pages embed per-level screenshots (e.g.
`2018-07-29-EpsilonRev.png`) rendered by external players (YASC
themes etc.). Tiles could be cropped from a screenshot grid using
the already-converted `frontpage-2018.sok` boards as the mapping,
but the renderer/theme varies per screenshot. Possible, fiddly.

## 5. sokoban-jd.blogspot.com — screenshots + text collections

Collection index with screenshot images (1600px board renders,
e.g. the Microban shot) and links to pCloud text zips and a few
playable sites: abel martin's Skinner page (screenshots + .txt
only), Sneezing Tiger (old Mac binaries, one title screenshot).
Screenshot cropping is possible but provenance/renderer is unknown;
no clean tileset files. Low priority.

## 6. pCloud link in more-levels.md — no graphics

`Alberto_Garcia_remixed.zip` contains one `.txt` levels file
(already converted to `alberto-garcia-remixed.sok`).

## Ranking for a next skin

1. **Auto52** — complete 16px GIF set, mapping proven by its own
   HTML rendering; smallest extraction job.
2. **PeterBox** — most skins (12 palettes); crop tiles from bg
   PNGs using the in-code maps; crate/goal/player files exist.
3. **SYASokoban** — real theme system with rich wall variants and
   5 sizes; needs BMP color-keying and enum-guided cell picks.

All three lack water art (hazmat fallback as with cave).

## Built: Auto52 skin

Chosen by the Director (demo 1 of 3). Sheets built by
`auto52/make-sheets.py` into `images/auto52/{tileset,dudeset}.png`
(same spots/format as cave: p_block in both wall spots, p_space
composited on light fill as ground, p_goal over ground as dest,
p_bag crate, p_man repeated across worker rows inset 2px, hazmat
water cells copied as fallback). `?skin=auto52` selects it;
`level-data/auto52.sok` carries `:: Skin: auto52` so the collection
renders in its own art by default. Verified by full deno task
check and headless Chrome screenshots (file-driven, query-driven,
plus cave/hazmat regressions byte-identical).
