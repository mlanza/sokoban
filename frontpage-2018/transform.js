// Transformer CLI: Sokoban.dk "The Frontpage 2018" levels -> repo .sok format.
//
// Usage:
//   deno run --allow-read --allow-write frontpage-2018/transform.js [options]
//   cat frontpage-2018/index.html | deno run --allow-read frontpage-2018/transform.js --input - --output - > level-data/frontpage-2018.sok
//
// Options:
//   --input <path|->    Source (default ./frontpage-2018/index.html; - reads stdin)
//   --output <path|->   .sok file to write (default ./frontpage-2018.sok; - writes stdout)
//   --source <url>      Source line stamped on every level, verbatim (default: per-file URL)
//   --title <text>      Collection title (default Sokoban)
//   --help              Show this help
//
// Input forms (auto-detected; all describe the same boards):
//   - the page HTML: levels are the .txt files it links, in page order; each
//     URL's uploads/<rel> path resolves to <page-dir>/txt/<rel> in the
//     snapshot. On stdin, links resolve against ./frontpage-2018/txt/<rel>.
//   - a directory: its index.html if present, else every txt/**/*.txt under
//     it in path order;
//   - a single .txt level file, or plain text on stdin: every board in it,
//     in file order. Boards are separated by metadata lines (Level:/Title:/
//     Author:/...), blank lines, or dash separators.
//
// Decoding, from the source itself (see README.md):
//   The .txt files are YASC-style boards. The page's PNG renderings show the
//   same boards cell for cell in per-level skins (wall/floor/crate/goal/
//   worker tiles; exterior drawn as background void):
//     # -> #   wall
//     - ->     floor or outside (see below)
//     (space) -> floor or outside (same rule; only NiceCross uses spaces)
//     . -> .   goal
//     $ -> $   crate
//     * -> *   crate on goal
//     @ -> @   worker
//     + -> +   worker on goal
//   '-' (and space) is one source category that splits by enclosure: cells
//   flood-connected to the board edge through '-'/' ' are outside-the-room
//   and become spaces that core's flood reads as void; enclosed '-'/' '
//   cells are floor. Ragged rows are padded on the right with '-' to the
//   board's widest row before flooding, so a short row reads as outside,
//   matching the renderings. No other character occurs in the source.
//
// Excess walls are spaced away ("just a wall, not a bunker"): a wall cell
// is kept only if orthogonally adjacent to a walkable cell (enclosed floor,
// goal, crate, or worker); deeper fill becomes a space. Walls trace
// orthogonal paths: where two kept walls meet only diagonally in a 2x2
// block, the block's non-walkable corners are filled back in, to a fixed
// point; walkable cells are never filled, and a diagonal joint whose other
// corners are both walkable is a genuine pinch point left as is. Each board
// is emitted in the uniform bounding box of the remaining cells (kept walls
// plus every walkable cell), rows padded with spaces so trailing floor
// survives (the .sok parser pads short rows with void).
//
// The page links one .txt twice (2016/02/BigEuro.txt and 2018/09/BigEuro.txt
// are byte-identical); a converted board identical to an earlier one is
// skipped, keeping the first occurrence in page order.
//
// PNG-only page entries (drawings with no .txt grid anywhere) are not
// converted: boards are never invented from pictures. A board is likewise
// skipped and reported when an entity lies outside the worker-connected
// walkable component (crates passable, enclosed-floor semantics): picture
// decoration glued onto a playable fragment is not a standard level.
//
// Every level must have an outer wall. Where a walkable cell sits on the
// trimmed board's boundary -- the grid edge, not a wall, is what blocks
// the worker there, and the board renders broken -- just add an outer
// wall: a one-cell '#' ring around the board. The edge was blocked void
// before and is blocked wall now, so play is unchanged; only Christmas2018
// (a candle drawing whose flame crates sit on the boundary) needs it here.
//
// Exit status: 0 on success, 1 on a usage or malformed-input error.
// Malformed includes: unknown tile character, missing or multiple workers,
// crate/goal count mismatch, empty board, no boards found.

