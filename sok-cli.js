#!/usr/bin/env -S deno run --allow-read --allow-net

import { Command } from "jsr:@cliffy/command";
import { loadSok } from "./libs/sok.js";

await new Command()
  .name('sok-cli')
  .description('Load a .sok file and emit JSON.')
  .option('-f, --file <file:string>', 'Read from a file path.')
  .option('-i, --index <index:number>', 'Return only the given level index (0-based; negative counts backward). Repeat to pick more than one.', { collect: true })
  .option('-s, --structure', 'Transform level data into structured Sokoban objects.')
  .action(async options => {
    const model = await loadSok({ file: options.file, index: options.index, structure: options.structure });
    console.log(JSON.stringify(model, null, 2));
  })
  .parse(Deno.args);
