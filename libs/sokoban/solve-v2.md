# solve-v2

Resume notes for the push-based Sokoban solver. Status at handoff: about 90% complete. The solver and its Deno tests are implemented and passing; what remains is optional tuning and a final comparison report.

## Files

- `libs/sokoban/solve-v2.js` - solver module, left as-is at handoff.
- `tests/solve-v2_test.js` - 7 Deno tests, all passing.
- This document.

`solve.js` and `core.js` are untouched. `solve-v2.js` is additive and imports nothing.

## Algorithm summary

- Search over crate configurations, not individual moves.
- Worker position normalized to a canonical representative of its reachable region for state deduplication.
- Edges are pushes. A push is legal when the worker can reach the pushing side and the target square is open and crate-free.
- A* with an admissible-ish heuristic: Hungarian minimum-cost matching of crates to goals using reverse-BFS push distances (walls and worker-behind constraints included).
- Deadlock pruning:
  - dead squares derived from the same reverse BFS from every goal;
  - 2x2 wall/crate freeze blocks (unless every frozen crate is home).
- Deduplication key: canonical worker region + sorted crate coordinates.
- The push chain is replayed at the end, expanding each push into the shortest walk to the pushing side plus the push direction, so `moves` are full direction words that replay to a solved board.
- Optional `{ maxNodes }` second argument (default 200000) bounds search; a capped search returns `reason: "Search limit reached."`.

## Result shape

```js
{ solved, steps, moves, pushes, explored, deadlocked, reason }
```

`steps` is `moves.length`; `pushes` is the number of crate pushes. Deadlocked and capped searches return no moves.

## What works

- One-push level.
- Multi-push levels requiring walking around crates.
- Two-crate level.
- Corner deadlock and 2x2 crate-freeze detection.
- Already-solved board returns immediately with `explored: 0`.
- `maxNodes` short-circuit; input state is not mutated.
- `deno task test`: 97 passed, 0 failed (includes the 7 new tests).

## v1/v2 comparison evidence

Small/medium boards, v1 with cached solutions stripped:

| Board | v2 | v1 |
| --- | --- | --- |
| boxxle #1 | solved, 218 explored, ~10 ms | solved, 8,893 explored, ~31 ms |
| boxxle #2 | solved, 76 explored, ~14 ms | solved, 566,357 explored, ~1.4 s |
| boxxle #3 | solved, 26 explored, ~1 ms | solved, 1,012 explored, ~3 ms |
| boxxle #4 | solved, 23 explored, ~1 ms | solved, 1,149 explored, ~2 ms |
| boxxle #5 | solved, 33 explored, ~3 ms | solved, 45,093 explored, ~100 ms |
| auto52 #1-3 | solved, 54/131/57 explored | solved, 1,437/2,086/1,453 explored |

v2 wins on explored states; v1 still returns fewer moves because it searches moves rather than pushes. v2's `moves` are valid replays but not move-optimal.

## Known issues

- `level-data/handmade.sok` level 1 was not solved within 50,000 nodes (~5 s). The heuristic is weak there; the default cap stops it at 200,000.
- v1 comparison on harder boards can exhaust memory. `peterbox.sok` #1 and `boxxle.sok` #6 hit the Deno heap limit (about 4 GB) during the v1 run. Do not run unbounded v1 searches; use one level at a time with a timeout and a modest heap.
- v2 optimizes pushes, not total moves, so its move count can exceed v1's.
- The Hungarian heuristic is admissible with respect to push distance but may be inconsistent; the search tolerates reopening via the `seen` best-`g` map.
- The companion file name requested here is `solve-v2.md`; `AGENTS.md` normally prefers a source companion named `solve-v2.js.md`.

## Concrete next steps

1. Improve the heuristic for levels like `handmade.sok` #1 (e.g. add crate connectivity or a stronger deadlock/corral check).
2. Optionally add move-count tie-breaking so v2's replays are shorter while keeping push-based search.
3. Compare on a few more small boards, one level per process, with a timeout; avoid unbounded v1 runs.
4. Decide whether to add `libs/sokoban/solve-v2.js` to the `deno check` list in `deno.jsonc`.
5. If desired, rename/duplicate this companion to `libs/sokoban/solve-v2.js.md` to match repo conventions.