const defaultBase = "https://www-static.sokoban.dk/wp-content/uploads/";

const boardLine = /^[-#.$*@+ ]+$/;
const walkableChars = new Set([".", "$", "*", "@", "+"]);
const floorChars = new Set(["-", " "]);

export function validateBoard(rows, where) {
  if (rows.length === 0) throw new Error(`${where}: board has no rows`);
  const width = Math.max(...rows.map(row => row.length));
  if (width === 0) throw new Error(`${where}: board rows are empty`);
  const padded = rows.map(row => row.padEnd(width, "-"));
  let workers = 0;
  let crates = 0;
  let dests = 0;
  for (const row of padded) {
    for (const ch of row) {
      if (!boardLine.test(ch)) throw new Error(`${where}: unknown tile character ${JSON.stringify(ch)}`);
      if (ch === "@" || ch === "+") workers += 1;
      if (ch === "$" || ch === "*") crates += 1;
      if (ch === "." || ch === "*" || ch === "+") dests += 1;
    }
  }
  if (workers !== 1) throw new Error(`${where}: expected exactly 1 worker, found ${workers}`);
  if (crates !== dests) throw new Error(`${where}: ${crates} crates vs ${dests} goals`);
  return padded;
}

// Flood the outside: '-'/' ' cells reachable from the board edge.
// Enclosed '-'/' ' cells that the flood cannot reach are floor.
export function exteriorCells(rows) {
  const height = rows.length;
  const width = rows[0].length;
  const seen = new Set();
  const queue = [];
  for (let x = 0; x < width; x++) queue.push([x, 0], [x, height - 1]);
  for (let y = 0; y < height; y++) queue.push([0, y], [width - 1, y]);
  while (queue.length > 0) {
    const [x, y] = queue.pop();
    const key = `${x},${y}`;
    if (seen.has(key) || x < 0 || y < 0 || x >= width || y >= height) continue;
    if (!floorChars.has(rows[y][x])) continue;
    seen.add(key);
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return seen;
}

// A standard board has every entity in the worker's walkable component
// (crates passable, enclosed '-'/' ' as floor). Entities outside it are
// picture decoration, so the board is not a standard level at all.
export function entitiesInWorkerComponent(rows) {
  const height = rows.length;
  const width = rows[0].length;
  const exterior = exteriorCells(rows);
  const walkable = (x, y) => x >= 0 && y >= 0 && x < width && y < height &&
    (walkableChars.has(rows[y][x]) || (floorChars.has(rows[y][x]) && !exterior.has(`${x},${y}`)));
  let start = null;
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === "@" || ch === "+") start = [x, y]; }));
  if (start === null) return false;
  const seen = new Set();
  const queue = [start];
  while (queue.length > 0) {
    const [x, y] = queue.pop();
    const key = `${x},${y}`;
    if (seen.has(key) || !walkable(x, y)) continue;
    seen.add(key);
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  let standard = true;
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (walkableChars.has(ch) && !seen.has(`${x},${y}`)) standard = false;
  }));
  return standard;
}


