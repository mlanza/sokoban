// Transformer CLI: Yoshio Murase's Auto52 levels -> this repo's .sok format.
//
// Usage:
//   deno run --allow-read --allow-write auto52/transform.js [options]
//   cat auto52/index.html | deno run --allow-read auto52/transform.js --input - --output - > level-data/auto52.sok
//
// Options:
//   --input <path|->    Auto52 source (default ./auto52/index.html; - reads stdin)
//   --output <path|->   .sok file to write (default ./auto52.sok)
//   --source <url>      Source line stamped on every level, verbatim
//                       (default: per-level https://www.ne.jp/asahi/ai/yoshio/sokoban/auto52/sokoNNN.txt)
//   --title <text>      Collection title (default Sokoban)
//   --help              Show this help
//
// Input forms (auto-detected; all describe the same boards):
//   - the index.html page: each level is a run of tile <img> tags under a
//     sokoNNN.txt link, one row of images per <BR>-terminated line;
//   - a directory: every sokoNNN.txt in it, in numeric order;
//   - a single sokoNNN.txt, or plain text on stdin: one board, or several
//     boards separated by blank lines.
//
// Decoding, from the site itself (see README.md):
//   The .txt files already use this repo's characters, and index.html
//   renders the same boards with tile images, cell for cell:
//     p_block.gif    -> #   wall
//     p_space.gif    ->     floor (a space)
//     p_goal.gif     -> .   goal
//     p_bag.gif      -> $   crate
//     p_bag_goal.gif -> *   crate on goal
//     p_man.gif      -> @   worker
//     p_man_goal.gif -> +   worker on goal (site asset; unused in these 52)
//   No other character occurs in the source. There is no void/outside
//   character: every board is a full rectangle (8x8 here) whose border is
//   all walls, and spaces are floor wherever they appear, including in
//   pockets enclosed by walls (index.html renders them with the same
//   p_space.gif as interior floor).
//
// Excess walls are trimmed away (Director: "just a wall, not a
// bunker"). The source boards are rooms carved out of solid wall
// fill, and most of that fill does nothing: a wall cell that is not
// orthogonally adjacent to any non-wall cell separates nothing from
// anything, because the wall layer in front of it already blocks the
// worker (and a crate) on every side it faces. Those unneeded wall
// cells become spaces -- outside-the-room, in the usual Sokoban
// convention -- and the board is then cropped to the bounding box of
// the remaining cells (kept walls and every original non-wall cell).
// Every wall adjacent to floor, crates, or goals is kept, so each
// original non-wall cell keeps exactly the same neighbours (wall
// stays wall, floor stays floor); removed fill is reachable only by
// crossing a kept wall. Under sokoban/core.js, spaces connected to
// the outside are flooded to void by structureSok, which is exactly
// how outside-the-room fill should read; filler sealed between kept
// walls stays an unreachable pocket and cannot be entered. Walls
// must also trace orthogonal paths, not diagonal joints: where two
// kept walls meet only at a corner of a 2x2 block, the filler corner
// of that block is filled back in as wall, joining them orthogonally
// (repeated to a fixed point). Filling filler cannot change any
// floor cell's neighbours, since filler touches no non-wall cell.
// A diagonal joint whose other corners are both floor/entities is a
// genuine pinch point between two pockets and is left as is. Ragged
// plain-text rows are padded on the right with spaces to the board's
// widest row before trimming, because this repo's parser/core pads
// short rows with void; trailing floor spaces must survive. The
// shipped boards are already uniform, so padding is a no-op for them.
//
// Exit status: 0 on success, 1 on a usage or malformed-input error.
// Malformed includes: unknown tile character/image, missing or multiple
// workers, crate/goal count mismatch, empty board, no boards found.

const defaultBase = "https://www.ne.jp/asahi/ai/yoshio/sokoban/auto52/";

const imageTiles = {
  p_block: "#",
  p_space: " ",
  p_goal: ".",
  p_bag: "$",
  p_bag_goal: "*",
  p_man: "@",
  p_man_goal: "+",
};

const tileChars = new Set(["#", " ", ".", "$", "*", "@", "+"]);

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

