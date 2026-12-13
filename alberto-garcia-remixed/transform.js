// Transformer CLI: Alberto Garcia remixed levels (pCloud zip) -> repo .sok format.
//
// Usage:
//   deno run --allow-read --allow-write alberto-garcia-remixed/transform.js [options]
//   cat alberto-garcia-remixed/Alberto_Garcia_remixed.txt | deno run --allow-read alberto-garcia-remixed/transform.js --input - --output - > level-data/alberto-garcia-remixed.sok
//
// Options:
//   --input <path|->    Source (default ./alberto-garcia-remixed/Alberto_Garcia_remixed.txt; - reads stdin)
//   --output <path|->   .sok file to write (default ./alberto-garcia-remixed.sok; - writes stdout)
//   --source <url>      Source line stamped on every level, verbatim
//                       (default https://u.pcloud.link/publink/show?code=XZltAWkZXOvJQpySkOQ4OgVcPPUPDhtJQ8t7)
//   --title <text>      Collection title (default Sokoban)
//   --help              Show this help
//
// Input forms (auto-detected; all describe the same boards):
//   - the collection .txt file (extracted from the snapshot zip, unmodified);
//   - a directory: its Alberto_Garcia_remixed.txt if present, else every
//     *.txt in it in name order;
//   - plain text on stdin: every board in it, in file order. Boards are
//     separated by metadata lines (Author:/Title:/Comment:) or blank lines.
//
// Decoding, from the source itself (see README.md):
//   The .txt already uses this repo's characters, cell for cell:
//     # -> #   wall
//     (space) -> space   floor, or outside-the-room (see below)
//     . -> .   goal
//     $ -> $   crate
//     * -> *   crate on goal
//     @ -> @   worker
//     + -> +   worker on goal
//   There is no void/outside character: spaces are floor when enclosed by
//   walls and outside-the-room when flood-connected to the board edge
//   (core's flood makes exactly this distinction). Sealed space pockets
//   disconnected from the worker stay space fixtures that render as void;
//   they trace to enclosed source floor and are counted in verification.
//   Ragged rows are padded on the right with spaces to the board's widest
//   row before trimming, because this repo's parser/core pads short rows
//   with void; trailing floor spaces must survive.
//
// Excess walls are trimmed away ("just a wall, not a bunker"): a wall cell
// that is not orthogonally adjacent to any non-wall cell becomes a space,
// and diagonal-only wall joints are bridged by filling wall corners back
// in, to a fixed point. Every board must have an outer wall: if a walkable
// cell sits on the trimmed board's boundary, a one-cell '#' ring is added
// around it (blocked void becomes blocked wall, so play is unchanged).
// A board with an entity outside the worker-connected walkable component
// (crates passable) is not a standard level and is skipped and reported.
//
// Exit status: 0 on success, 1 on a usage or malformed-input error.
// Malformed includes: unknown tile character, missing or multiple workers,
// crate/goal count mismatch, empty board, no boards found.

const defaultSource = "https://u.pcloud.link/publink/show?code=XZltAWkZXOvJQpySkOQ4OgVcPPUPDhtJQ8t7";
const collectionFile = "Alberto_Garcia_remixed.txt";