export function trimExcessWalls(rows) {
  const height = rows.length;
  const width = rows[0].length;
  const exterior = exteriorCells(rows);
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height) ? "#" : rows[y][x];
  const walkable = (x, y) => walkableChars.has(at(x, y)) ||
    (floorChars.has(at(x, y)) && !exterior.has(`${x},${y}`));
  const kept = rows.map(function (row, y) {
    return [...row].map(function (ch, x) {
      if (ch !== "#") return false;
      return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => walkable(x + dx, y + dy));
    });
  });
  // Bridge diagonal-only wall joints by filling non-walkable corners
  // (spaced-away wall or outside), to a fixed point. Walkable cells are
  // never filled, so every walkable cell keeps its source neighbours.
  let changed = true;
  while (changed) {
    changed = false;
    for (let y = 0; y < height - 1; y++) {
      for (let x = 0; x < width - 1; x++) {
        const main = kept[y][x] && kept[y + 1][x + 1] && !kept[y][x + 1] && !kept[y + 1][x];
        const anti = kept[y][x + 1] && kept[y + 1][x] && !kept[y][x] && !kept[y + 1][x + 1];
        if (!main && !anti) continue;
        for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
          if (!walkable(cx, cy) && !kept[cy][cx]) {
            kept[cy][cx] = true;
            changed = true;
          }
        }
      }
    }
  }
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  rows.forEach(function (row, y) {
    [...row].forEach(function (ch, x) {
      if (!kept[y][x] && !walkable(x, y)) return;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    });
  });
  if (maxX < 0) throw new Error("board has no non-wall cells");
  const trimmed = [];
  for (let y = minY; y <= maxY; y++) {
    let row = "";
    for (let x = minX; x <= maxX; x++) {
      row += kept[y][x] ? "#" : walkable(x, y) && !floorChars.has(rows[y][x]) ? rows[y][x] : " ";
    }
    trimmed.push(row);
  }
  // Outer wall: if any walkable cell sits on the bounding-box boundary,
  // add a one-cell '#' ring around the board (see header).
  const onBoundary = trimmed.some(function (row, y) {
    return [...row].some(function (_ch, x) {
      return walkable(minX + x, minY + y) && (x === 0 || y === 0 || x === row.length - 1 || y === trimmed.length - 1);
    });
  });
  if (!onBoundary) return trimmed;
  const border = "#".repeat(trimmed[0].length + 2);
  return [border, ...trimmed.map(row => `#${row}#`), border];
}

// Boards in a .txt file: maximal runs of board-character lines, with
// leading/trailing all-'-'/space separator lines dropped. Metadata and
// blank lines break runs; a run with no wall or worker is a separator.
export function parseTextBoards(text, name = null) {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const runs = [];
  let current = [];
  for (const line of lines) {
    if (boardLine.test(line) && line.trim() !== "") {
      current.push(line);
    } else if (current.length > 0) {
      runs.push(current);
      current = [];
    }
  }
  if (current.length > 0) runs.push(current);
  const boards = [];
  for (const run of runs) {
    let rows = run;
    const blank = row => ![...row].some(ch => !floorChars.has(ch));
    while (rows.length > 0 && blank(rows[0])) rows = rows.slice(1);
    while (rows.length > 0 && blank(rows[rows.length - 1])) rows = rows.slice(0, -1);
    if (rows.length === 0) continue;
    boards.push(rows.map(row => row));
  }
  if (boards.length === 0) throw new Error("no board found in text input");
  const kept = [];
  boards.forEach(function (rows, i) {
    const where = name ?? `board ${i + 1}`;
    const padded = validateBoard(rows, where);
    if (!entitiesInWorkerComponent(padded)) {
      console.error(`Skipping ${where}: entity outside worker-connected component (not a standard board)`);
      return;
    }
    kept.push({ name, rows: trimExcessWalls(padded) });
  });
  return kept;
}

export function txtLinks(text) {
  const links = [];
  for (const match of text.matchAll(/href="(https:\/\/www-static\.sokoban\.dk\/wp-content\/uploads\/([^"]+\.txt))"/gi)) {
    if (!links.some(link => link.url === match[1])) links.push({ url: match[1], rel: match[2] });
  }
  return links;
}

export function isHtml(text) {
  return txtLinks(text).length > 0;
}