// Keep only walls that touch a non-wall cell; turn the remaining
// solid fill into spaces, and crop to the bounding box of what is left
// (kept walls plus every original non-wall cell, floor included).
export function trimExcessWalls(rows) {
  const height = rows.length;
  const width = rows[0].length;
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height) ? "#" : rows[y][x];
  const needed = rows.map(function (row, y) {
    return [...row].map(function (ch, x) {
      if (ch !== "#") return true;
      return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) !== "#");
    });
  });
  // Bridge diagonal-only wall joints: in any 2x2 block whose walls
  // are diagonal, fill the block's filler corners back in as walls.
  const kept = rows.map(function (row, y) {
    return [...row].map((ch, x) => ch === "#" && needed[y][x]);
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

export function parseHtmlBoards(text) {
  const parts = text.split(/href="(soko\d+\.txt)"/i);
  // parts[0] is the page head; then (filename, segment) pairs follow.
  const boards = [];
  for (let i = 1; i < parts.length; i += 2) {
    const name = parts[i];
    const rows = [];
    for (const chunk of parts[i + 1].split(/<br\s*\/?>/i)) {
      const images = [...chunk.matchAll(/p_([a-z_]+)\.gif/gi)].map(match => match[1].toLowerCase());
      if (images.length === 0) continue;
      let row = "";
      for (const image of images) {
        const ch = imageTiles[`p_${image}`];
        if (ch === undefined) throw new Error(`${name}: unknown tile image p_${image}.gif`);
        row += ch;
      }
      rows.push(row);
    }
    boards.push({ name, rows: trimExcessWalls(validateBoard(rows, name)) });
  }
  if (boards.length === 0) throw new Error("no sokoNNN.txt levels found in HTML input");
  return boards;
}

export function parseTextBoards(text, name = null) {
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n");
  const groups = [];
  let current = [];
  for (const line of lines) {
    if (/^\s*$/.test(line) && line.trim() === "") {
      if (current.length > 0) groups.push(current);
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) groups.push(current);
  if (groups.length === 0) throw new Error("no board found in text input");
  return groups.map((rows, i) => ({
    name: groups.length === 1 ? name : null,
    rows: trimExcessWalls(validateBoard(rows, name ?? `board ${i + 1}`)),
  }));
}

export function isHtml(text) {
  return /href="soko\d+\.txt"/i.test(text) || /p_[a-z_]+\.gif/i.test(text);
}

export function boardsFromText(text, name = null) {
  return isHtml(text) ? parseHtmlBoards(text) : parseTextBoards(text, name);
}

export function emitSok(boards, { source = null, title = "Sokoban" } = {}) {
  const levels = boards.map(function (board, i) {
    const stamp = source ?? (board.name ? `${defaultBase}${board.name}` : `${defaultBase}index.html`);
    return `## Level ${i + 1}\n:: Source: ${stamp}\n\n\`\`\` text\n${board.rows.join("\n")}\n\`\`\``;
  });
  return `# ${title}\n\n${levels.join("\n\n")}\n`;
}

export function transform(text, options = {}) {
  return emitSok(boardsFromText(text), options);
}

async function boardsFromDirectory(path) {
  const names = [];
  for await (const entry of Deno.readDir(path)) {
    const match = entry.name.match(/^soko(\d+)\.txt$/);
    if (entry.isFile && match) names.push({ name: entry.name, num: Number(match[1]) });
  }
  names.sort((a, b) => a.num - b.num);
  if (names.length === 0) throw new Error(`no sokoNNN.txt files found in ${path}`);
  const boards = [];
  for (const { name } of names) {
    const text = await Deno.readTextFile(`${path}/${name}`);
    const parsed = boardsFromText(text, name);
    if (parsed.length !== 1) throw new Error(`${name}: expected 1 board, found ${parsed.length}`);
    boards.push({ name, rows: parsed[0].rows });
  }
  return boards;
}

async function loadBoards(input) {
  if (input === "-") return boardsFromText(await new Response(Deno.stdin.readable).text());
  const info = await Deno.stat(input);
  if (info.isDirectory) return await boardsFromDirectory(input);
  const text = await Deno.readTextFile(input);
  const base = input.split("/").pop();
  const name = /^soko\d+\.txt$/.test(base) ? base : null;
  const boards = boardsFromText(text, name);
  // A directory-style name is only known for a single .txt board; HTML/file
  // boards already carry their own names from the sokoNNN.txt links.
  return boards;
}

function usage() {
  return [
    "Usage: deno run --allow-read --allow-write auto52/transform.js [options]",
    "",
    "  --input <path|->   Auto52 index.html, a sokoNNN.txt, or a directory of them",
    "                      (default ./auto52/index.html; - reads stdin)",
    "  --output <path|->  .sok output (default ./auto52.sok; - writes stdout)",
    `  --source <url>      Source line per level (default ${defaultBase}sokoNNN.txt)`,
    "  --title <text>      Collection title (default Sokoban)",
    "  --help              Show this help",
  ].join("\n");
}

function parseArgs(args) {
  const options = { input: "./auto52/index.html", output: "./level-data/auto52.sok", source: null, title: "Sokoban" };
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
