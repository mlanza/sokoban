// Demo plan check: every cached `:: Solution:` plan in the level data
// replays through the core to a solved board, with no no-change move.
//
// The demo (demo.md / tests/demo.js) drives levels 1-4 of
// level-data/boxxle.sok and optionally 1,2,3,6; its move plans come
// from the Atomic CLI `query solve`, which replays these caches
// (explored: 0, cached: true) instead of searching. If a cache is
// lost or stops replaying, this check fails before the demo does.
//
// Run from the repository root: deno task check-demo-plans
import { parse } from "../sok/parse.js";
import { structureSok, up, down, left, right, dests, solved } from "../libs/sokoban/core.js";

const fns = { up, down, left, right };
// Cached-solution counts that must be present (demo.md §0:
// levels 1-6 of boxxle.sok carry theirs; levels.sok carries 1,
// sokoban-jd.sok carries 1-3).
const expected = new Map([
  ["./level-data/boxxle.sok", 6],
  ["./level-data/levels.sok", 1],
  ["./level-data/sokoban-jd.sok", 3],
]);

let failed = false;
for (const [file, count] of expected) {
  const { levels } = structureSok(parse(await Deno.readTextFile(file)));
  let cached = 0;
  levels.forEach((level, i) => {
    const solution = level.attributes?.solution ?? level.attributes?.Solution;
    if (!solution) return;
    cached++;
    const moves = solution.trim().split(/\s+/);
    let state = { worker: level.worker, crates: level.crates.map(c => [...c]), fixtures: level.fixtures };
    for (let step = 0; step < moves.length; step++) {
      const before = JSON.stringify([state.worker, state.crates]);
      state = fns[moves[step]](state);
      if (JSON.stringify([state.worker, state.crates]) === before) {
        console.error(`${file} L${i + 1}: no-change move ${step + 1} (${moves[step]})`);
        failed = true;
        return;
      }
    }
    const done = solved({ crates: state.crates, dests: dests(state) });
    console.log(`${file} L${i + 1}: ${moves.length} cached moves, solved=${done}`);
    if (!done) failed = true;
  });
  if (cached !== count) {
    console.error(`${file}: expected ${count} cached :: Solution: levels, found ${cached}`);
    failed = true;
  }
}
if (failed) Deno.exit(1);
console.log("PASS: all cached demo plans replay to solved");
