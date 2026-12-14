// Level-data guard rails: deterministic structural invariants from
// level-data/conversion-rules.md, checked against every committed
// .sok file in level-data/ — no source material, no inference.
//
// Hard failures (conversion-rules §§4, 6, 8.1, 8.5/10):
// - every level structures with a worker and crates == goals
//   (two shipped Boxxle levels with surplus goals are allowlisted)
// - no walkable fixture on the structured board boundary
//   (the edge must never do a wall's job; this also proves any
//   ragged row widths on disk are fixture-safe, since core pads
//   short rows with void)
// - no bridgeable diagonal wall joint remains (pinch points whose
//   other corners are both walkable are documented exceptions, §6)
// - main.css renderer ranges cover the largest board and tile
//   coordinates in the data (the PeterBox Level 11 failure, §10)
// - source inheritance is all or nothing (§7): a file either carries
//   one collection :: Source: up top covering every level (no level
//   carries its own), or carries no collection source and every
//   level carries its own :: Source:
//
// Reported, not failed: raw ragged boards, pinch joints, walls with
// walls on all four sides, and phantom-ground spaces outside the
// worker-connected component (§§3, 8.4) — legitimate in originals
// and sealed pockets, so counts are evidence, not verdicts.
//
// Run from the repository root: deno task check-level-data
import { parse } from "../sok/parse.js";
import { structureSok } from "../libs/sokoban/core.js";
import { readdir } from "node:fs/promises";

const walkable = c => c === " " || c === ".";

function bridgeableJoints(f) {
  let found = 0, pinch = 0;
  for (let y = 0; y < f.length - 1; y++) for (let x = 0; x < (f[y]?.length ?? 0) - 1; x++) {
    const a = f[y][x], b = f[y][x + 1], c = f[y + 1][x], d = f[y + 1][x + 1];
    const diag1 = a === "#" && d === "#" && b !== "#" && c !== "#";
    const diag2 = b === "#" && c === "#" && a !== "#" && d !== "#";
    if (!diag1 && !diag2) continue;
    const others = diag1 ? [b, c] : [a, d];
    if (others.some(ch => !walkable(ch))) found++;
    else pinch++;
  }
  return { found, pinch };
}

function phantomSpaces(level) {
  const f = level.fixtures;
  const at = (x, y) => (y < 0 || y >= f.length) ? null : (f[y]?.[x] ?? null);
  const seen = new Set();
  const queue = [level.worker];
  while (queue.length) {
    const [x, y] = queue.pop();
    const key = `${x},${y}`;
    if (seen.has(key) || !walkable(at(x, y))) continue;
    seen.add(key);
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  let count = 0;
  f.forEach((row, y) => row.forEach((ch, x) => {
    if (ch === " " && !seen.has(`${x},${y}`)) count++;
  }));
  return count;
}

function raggedBoards(text) {
  let ragged = 0, widths = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("```")) {
      if (widths && widths.size > 1) ragged++;
      widths = widths ? null : new Set();
    } else if (widths) widths.add(line.length);
  }
  return ragged;
}

// Original Boxxle data ships two levels with more goals than
// crates (counted in the raw fences); the shell reports them
// unmatchable, and that is shipped data, not conversion damage.
// Any other crate/goal mismatch fails.
const knownGoalSurplus = new Map([
  ["boxxle.sok L48", "crates=15 goals=16"],
  ["boxxle.sok L56", "crates=13 goals=15"],
]);

let failed = false;
let maxCols = 0, maxRows = 0;
const files = (await readdir("level-data")).filter(f => f.endsWith(".sok")).sort();
for (const file of files) {
  const text = await Deno.readTextFile(`level-data/${file}`);
  const collection = parse(text);
  const { levels } = structureSok(collection);
  const collectionSource = collection.attributes?.source;
  collection.levels.forEach((raw, i) => {
    const ownSource = raw.attributes?.source !== undefined;
    if (collectionSource !== undefined && ownSource) {
      console.error(`${file} L${i + 1}: per-level :: Source: under a collection source (inheritance is all or nothing, §7)`);
      failed = true;
    }
    if (collectionSource === undefined && !ownSource) {
      console.error(`${file} L${i + 1}: no :: Source: and no collection source to inherit (§7)`);
      failed = true;
    }
  });
  let joints = 0, pinch = 0, phantom = 0, deep = 0;
  levels.forEach((level, i) => {
    const f = level.fixtures;
    maxCols = Math.max(maxCols, ...f.map(r => r.length));
    maxRows = Math.max(maxRows, f.length);
    const goals = f.flat().filter(c => c === "." || c === "*").length;
    if (!level.worker) { console.error(`${file} L${i + 1}: no worker`); failed = true; }
    if (level.crates.length !== goals) {
      const found = `crates=${level.crates.length} goals=${goals}`;
      if (knownGoalSurplus.get(`${file} L${i + 1}`) === found) {
        console.log(`${file} L${i + 1}: known goal surplus (${found}), shipped Boxxle data`);
      } else {
        console.error(`${file} L${i + 1}: ${found}`);
        failed = true;
      }
    }
    f.forEach((row, y) => row.forEach((ch, x) => {
      const boundary = y === 0 || y === f.length - 1 || x === 0 || x === row.length - 1;
      if (boundary && walkable(ch)) {
        console.error(`${file} L${i + 1}: walkable ${JSON.stringify(ch)} on boundary at ${x},${y}`);
        failed = true;
      }
      if (ch === "#") {
        const nb = [f[y - 1]?.[x], f[y + 1]?.[x], row[x - 1], row[x + 1]];
        if (nb.every(c => c === "#")) deep++;
      }
    }));
    const j = bridgeableJoints(f);
    joints += j.found; pinch += j.pinch;
    if (j.found) {
      console.error(`${file} L${i + 1}: ${j.found} bridgeable diagonal wall joint(s)`);
      failed = true;
    }
    phantom += phantomSpaces(level);
  });
  console.log(`${file}: levels=${levels.length} ragged=${raggedBoards(text)} pinchJoints=${pinch} phantomSpaces=${phantom} deepWalls=${deep}`);
}

const css = await Deno.readTextFile("main.css");
const rangeMax = name => Math.max(-1, ...[...css.matchAll(new RegExp(`${name}="?(\\d+)"?`, "g"))].map(m => Number(m[1])));
for (const [name, needed, label] of [
  ["data-cols", maxCols, "columns"],
  ["data-rows", maxRows, "rows"],
  ["data-x", maxCols - 1, "tile x"],
  ["data-y", maxRows - 1, "tile y"],
]) {
  const covered = rangeMax(name);
  console.log(`main.css ${name}: covers to ${covered}, data needs ${needed} (${label})`);
  if (covered < needed) {
    console.error(`main.css ${name} stops at ${covered} but level data needs ${needed}`);
    failed = true;
  }
}
if (failed) Deno.exit(1);
console.log("PASS: level-data guard rails hold");