export function dedupeBoards(boards) {
  const seen = new Set();
  return boards.filter(function (board) {
    const key = board.rows.join("\n");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function emitSok(boards, { source = null, title = "Sokoban" } = {}) {
  if (boards.length === 0) throw new Error("no standard boards to emit");
  const levels = boards.map(function (board, i) {
    const stamp = source ?? board.name ?? `${defaultBase}index.html`;
    return `## Level ${i + 1}\n:: Source: ${stamp}\n\n\`\`\` text\n${board.rows.join("\n")}\n\`\`\``;
  });
  return `# ${title}\n\n${levels.join("\n\n")}\n`;
}

export function transform(text, options = {}) {
  return emitSok(dedupeBoards(parseTextBoards(text).map(board => ({ ...board }))), options);
}

async function boardsFromHtmlFile(path) {
  const text = await Deno.readTextFile(path);
  const links = txtLinks(text);
  if (links.length === 0) throw new Error(`no .txt level links found in ${path}`);
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
  const boards = [];
  for (const { url, rel } of links) {
    const file = `${dir}/txt/${rel}`;
    let boardText;
    try {
      boardText = await Deno.readTextFile(file);
    } catch {
      throw new Error(`linked level ${url} not found at ${file} (snapshot incomplete)`);
    }
    for (const board of parseTextBoards(boardText, url)) boards.push(board);
  }
  return boards;
}

async function boardsFromDirectory(path) {
  const page = `${path}/index.html`;
  try {
    await Deno.stat(page);
    return await boardsFromHtmlFile(page);
  } catch (cause) {
    if (!(cause instanceof Deno.errors.NotFound)) throw cause;
  }
  const files = [];
  async function walk(dir) {
    for await (const entry of Deno.readDir(dir)) {
      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory) await walk(full);
      else if (entry.isFile && entry.name.endsWith(".txt")) files.push(full);
    }
  }
  await walk(`${path}/txt`.replace("//", "/"));
  files.sort();
  if (files.length === 0) throw new Error(`no index.html or txt files found in ${path}`);
  const boards = [];
  for (const file of files) {
    const rel = file.slice(file.indexOf("/txt/") + 5);
    for (const board of parseTextBoards(await Deno.readTextFile(file), `${defaultBase}${rel}`)) boards.push(board);
  }
  return boards;
}

async function loadBoards(input) {
  if (input === "-") {
    const text = await new Response(Deno.stdin.readable).text();
    if (!isHtml(text)) return dedupeBoards(parseTextBoards(text));
    const boards = [];
    for (const { url, rel } of txtLinks(text)) {
      const file = `./frontpage-2018/txt/${rel}`;
      let boardText;
      try {
        boardText = await Deno.readTextFile(file);
      } catch {
        throw new Error(`linked level ${url} not found at ${file}; pass plain-text boards on stdin or use --input with the snapshot folder`);
      }
      for (const board of parseTextBoards(boardText, url)) boards.push(board);
    }
    return dedupeBoards(boards);
  }
  const info = await Deno.stat(input);
  if (info.isDirectory) return dedupeBoards(await boardsFromDirectory(input));
  const text = await Deno.readTextFile(input);
  if (isHtml(text)) return dedupeBoards(await boardsFromHtmlFile(input));
  const name = input.endsWith(".txt") ? `${defaultBase}${input.split("/uploads/").pop() ?? input.split("/").pop()}` : null;
  return dedupeBoards(parseTextBoards(text, name));
}

function usage() {
  return [
    "Usage: deno run --allow-read --allow-write frontpage-2018/transform.js [options]",
    "",
    "  --input <path|->   Frontpage 2018 index.html, a .txt level file, a snapshot",
    "                      directory, or stdin (default ./frontpage-2018/index.html)",
    "  --output <path|->  .sok output (default ./frontpage-2018.sok; - writes stdout)",
    "  --source <url>      Source line per level (default: each level's .txt URL)",
    "  --title <text>      Collection title (default Sokoban)",
    "  --help              Show this help",
  ].join("\n");
}

function parseArgs(args) {
  const options = { input: "./frontpage-2018/index.html", output: "./level-data/frontpage-2018.sok", source: null, title: "Sokoban" };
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
      const boards = await loadBoards(options.input);
      const sok = emitSok(boards, options);
      await writeOutput(options.output, sok);
      if (options.output !== "-") {
        console.error(`Wrote ${boards.length} levels to ${options.output}`);
      }
    }
  } catch (cause) {
    console.error(`transform: ${cause.message}`);
    Deno.exit(1);
  }
}
