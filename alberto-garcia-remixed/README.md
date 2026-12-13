# Alberto Garcia remixed levels

Level data gathered from one site: the pCloud publink listed in
`more-levels.md`,
<https://u.pcloud.link/publink/show?code=XZltAWkZXOvJQpySkOQ4OgVcPPUPDhtJQ8t7>,
which serves `Alberto_Garcia_remixed.zip` (Alberto García's levels
remixed by Jordi Domènech, Sokoban-JD blog, January 2013; the `.txt`
inside carries the collection's CC BY-NC-ND license note). Downloaded
2026-12-13 (UTC); byte sizes and sha256 below. A fresh re-download
(fresh page → fresh download link → zip → `.txt`) reproduced the zip
and the `.txt` byte-for-byte; the saved page differs from a fresh one
only in pCloud's rotating download-token string (same length, same
content otherwise).

## Contents

- `publink.html` — the pCloud publink page, as downloaded (its
  `downloadlink` field names the zip below).
- `Alberto_Garcia_remixed.zip` — the downloaded archive, unmodified.
- `Alberto_Garcia_remixed.txt` — the single file inside the zip,
  extracted unmodified (26622 bytes): collection header/license,
  then 90 boards, each followed by `Author:`/`Title:`/`Comment:`
  metadata lines.
- `transform.js` — Deno CLI converting the `.txt` to this repo's
  `.sok` format. See its header for the decoding and conversion rules.
- `../level-data/alberto-garcia-remixed.sok` — the converted collection
  (90 levels at the repo root, in file order): `# Sokoban`,
  `## Level N`, a `:: Source:` line citing the publink URL, and a
  fenced board. No solutions (the source carries none).

## Source format and cell mapping

The `.txt` already uses this repo's board characters (verified
against the file itself; there is no second representation):

| source | `.sok` | meaning |
| --- | --- | --- |
| `#` | `#` (when kept; see below) | wall |
| space | space | floor, or outside-the-room (see below) |
| `.` | `.` | goal |
| `$` | `$` | crate |
| `*` | `*` | crate on goal |
| `@` | `@` | worker |
| `+` | `+` | worker on goal |

Counts over all 90 source boards: 6492 walls, 740 crates, 740 goals,
90 workers; every board has exactly 1 worker and crates == goals,
and no two boards (raw or converted) are identical.

Outside handling: there is no void character. Spaces flood-connected
to the board edge are outside-the-room (core's flood reads them as
void); enclosed spaces are floor. Ragged rows are padded on the right
with spaces to the board's widest row before trimming, because the
repo parser/core pads short rows with void. Phantom ground: 83 space
fixtures in 12 levels sit outside the worker-connected component —
every one traces to an enclosed source space (sealed floor pockets in
Levels 38 (32) and 74 (22), smaller pockets in Levels 8, 40, 47, 54,
56, 67, 73, 77, 86, 89). They render as void; play is unaffected
(every entity is in the worker's component).

Excess walls are spaced away ("just a wall, not a bunker"): a wall
cell is kept only if orthogonally adjacent to a non-wall cell;
diagonal-only wall joints are bridged by filling wall corners back
in, to a fixed point — 16 joints remain unbridgeable because their
filler corners are floor/entity cells (genuine pinch points).
6482 walls remain of the source's 6492. Every original non-wall cell
keeps the same wall/open neighbours (checked for all 90).

Outer wall: every board must have one. No board here needed the
one-cell `#` ring (no walkable cell sits on a trimmed boundary), but
the transformer adds it wherever one would.

Selection: only standard boards are converted — a board with an
entity outside the worker-connected component would be skipped and
reported; none of the 90 needed it.

## Regenerate

From the repo root:

```sh
deno run --allow-read --allow-write alberto-garcia-remixed/transform.js
# stdin/stdout (byte-identical):
cat alberto-garcia-remixed/Alberto_Garcia_remixed.txt | deno run --allow-read alberto-garcia-remixed/transform.js --input - --output - > level-data/alberto-garcia-remixed.sok
# from the snapshot directory (also byte-identical):
deno run --allow-read --allow-write alberto-garcia-remixed/transform.js --input ./alberto-garcia-remixed --output .work/alberto-garcia-remixed.sok
```

To refresh the snapshot, fetch the publink page, download the zip
from its `downloadlink`, and extract the `.txt` unmodified.

## Verification performed

Checks were run from scripts in `.work/alberto-check/` (evidence, not
part of the deliverable). Every checker prints per-level progress as
it runs (see `../conversion-rules.md` §8, "show breathing").

- Independent comparison (`check_independent.py`, written separately
  from the transformer): expected boards re-derived from the `.txt`
  under the documented rules (padding, wall spacing, bridging,
  outer-wall check, selection, de-duplication), compared
  cell-for-cell against `level-data/alberto-garcia-remixed.sok` — exact board
  strings, uniform row widths on disk, source lines, order — plus
  per-level neighbour-adjacency preservation, worker-component
  equivalence (every entity in the worker's component), pinch-joint
  audit, and phantom tracing. Result: PASS, no mismatches (90 raw
  boards, 90 levels, 16 pinch joints, 83 phantom fixtures traced to
  enclosed source spaces).
- Repo parser/core (`check_repo_core.js`): every level loads through
  `sok/parse.js` + `structureSok`/`levelAt` in `sokoban/core.js`
  (worker present, crates == dests enforced), coordinates match the
  `.sok` rows exactly; maximum size 32x22 (within `main.css` ranges:
  cols/rows 1–32, x/y 0–31); phantom audit agrees (83 fixtures in
  the same 12 levels). Result: PASS on all 90 levels (6482 walls,
  740 crates).
- Regeneration: file→file, stdin→stdout, and directory inputs all
  reproduce `level-data/alberto-garcia-remixed.sok` byte-for-byte (sha256
  `da265e2ae1637482e7c787bd960f58877c4c6b3a21c2def7157b79311e7f7589`).
  Malformed inputs (garbage, crate/goal mismatch) exit 1.
- Re-download: fresh publink page → download link → zip → `.txt`
  compared byte-for-byte against the snapshot (identical; only the
  page's rotating token differs).
- `deno check alberto-garcia-remixed/transform.js` passes;
  `deno task test` passes (32/32).

Not verified: solvability/solutions (the source carries none and this
conversion does not attempt them).

## Downloads (2026-12-13, UTC)

The publink page embeds a rotating download token, so its bytes vary
between fetches; the zip and the `.txt` inside it are stable (verified
by re-download above).

| file | bytes | sha256 |
| --- | --- | --- |
| `alberto-garcia-remixed/publink.html` | 7893 | `d2161c8425828f7d5a1fe4083511f6590d636e0c3de2d27d8ddf9be5f8aa2f5c` |
| `alberto-garcia-remixed/Alberto_Garcia_remixed.zip` | 5829 | `11a7857ea7637696dd9e14428aa4121367f8f6313357aacf4c8831d4963d75ca` |
| `alberto-garcia-remixed/Alberto_Garcia_remixed.txt` | 26622 | `c5e8a5c46280ea5b724b33031e7d6b0542ed0d54e5d3cf902e1338e53f9d54ea` |
