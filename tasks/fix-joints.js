// Support-work repair task (not product code, not a test): fill the
// void corners of bridgeable diagonal wall joints in level data
// until no bridgeable joint remains (level-data/conversion-rules.md
// §6). A joint is bridgeable when two kept walls meet only at a
// corner point in a 2x2 block and at least one other corner is void
// (null) — filling it with `#` joins the walls orthogonally without
// touching any walkable cell, so play is unchanged. Pinch points
// whose other corners are both walkable are genuine and stay.
//
// Dry run by default; pass --write to rewrite files in place.
// Files default to every .sok in level-data/; name files to scope.
//
// Run from the repository root: deno task fix-joints [--write] [file ...]
import { parse } from "../sok/parse.js";
import { structureSok } from "../libs/sokoban/core.js";
import { readdir } from "node:fs/promises";

const write = Deno.args.includes("--write");
const named = Deno.args.filter(a => a !== "--write");
const files = named.length ? named : (await readdir("level-data")).filter(f => f.endsWith(".sok")).sort().map(f => `level-data/${f}`);

function bridgeableVoidCorners(f) {
  const fills = [];
  for (let y = 0; y < f.length - 1; y++) for (let x = 0; x < (f[y]?.length ?? 0) - 1; x++) {
    const a = f[y][x], b = f[y][x + 1], c = f[y + 1][x], d = f[y + 1][x + 1];
    const diag1 = a === "#" && d === "#" && b !== "#" && c !== "#";
    const diag2 = b === "#" && c === "#" && a !== "#" && d !== "#";
    if (!diag1 && !diag2) continue;
    const others = diag1 ? [[x + 1, y, b], [x, y + 1, c]] : [[x, y, a], [x + 1, y + 1, d]];
    for (const [ox, oy, ch] of others) if (ch === null) fills.push([ox, oy]);
  }
  return fills;
}

function blocksOf(lines) {
  const blocks = [];
  let start = null;
  lines.forEach((line, i) => {
    if (line.startsWith("```")) {
      if (start == null) start = i + 1;
      else { blocks.push([start, i - 1]); start = null; }
    }
  });
  return blocks;
}

for (const file of files) {
  const orig = await Deno.readTextFile(file);
  const lines = orig.split("\n");
  for (let iter = 0; ; iter++) {
    if (iter >= 25) throw new Error(`${file}: no fixed point after 25 iterations`);
    const { levels } = structureSok(parse(lines.join("\n")));
    const blocks = blocksOf(lines);
    if (blocks.length !== levels.length) throw new Error(`${file}: blocks ${blocks.length} != levels ${levels.length}`);
    levels.forEach((lv, li) => {
      const [s] = blocks[li];
      lv.fixtures.forEach((row, y) => row.forEach((ch, x) => {
        if (ch === "#" && (lines[s + y] ?? "")[x] !== "#") throw new Error(`${file} L${li + 1} mapping mismatch at ${x},${y}`);
      }));
    });
    const fills = [];
    levels.forEach((lv, li) => {
      for (const [x, y] of bridgeableVoidCorners(lv.fixtures)) fills.push({ li, x, y });
    });
    if (!fills.length) { console.log(`${file}: fixed point at iter ${iter}`); break; }
    const seen = new Set();
    for (const { li, x, y } of fills) {
      const key = `${li}:${x},${y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const [s] = blocks[li];
      const row = lines[s + y] ?? "";
      lines[s + y] = row.padEnd(x, " ").slice(0, x) + "#" + row.slice(x + 1);
      console.log(`${file} L${li + 1} fill (${x},${y}) iter${iter}`);
    }
  }
  if (write && lines.join("\n") !== orig) await Deno.writeTextFile(file, lines.join("\n"));
  console.log(write ? `${file}: written` : `${file}: dry-run only`);
}
