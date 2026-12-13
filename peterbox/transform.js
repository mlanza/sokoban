// Transformer CLI: Bisqwit PeterBox game.js -> this repo's .sok format.
//
// Usage:
//   deno run --allow-read --allow-write peterbox/transform.js [options]
//   cat game.js | deno run --allow-read --allow-write peterbox/transform.js --input - --output - > level-data/peterbox.sok
//
// Options:
//   --input <path|->    PeterBox game.js to read (default ./peterbox/game.js)
//   --output <path|->   .sok file to write (default ./peterbox.sok)
//   --source <url>      Source line stamped on every level
//                       (default https://bisqwit.iki.fi/jsgames/peterbox/game.js)
//   --title <text>      Collection title (default Sokoban)
//   --help              Show this help
//
// Decoding, from game.js itself:
//   `game_width`/`game_height` give the grid (19x16); a position is y*width+x.
//   set_tilemap(): a tile is walkable iff (tile & 3) == 1. Tile values:
//     1 = floor
//     5 = floor in a dead zone (bit 4 set; floor next to a wall, where a
//         pushed block is hopeless unless it is a goal)
//     4 = wall
//     6 = void outside the room
//   `blocks`, `goals`, and `player` are position lists overlaid on the grid.
//   In the shipped maps no floor tile is ever adjacent to a void tile
//   (checked), so every room is enclosed by wall tiles.
//
// Conversion rules (see ../conversion-rules.md):
//   - Void (6) becomes a space: outside-the-room. Core's flood reads
//     exterior-connected spaces as void; void sealed between kept
//     walls stays an unreachable pocket behind them, and no floor
//     cell can reach it without crossing a kept wall.
//   - Excess wall depth is spaced away ("just a wall, not a bunker"):
//     a wall tile is kept only if orthogonally adjacent to a walkable
//     tile (1 or 5). Deeper fill becomes spaces. Every walkable
//     cell keeps exactly the same wall/open neighbours.
//   - Walls trace orthogonal paths: where two kept walls meet only
//     diagonally in a 2x2 block, the block's non-walkable corners
//     (spaced-away wall tiles, or void cells squaring an outside
//     corner) are filled back in, to a fixed point. Walkable cells
//     are never filled; a diagonal joint whose other corners are
//     both walkable is a genuine pinch point between pockets.
//   - Each board is emitted in the uniform bounding box of the cells
//     that remain (kept/bridged walls and every walkable cell);
//     rows keep their leading/trailing spaces so trailing floor
//     spaces survive (the .sok parser pads short rows with void).
//
// Exit status: 0 on success, 1 on a usage or malformed-input error.
// Structural problems in a level (unknown tile, entity on a wall,
// block/goal count mismatch) are fatal; none occur in the shipped maps.

const defaultSource = "https://bisqwit.iki.fi/jsgames/peterbox/game.js";

export function parseMaps(text) {
  const dims = text.match(/var game_width=(\d+),game_height=(\d+),/);
  if (!dims) throw new Error("game_width/game_height not found");
  const match = text.match(/maps=\[(.*)\];function find_level/s);
  if (!match) throw new Error("maps array not found");
  // The literal is pure data (numbers, strings, arrays, objects). Quote its
  // bare keys and JSON.parse it, rather than evaluating JavaScript.
  const json = match[1].replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":');
  let maps;
  try {
    maps = JSON.parse(`[${json}]`);
  } catch (cause) {
    throw new Error(`maps array is not the expected data literal: ${cause.message}`);
  }
  return { width: Number(dims[1]), height: Number(dims[2]), maps };
}

const knownTiles = new Set([1, 4, 5, 6]);

