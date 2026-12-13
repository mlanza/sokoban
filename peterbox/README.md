# PeterBox levels

Level data gathered from one site: Bisqwit's PeterBox,
<https://bisqwit.iki.fi/jsgames/peterbox/game.js> (chosen from
`more-levels.md`, first entry).

## Contents

- `game.js` — the downloaded PeterBox game script, unmodified
  (128258 bytes, sha256 `133053b96b783bd86ce448b5c439c412ac3525b1354a8a3c86362138bed5114c`).
  Its `maps` array holds all 60 levels as tile grids plus
  `blocks`/`goals`/`player` position lists.
- `transform.js` — Deno CLI converting `game.js` to this repo's `.sok`
  format. See its header for the tile decoding and conversion rules.
- `../level-data/peterbox.sok` — the converted collection (60 levels, in `game.js`
  order; PeterBox names them 1-1 through 12-5), in the same shape as
  `levels.sok`/`boxxle.sok`: `# Sokoban`, `## Level N`, a
  `:: Source:` line, and a fenced board. No solutions.

## Source format and conversion rules

Decoding is read off `game.js` itself (`set_tilemap`): a tile is
walkable iff `(tile & 3) == 1`. Full rules: `../conversion-rules.md`.

| source tile | `.sok` | meaning |
| --- | --- | --- |
| 4 | `#` (when kept; see below) | wall |
| 1, 5 | space (5 is floor in a dead zone) | floor |
| 6 | space | void outside the room |
| goal overlay | `.`, or `*`/`+` with crate/worker | goal |
| `blocks`/`player` overlays | `$`/`@` (or `*`/`+` on goals) | crate/worker |

- Outside/void: tile 6 becomes a space (outside-the-room). No floor
  tile is ever adjacent to a void tile in the shipped maps (checked:
  0 adjacencies), so rooms are wall-enclosed; core's flood reads
  exterior-connected spaces as void, and any void sealed between
  kept walls stays unreachable behind them.
- Excess depth spaced away: a wall tile is kept only if
  orthogonally adjacent to a walkable tile; deeper fill becomes
  spaces. Every walkable cell keeps the same wall/open neighbours.
- Orthogonal wall paths: where two kept walls meet only diagonally
  in a 2x2 block, the block's non-walkable corners are filled back
  in (to a fixed point). 49 diagonal joints remain, all genuine
  pinch points whose other corners are floor on both sides.
- Bounding box: each board is emitted in the uniform rectangle
  bounding the kept walls and walkable cells, rows padded with
  spaces (leading/trailing spaces preserved). 4,810 walls remain
  of the source's 4,830 wall tiles.

## Regenerate

From the repo root:

```sh
deno run --allow-read --allow-write peterbox/transform.js
# or, streaming:
cat peterbox/game.js | deno run --allow-read --allow-write peterbox/transform.js --input - --output - > level-data/peterbox.sok
```

To refresh the source snapshot first:

```sh
curl -fsSL https://bisqwit.iki.fi/jsgames/peterbox/game.js -o peterbox/game.js
```

## Verification performed

Scripts in `../.work/peterbox-check/` (evidence, not deliverables):

- Independent comparison (`check_independent.py`, written separately
  from the transformer): expected boards re-derived from `game.js`
  map data under the rules above, compared cell-for-cell against
  `level-data/peterbox.sok`; neighbour adjacency of every walkable cell and
  the worker's reachable walkable component checked identical to
  the source. PASS on all 60 levels.
- Repo parser/core (`check_repo_core.js`): every level loads through
  `sok/parse.js` + `structureSok`/`levelAt` (worker present,
  crates == dests enforced), coordinates matching the source under
  the documented conversion. PASS on all 60 levels.
- Regeneration: file→file and stdin→stdout reproduce
  `level-data/peterbox.sok` byte-for-byte (sha256
  `91fa7e8244cb9ef3216d1564d18808951f0d05315dfa6aa759203a608b769e8f`);
  malformed input and unknown flags exit 1.
- `deno check peterbox/transform.js` passes; `deno task test`
  passes (32/32).

Not verified: solvability/solutions (out of scope for conversions).
