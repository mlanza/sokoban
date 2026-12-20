# Conversion rules

Rules for converting a Sokoban level collection from an external site
into this repo's `.sok` format. Written so a future agent can pick up
a new site and produce a conversion the Director can trust without
re-deriving the lessons below. Worked examples: `level-data/peterbox.sok`
(cautionary) and `level-data/auto52.sok` (reference implementation).

## 1. Capture the source before converting

- Use only the one site the Director assigned. Read it before writing
  any conversion code.
- Work in a folder: do the capture and conversion work for that one
  site in a new folder named for the collection. Download the source
  material there, unmodified: page, level files, and any tile images
  the page references. Keep checkers and receipts in ignored `.work/`
  (§8), not in the collection folder. The folder is work cruft, not
  deliverable: once the converted `.sok` is verified in `level-data/`
  (§7), delete the collection folder entirely — snapshot, transformer,
  and README go with it.
- During the work, the collection folder's `README.md` records
  provenance: source URL, download date, and byte size + sha256 of
  every download. Re-download once and compare byte-for-byte to prove
  the snapshot is faithful. (Provenance lives in the conversion report
  and commit message once the folder is deleted.)
- If the site has no usable level data (images with no text/grid
  anywhere, say), stop and say so with the evidence. Never invent
  boards.

## 2. Derive the cell mapping from the source itself

- Never assume a tile mapping. Read it off evidence inside the source:
  its rendering code, its HTML tile images and ALT text, its docs, or
  its format spec — and cite that evidence in the collection README.
- If the site carries the same boards in two representations (e.g.
  `.txt` files *and* an HTML image rendering), that is gold: it fixes
  the mapping independently and later becomes your verification route.
- Standard target characters: `#` wall, space floor, `.` goal, `$`
  crate, `*` crate-on-goal, `@` worker, `+` worker-on-goal. Any source
  character outside your evidence-backed mapping is malformed input,
  not a guess.
- Derive walkability from the source's own predicate, not from tile
  numbers. PeterBox's `set_tilemap` walks iff `(tile & 3) == 1`, so
  tile 5 (dead-zone floor) is floor even though it differs from 1.
  Variants that share the walkable bits are the same kind of cell.

## 3. Outside/void is where conversions break — decide it explicitly

For every source cell kind, state in writing what it becomes: wall,
floor, goal, crate variants, worker variants, or true void.

Know how this repo reads boards before choosing (`sok/README.md`,
`sok/parse.js`, `libs/sokoban/core.js`):

- `sok/parse.js` keeps fenced board lines raw, leading/trailing
  spaces included. Do not trim board rows.
- `structureSok` in `libs/sokoban/core.js` pads short rows and the whole
  board with void (`null`), then floods: spaces reachable from
  outside the board become void; enclosed spaces stay floor. Goals
  are not flooded.
- Therefore: trailing floor spaces must be emitted (a short row
  silently becomes void), and void cells inside a board's bounding
  rectangle must never become walkable floor — either they stay
  enclosed behind walls, or they connect to the outside flood.
- Keep three source categories distinct even when the source treats
  two of them alike mechanically. PeterBox wall (4) and void (6) are
  both unwalkable in its engine, but they are different things in
  the level: wall encloses the rooms, void is outside them. Map
  wall to `#` candidates and void to outside-space; never let the
  conversion blur them.
- Audit category adjacencies in the source as evidence. PeterBox:
  floor tiles are never adjacent to void tiles (0 adjacencies in 60
  maps), which proves every room is wall-enclosed. If a source does
  put floor next to void, the conversion must still leave that
  neighbour blocked (wall, or space the flood/void rules make
  unwalkable) — check it level by level.
- Sealed pockets: void or spaced-away fill enclosed by kept walls
  is not reached by core's exterior flood, so it stays a ` ` fixture
  — indistinguishable in the fixture grid from genuine floor. The
  conversion checker must therefore audit "phantom ground": space
  fixtures outside the worker-connected component (§8). Each one
  must trace back to a non-walkable source cell. On screen the
  renderer draws only enclosed ground; phantom ground renders as
  void (see §10).

## 4. Board shape: keep the bounding box, keep placement

- Emit each board in its original rectangle: the bounding box of the
  cells that remain after §5, all rows the same width, padded with
  spaces. Ragged silhouettes inside the rectangle are fine — that is
  what `levels.sok` looks like.
- Every board must have an outer wall: no walkable cell may sit on
  the emitted board's boundary, where the grid edge — not a wall —
  is what blocks the worker and the board renders broken. If a
  walkable cell lands on the boundary, just add an outer wall: a
  one-cell `#` ring around the board. The edge was blocked void
  before and is blocked wall now, so play is unchanged; do not drop
  the level for this, and do not leave the edge to do a wall's job.