export function levelRows(level, index, width, height) {
  const { map, blocks, goals, player } = level;
  const where = `level ${index + 1}`;
  if (map.length !== width * height) {
    throw new Error(`${where}: map has ${map.length} tiles, expected ${width * height}`);
  }
  for (const tile of new Set(map)) {
    if (!knownTiles.has(tile)) throw new Error(`${where}: unknown tile value ${tile}`);
  }
  if (!Array.isArray(blocks) || !Array.isArray(goals) || !Number.isInteger(player)) {
    throw new Error(`${where}: missing blocks/goals/player`);
  }
  if (blocks.length !== goals.length) {
    throw new Error(`${where}: ${blocks.length} blocks vs ${goals.length} goals`);
  }
  const blockSet = new Set(blocks);
  const goalSet = new Set(goals);
  if (blockSet.has(player)) throw new Error(`${where}: player and block share position ${player}`);
  for (const [kind, positions] of [["block", blocks], ["goal", goals], ["player", [player]]]) {
    for (const pos of positions) {
      if ((map[pos] & 3) !== 1) throw new Error(`${where}: ${kind} at ${pos} is on non-floor tile ${map[pos]}`);
    }
  }

  const walkable = pos => (map[pos] & 3) === 1;
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height) ? 6 : map[y * width + x];
  // Kept walls: wall tiles orthogonally adjacent to a walkable tile.
  const kept = map.map(function (tile, pos) {
    if (tile !== 4) return false;
    const x = pos % width;
    const y = (pos - x) / width;
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function ([dx, dy]) {
      return (at(x + dx, y + dy) & 3) === 1;
    });
  });
  // Bridge diagonal-only wall joints by filling non-walkable
  // corners (spaced-away wall tiles or void; never walkable cells),
  // to a fixed point. Filling a blocked cell leaves every walkable
  // cell's neighbours blocked exactly as in the source.
  let changed = true;
  while (changed) {
    changed = false;
    for (let y = 0; y < height - 1; y++) {
      for (let x = 0; x < width - 1; x++) {
        const p = (cx, cy) => cy * width + cx;
        const main = kept[p(x, y)] && kept[p(x + 1, y + 1)] && !kept[p(x + 1, y)] && !kept[p(x, y + 1)];
        const anti = kept[p(x + 1, y)] && kept[p(x, y + 1)] && !kept[p(x, y)] && !kept[p(x + 1, y + 1)];
        if (!main && !anti) continue;
        for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
          const pos = p(cx, cy);
          if (!walkable(pos) && !kept[pos]) {
            kept[pos] = true;
            changed = true;
          }
        }
      }
    }
  }

  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let pos = 0; pos < map.length; pos++) {
    if (!kept[pos] && !walkable(pos)) continue;
    const x = pos % width;
    const y = (pos - x) / width;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }

  const rows = [];
  for (let y = minY; y <= maxY; y++) {
    let row = "";
    for (let x = minX; x <= maxX; x++) {
      const pos = y * width + x;
      let ch = kept[pos] ? "#" : " ";
      if (walkable(pos)) {
        if (goalSet.has(pos)) ch = blockSet.has(pos) ? "*" : ".";
        else if (blockSet.has(pos)) ch = "$";
        if (pos === player) ch = goalSet.has(pos) ? "+" : "@";
      }
      row += ch;
    }
    rows.push(row);
  }
  return rows;
}

export function transform(text, { source = defaultSource, title = "Sokoban" } = {}) {
  const { width, height, maps } = parseMaps(text);
  const levels = maps.map(function (level, i) {
    const rows = levelRows(level, i, width, height);
    return `## Level ${i + 1}\n:: Source: ${source}\n\n\`\`\` text\n${rows.join("\n")}\n\`\`\``;
  });
  return `# ${title}\n\n${levels.join("\n\n")}\n`;
}

function usage() {
  return [
    "Usage: deno run --allow-read --allow-write peterbox/transform.js [options]",
    "",
    "  --input <path|->   PeterBox game.js (default ./peterbox/game.js; - reads stdin)",
    "  --output <path|->  .sok output (default ./peterbox.sok; - writes stdout)",
    `  --source <url>      Source line per level (default ${defaultSource})`,
    "  --title <text>      Collection title (default Sokoban)",
    "  --help              Show this help",
  ].join("\n");
}

function parseArgs(args) {
  const options = { input: "./peterbox/game.js", output: "./level-data/peterbox.sok", source: defaultSource, title: "Sokoban" };
  const keys = { "--input": "input", "--output": "output", "--source": "source", "--title": "title" };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--help" || args[i] === "-h") return { help: true };
    const key = keys[args[i]];
    if (!key) throw new Error(`unknown argument: ${args[i]}\n${usage()}`);
    if (i + 1 >= args.length) throw new Error(`missing value for ${args[i]}\n${usage()}`);
    options[key] = args[++i];
  }
  return options;
}

async function readInput(path) {
  return path === "-" ? await new Response(Deno.stdin.readable).text() : await Deno.readTextFile(path);
}

async function writeOutput(path, text) {
  if (path === "-") {
    await Deno.stdout.write(new TextEncoder().encode(text));
  } else {
    await Deno.writeTextFile(path, text);
  }
}

if (import.meta.main) {
  try {
    const options = parseArgs(Deno.args);
    if (options.help) {
      console.log(usage());
    } else {
      const sok = transform(await readInput(options.input), options);
      await writeOutput(options.output, sok);
      if (options.output !== "-") {
        const levels = (sok.match(/^## Level /gm) ?? []).length;
        console.error(`Wrote ${levels} levels to ${options.output}`);
      }
    }
  } catch (cause) {
    console.error(`transform: ${cause.message}`);
    Deno.exit(1);
  }
}