const tileChars = new Set(["#", " ", ".", "$", "*", "@", "+"]);
const boardLine = /^[# .$*@+]+$/;

export function validateBoard(rows, where) {
  if (rows.length === 0) throw new Error(`${where}: board has no rows`);
  const width = Math.max(...rows.map(row => row.length));
  if (width === 0) throw new Error(`${where}: board rows are empty`);
  const padded = rows.map(row => row.padEnd(width, " "));
  let workers = 0;
  let crates = 0;
  let dests = 0;
  for (const row of padded) {
    for (const ch of row) {
      if (!tileChars.has(ch)) throw new Error(`${where}: unknown tile character ${JSON.stringify(ch)}`);
      if (ch === "@" || ch === "+") workers += 1;
      if (ch === "$" || ch === "*") crates += 1;
      if (ch === "." || ch === "*" || ch === "+") dests += 1;
    }
  }
  if (workers !== 1) throw new Error(`${where}: expected exactly 1 worker, found ${workers}`);
  if (crates !== dests) throw new Error(`${where}: ${crates} crates vs ${dests} goals`);
  return padded;
}

// Keep only walls that touch a non-wall cell; bridge diagonal-only wall
// joints with wall corners; crop to the bounding box of what remains.
export function trimExcessWalls(rows) {
  const height = rows.length;
  const width = rows[0].length;
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height) ? "#" : rows[y][x];
  const kept = rows.map(function (row, y) {
    return [...row].map(function (ch, x) {
      if (ch !== "#") return false;
      return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) !== "#");
    });
  });
  let changed = true;
  while (changed) {
    changed = false;
    for (let y = 0; y < height - 1; y++) {
      for (let x = 0; x < width - 1; x++) {
        const main = kept[y][x] && kept[y + 1][x + 1] && !kept[y][x + 1] && !kept[y + 1][x];
        const anti = kept[y][x + 1] && kept[y + 1][x] && !kept[y][x] && !kept[y + 1][x + 1];
        if (!main && !anti) continue;
        for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
          if (rows[cy][cx] === "#" && !kept[cy][cx]) {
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
      if (ch === "#" && !kept[y][x]) return;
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
      row += rows[y][x] === "#" && !kept[y][x] ? " " : rows[y][x];
    }
    trimmed.push(row);
  }
  return trimmed;
}

// Spaces flood-connected to the board edge (bounded to the board plus a
// one-cell outside frame) are outside-the-room; the rest are floor.
export function voidCells(rows) {
  const height = rows.length;
  const width = rows[0].length;
  const seen = new Set();
  const queue = [];
  for (let x = -1; x <= width; x++) queue.push([x, -1], [x, height]);
  for (let y = 0; y < height; y++) queue.push([-1, y], [width, y]);
  while (queue.length > 0) {
    const [x, y] = queue.pop();
    const key = `${x},${y}`;
    if (seen.has(key)) continue;
    if (x >= 0 && y >= 0 && x < width && y < height && rows[y][x] !== " ") continue;
    seen.add(key);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx >= -1 && nx <= width && ny >= -1 && ny <= height) queue.push([nx, ny]);
    }
  }
  return seen;
}

export function walkable(x, y, rows, voidSet) {
  return x >= 0 && y >= 0 && x < rows[0].length && y < rows.length &&
    rows[y][x] !== "#" && !voidSet.has(`${x},${y}`);
}

// Every entity must lie in the worker's walkable component (crates passable).
export function entitiesInWorkerComponent(rows) {
  const voidSet = voidCells(rows);
  let start = null;
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === "@" || ch === "+") start = [x, y]; }));
  if (start === null) return false;
  const seen = new Set();
  const queue = [start];
  while (queue.length > 0) {
    const [x, y] = queue.pop();
    const key = `${x},${y}`;
    if (seen.has(key) || !walkable(x, y, rows, voidSet)) continue;
    seen.add(key);
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  let standard = true;
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (".$*@+".includes(ch) && !seen.has(`${x},${y}`)) standard = false;
  }));
  return standard;
}

// Outer wall: wrap a one-cell '#' ring around boards with a walkable
// cell on the boundary (blocked void becomes blocked wall).
export function addOuterWallIfNeeded(rows) {
  const voidSet = voidCells(rows);
  const height = rows.length;
  const width = rows[0].length;
  let needed = false;
  for (let y = 0; y < height && !needed; y++) {
    for (let x = 0; x < width && !needed; x++) {
      if (walkable(x, y, rows, voidSet) && (x === 0 || y === 0 || x === width - 1 || y === height - 1)) needed = true;
    }
  }
  if (!needed) return rows;
  const border = "#".repeat(width + 2);
  return [border, ...rows.map(row => `#${row}#`), border];
}