- Do not crop to the bounding box of entities, do not left-justify,
  do not otherwise re-place a board. A narrow or short source board
  keeps its alignment relative to the source layout; if you must
  change placement, document why. (The PeterBox attempt failed
  exactly here: cropped, left-justified boards with walls gone
  missing, all "verified" by re-deriving them with the same mapping
  used to convert. PeterBox also cropped to the *non-void* box; the
  box must be taken over the cells that remain after §5, so removed
  outer fill cannot hold the board's placement hostage either.)

## 5. Space away excess wall depth — just a wall, not a bunker

Source boards are often rooms carved out of solid wall fill. Wall
cells not orthogonally adjacent to any non-wall cell do nothing: the
wall layer in front of them already blocks the worker (and crates)
on every side they face. The character cannot blow up even one wall,
so depth beyond the first layer buys nothing.

- Keep exactly the `#` cells that touch a non-wall cell (floor,
  crate, goal, worker). Turn every other `#` into a space —
  outside-the-room, the usual Sokoban convention. Core's flood then
  reads exterior fill as void; fill sealed between kept walls stays
  an unreachable pocket behind those walls. Depth is measured
  across wall tiles only: void is a separate category (§3), not
  wall fill. In PeterBox the void was the fill and the walls were
  already near single-depth (4,810 of 4,830 wall tiles kept); in
  Auto52 the wall tiles were the fill (1,484 of 2,213 kept).
- This preserves play exactly: every original non-wall cell keeps
  the same wall/open neighbours, because spaced-away fill touches
  no non-wall cell by construction. Verify that claim per level (§8).

## 6. Walls trace orthogonal paths

Thinning (§5) leaves wall corners that meet only diagonally — a
staircase of corner-point contacts instead of a wall line.

- Where two kept walls are diagonal corners of a 2×2 block, fill the
  block's filler corner(s) back in as `#`, joining them orthogonally.
  Repeat to a fixed point. Filling filler is safe for the same
  reason as §5: filler touches no non-wall cell, so no floor cell's
  neighbours change. The corner being filled may be a void cell
  squaring an outside corner (PeterBox: 5 such cells) — the rule is
  "never fill a walkable cell", and blocked stays blocked either
  way, so filling any non-walkable corner preserves adjacency.
- Never fill a floor, crate, goal, or worker cell to make a joint.
  A diagonal joint whose other corners are both floor/entity cells
  is a genuine pinch point between two pockets (two in Auto52:
  Levels 38 and 45) and stays diagonal; likewise a genuine
  single-cell pillar wall stays a pillar. Document such exceptions
  instead of forcing them.

## 7. The transformer is a real CLI

Per collection, `transform.js` in the collection folder:

- Deno, no dependencies, no build step; repo style (2-space indent,
  `const` over `let`, no block-bodied arrow functions).
- Flags: `--input`/`--output` (path or `-` for stdin/stdout),
  `--source`, `--title`, `--help`; sensible defaults that regenerate
  the checked-in `.sok` from the checked-in snapshot.
- Auto-detect the input forms the source actually offers (page HTML,
  level files, directory of them, plain text) — but every form must
  be genuinely parsed. Never embed the converted boards in the
  transformer; it must work on a fresh download.
- Exit 1 with a clear message on malformed input: unknown tile
  character/image, missing or multiple workers, crate/goal count
  mismatch, empty board, no boards found.
- Output shape exactly like a checked-in collection: `# <Collection Name>`
  title, `## Level N` in source order, one `:: Source:` line per
  level citing that level's source URL, fenced ` ``` text ` board.
  No solutions unless the source carries them.
- When the same source covers the whole file, put one `:: Source:`
  line up top, right after `# <Collection Name>`, instead of repeating it on
  every level. `structureSok` propagates the collection source to
  levels without their own; a level's own `:: Source:` (when levels
  cite different URLs) still wins and stays per-level.
- Inheritance is all or nothing: a file carries either the one
  collection source up top with no per-level sources, or no
  collection source and a per-level `:: Source:` on *every* level.
  A level with neither — or a per-level source under a collection
  source — is malformed provenance, not a third shape. (Guarded by
  `tests/check-level-data.js`.) The collection source must be one
  attribution: when a file aggregates several pages under one host,
  cite the host root (e.g. `https://sokoban-jd.blogspot.com` in
  `sokoban-jd.sok`) rather than stacking per-page URLs up top —
  `structureSok` propagates the collection source to every level,
  and the app renders it as each level's source link, so a stacked
  list would misattribute every level.
- Keep collections consistent: all converted `.sok` files live
  together in `level-data/`, named for the collection (e.g.
  `level-data/auto52.sok`, `level-data/peterbox.sok`), and the app
  loads them from there (`libs/sokoban/main/client-selection.js` `resolveFile`). The
  collection folder used during conversion is deleted once the
  `.sok` is verified (§1) — neither it nor `.work/` cruft remains
  in the repo.

## 8. Verification must be independent of the conversion

- Do not verify output only against your own assumptions or your own
  mapping — that is how the PeterBox conversion passed every check
  while producing flawed boards.
