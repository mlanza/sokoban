#!/usr/bin/env -S deno run --allow-read --allow-net

import { Command } from "jsr:@cliffy/command";
import { parseSok } from "./libs/sok.js";
import { structureSok } from "./sokoban/core.js";

function pickLevels(model, indexes) {
  if (!indexes || indexes.length === 0) {
    return model.levels;
  }

  const length = model.levels.length;
  const selected = new Set(indexes.map(function (n) {
    const idx = Number(n);
    return idx < 0 ? length + idx : idx;
  }));

  for (const idx of selected) {
    if (idx < 0 || idx >= length) {
      throw new Error(`Level index out of range: ${idx}`);
    }
  }

  return model.levels.filter((_, idx) => selected.has(idx));
}

await new Command()
  .name('sok-read')
  .description('Load a .sok file from --file or stdin and emit JSON.')
  .option('-f, --file <file:string>', 'Read from a file path.')
  .option('-i, --index <index:number>', 'Return only the given level index (0-based; negative counts backward). Repeat to pick more than one.', { collect: true })
  .option('-s, --structure', 'Transform level data into structured Sokoban objects.')
  .action(async options => {
    const text = options.file
      ? await Deno.readTextFile(options.file)
      : await new Response(Deno.stdin.readable).text();
    const model = parseSok(text);
    const picked = { ...model, levels: pickLevels(model, options.index) };
    const output = options.structure ? structureSok(picked) : picked;
    console.log(JSON.stringify(output, null, 2));
  })
  .parse(Deno.args);