// Boards in a .txt file: maximal runs of board-character lines, with
// leading/trailing all-space separator rows dropped.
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
    while (rows.length > 0 && rows[0].trim() === "") rows = rows.slice(1);
    while (rows.length > 0 && rows[rows.length - 1].trim() === "") rows = rows.slice(0, -1);
    if (rows.length === 0) continue;
    if (![...rows.join("")].some(ch => "#@$*".includes(ch))) continue;
    boards.push(rows);
  }
  if (boards.length === 0) throw new Error("no board found in text input");
  const kept = [];
  boards.forEach(function (rows, i) {
    const where = name ?? `board ${i + 1}`;
    const trimmed = trimExcessWalls(validateBoard(rows, where));
    if (!entitiesInWorkerComponent(trimmed)) {
      console.error(`Skipping ${where} board ${i + 1}: entity outside worker-connected component (not a standard board)`);
      return;
    }
    kept.push({ name, rows: addOuterWallIfNeeded(trimmed) });
  });
  return kept;
}

export function dedupeBoards(boards) {
  const seen = new Set();
  const kept = [];
  for (const board of boards) {
    const key = board.rows.join("\n");
    if (seen.has(key)) {
      console.error("Skipping exact duplicate board");
      continue;
    }
    seen.add(key);
    kept.push(board);
  }
  return kept;
}

export function emitSok(boards, { source = null, title = "Sokoban" } = {}) {
  if (boards.length === 0) throw new Error("no standard boards to emit");
  const stamp = source ?? defaultSource;
  const levels = boards.map(function (board, i) {
    return `## Level ${i + 1}\n:: Source: ${stamp}\n\n\`\`\` text\n${board.rows.join("\n")}\n\`\`\``;
  });
  return `# ${title}\n\n${levels.join("\n\n")}\n`;
}

export function transform(text, options = {}) {
  return emitSok(dedupeBoards(parseTextBoards(text)), options);
}

async function boardsFromDirectory(path) {
  const preferred = `${path}/${collectionFile}`;
  try {
    await Deno.stat(preferred);
    return parseTextBoards(await Deno.readTextFile(preferred), preferred);
  } catch (cause) {
    if (!(cause instanceof Deno.errors.NotFound)) throw cause;
  }
  const files = [];
  for await (const entry of Deno.readDir(path)) {
    if (entry.isFile && entry.name.endsWith(".txt")) files.push(entry.name);
  }
  files.sort();
  if (files.length === 0) throw new Error(`no ${collectionFile} or .txt files found in ${path}`);
  const boards = [];
  for (const name of files) {
    for (const board of parseTextBoards(await Deno.readTextFile(`${path}/${name}`), name)) boards.push(board);
  }
  return boards;
}

async function loadBoards(input) {
  if (input === "-") return dedupeBoards(parseTextBoards(await new Response(Deno.stdin.readable).text()));
  const info = await Deno.stat(input);
  if (info.isDirectory) return dedupeBoards(await boardsFromDirectory(input));
  return dedupeBoards(parseTextBoards(await Deno.readTextFile(input), input.endsWith(".txt") ? null : input));
}

function usage() {
  return [
    "Usage: deno run --allow-read --allow-write alberto-garcia-remixed/transform.js [options]",
    "",
    "  --input <path|->   Alberto_Garcia_remixed.txt, a snapshot directory, or stdin",
    "                      (default ./alberto-garcia-remixed/Alberto_Garcia_remixed.txt)",
    "  --output <path|->  .sok output (default ./alberto-garcia-remixed.sok; - writes stdout)",
    `  --source <url>      Source line per level (default ${defaultSource})`,
    "  --title <text>      Collection title (default Sokoban)",
    "  --help              Show this help",
  ].join("\n");
}

function parseArgs(args) {
  const options = { input: "./alberto-garcia-remixed/Alberto_Garcia_remixed.txt", output: "./level-data/alberto-garcia-remixed.sok", source: null, title: "Sokoban" };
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
