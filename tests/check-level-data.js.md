# Level-Data Guard Rails

## Responsibilities

Deterministic structural checks over every `.sok` in `level-data/`, from `level-data/conversion-rules.md` — no source material and no inference involved. Hard failures: a level without a worker or with crates != goals (§8.1; boxxle L48/L56 ship surplus goals in the original Boxxle data and are allowlisted by exact count), a walkable fixture on the structured board boundary (§4), a bridgeable diagonal wall joint (§6; pinch points with both other corners walkable are the documented exception), source inheritance that is not all or nothing (§7: either one collection `:: Source:` covering every level with no per-level sources, or no collection source and a per-level `:: Source:` on every level), and `main.css` renderer ranges that stop short of the largest board or tile coordinates in the data (§§8.5, 10). Ragged raw row widths, pinch joints, deep walls, and phantom-ground spaces outside the worker-connected component are reported per file as evidence, not verdicts — originals and sealed pockets legitimately carry them (§§3, 8.4)

Per-conversion checks against source material (independent checker, regeneration byte-for-byte, reachability equivalence) stay conversion-time work under `conversion-rules.md` §8; this check is the standing guard that committed data keeps the structural invariants those conversions established

## Validation

`deno task check-level-data` from the repository root; also part of `deno task check`