- Required checks, every level (simple levels passing proves nothing;
  look hardest at the largest/most irregular):
  1. Load the `.sok` through the repo's own `sok/parse.js` +
     `libs/sokoban/core.js` (`structureSok`/`levelAt`): every level
     structures without error — worker present, crate count == goal
     count — and structured wall/goal/crate/worker coordinates match
     the source under the documented trim.
  2. Independent comparison: a separately written checker derives
     expectations from the source by a route independent of the
     transformer's mapping where possible (the site's own rendering,
     a second file representation), then compares wall/floor/goal/
     crate/worker cell sets, exact board strings, shape, order, and
     source lines against the `.sok`. Include the §5/§6 invariants:
     no spaced-away cell reachable without crossing a kept wall,
     neighbour adjacency unchanged for every original non-wall
     cell, no bridgeable diagonal wall joint remaining. Report any
     mismatch; there must be none unexplained.
  3. Regeneration: file→file and stdin→stdout both reproduce the
     `.sok` byte-for-byte (show sha256); malformed input exits
     nonzero.
  3. Reachability equivalence: the worker's connected walkable
     component in the source (tiles walkable per the source predicate,
     crates treated as passable tiles) must be identical, cell for
     cell, to the converted board's component. This catches void
     pockets leaking into playability and genuine floor being
     sealed off — failures exact-string comparison against your own
     trim rule cannot see.
  4. Enclosure / phantom-floor audit on the structured fixtures:
     the play component must be fully enclosed by the orthogonal
     wall path, and every ` ` fixture outside the worker-connected
     component is phantom ground that must trace to a non-walkable
     source cell (count them per level and report). A good level
     shows no floor outside its walls (§10).
  5. Renderer audit (§10): the collection's maximum cols/rows and
     maximum tile x/y must be covered by `main.css` rules
     (`[data-cols]`, `[data-rows]`, `[data-x]`, `[data-y]`), and the
     written `.sok` must have the asserted uniform row widths on
     disk — trailing spaces are load-bearing, so read the file back
     and measure it, don't trust the generator's in-memory strings.
     (Observed in practice: an editor stripped trailing spaces from
     a generated `.sok` after the fact. That is fixture-safe only
     when every stripped cell is void/filler — core pads short rows
     with void — so confirm no walkable cell sits at a row end, and
     regenerate as the last step.)
  6. `deno check <transformer>` passes; run the repo tests
     (`deno task test`).
- Keep per-conversion checkers (the ones that need source material)
  and receipts in ignored `.work/` during the work — evidence for
  the Director, not part of the deliverable. The standing
  source-independent invariants above (structure, boundary
  enclosure, bridgeable joints, renderer coverage) are committed
  as `tests/check-level-data.js` and run in `deno task check`, so
  committed data cannot silently lose them between conversions. Report what you actually
  ran and its results, plus anything you could not verify.
- Show breathing: any checker, transformer, download, or other
  program that can run more than a few seconds must print visible
  progress as it goes (per file or per level, flushed; stderr for
  CLIs, stdout for checkers). If the Director cannot tell a program
  is breathing — some work got done — they do not trust it. Never
  launch a silent long-running command; bound every flood/queue
  search to its board rectangle so it cannot wander forever.
- Solvability/solution checking is out of scope unless asked.

## 9. Repo hygiene

- Follow `AGENTS.md`: core stays pure, shell/UI stay out of
  conversions, tests live in `tests/`, exploratory material in
  `.work/`.
- Do not modify existing files or other collections' folders as part
  of a conversion. During the work, the collection README is the
  durable record: provenance, mapping evidence, void decision,
  trim/orthogonal decisions, regeneration commands, verification
  performed. Once the verified `.sok` is in `level-data/`, carry
  that record into the conversion report/commit message and delete
  the folder (§1) — the `.sok` is the deliverable, the folder was cruft.

## 10. What good looks like on screen

The Director's display criteria, learned from PeterBox Level 11
(19 columns wide: correct data, broken picture):

- The level is always centered. `#board` centers via `margin: 0 auto`
  plus an explicit width from `[data-cols="N"]` — but `main.css`
  enumerates sizes and tile coordinates as literal rules. When the
  ranges stopped at 17, a 19-wide board had no width rule (so no
  centering) and its x=18 tiles matched no `[data-x]` rule, piling
  up unpositioned at the board's edge. Ranges now cover cols/rows
  1–32 and x/y 0–31; extend them (or switch tiles to inline
  positioning) before converting anything larger. Audit this (§8.5)
  for every new collection — renderer limits are part of the
  conversion contract, and limits that stop mid-collection break
  only the widest levels.
- You should not see floor outside the walls. Void fixtures produce
  no tile at all (`contents()` skips `null`; tiles are absolutely
  positioned by `data-x`/`data-y`, so holes don't shift anything),
  but sealed pockets survive core's flood as ` ` fixtures. The
  renderer therefore draws ground only inside the worker-connected
  enclosed component; phantom ground outside it renders as void.
  If a level looks broken on screen, classify its fixtures first
  (wall / enclosed floor / phantom ground / void) before blaming
  the data — in Level 11 the data was right and the CSS range was
  wrong.
- A good level is fully enclosed by a wall, orthogonally connected:
  one continuous orthogonal wall path around the play area (§5, §6),
  with no floor leaking outside it and no diagonal-only joints
  except documented pinch points.

