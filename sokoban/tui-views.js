// Pure TUI views: world state in, terminal lines out. No I/O, no terminal
// control sequences beyond per-cell color, no animation — the shell redraws
// these whole views whenever the state changes.
import { solved, tile } from "./core.js";
import { SPRITES } from "./tui-sprites.js";

const reset = "\x1b[0m";
const colors = {
  wall: "\x1b[90m",
  water: "\x1b[34m",
  ground: "\x1b[2m",
  dest: "\x1b[33m",
  crate: "\x1b[33m",
  crateDest: "\x1b[32m",
  worker: "\x1b[1m\x1b[93m",
};

export const cellGlyphs = Object.freeze({
  wall: "█",
  water: "≈",
  ground: "·",
  dest: "•",
  crate: "▣",
  crateDest: "▣",
  worker: "@",
  void: " ",
});

function cellAt(state, x, y) {
  const { board } = state;
  const what = board.fixtures?.[y]?.[x] ?? null;
  const key = `${x},${y}`;
  if (board.worker?.[0] === x && board.worker?.[1] === y) {
    return `${colors.worker}${cellGlyphs.worker}${reset}`;
  }
  const hasCrate = board.crates?.some(crate => crate[0] === x && crate[1] === y);
  const isDest = board.dests?.some(dest => dest[0] === x && dest[1] === y);
  if (hasCrate) {
    return `${isDest ? colors.crateDest : colors.crate}${isDest ? cellGlyphs.crateDest : cellGlyphs.crate}${reset}`;
  }
  switch (what) {
    case "#": return `${colors.wall}${cellGlyphs.wall}${reset}`;
    case "%": return `${colors.water}${cellGlyphs.water}${reset}`;
    case ".": return `${colors.dest}${cellGlyphs.dest}${reset}`;
    case " ": return `${colors.ground}${cellGlyphs.ground}${reset}`;
    default: return cellGlyphs.void;
  }
}

export function boardView(state) {
  if (state?.board == null) return ["(no board loaded)"];
  const rows = state.board.fixtures?.length ?? 0;
  const cols = state.board.fixtures?.[0]?.length ?? 0;
  const lines = [];
  for (let y = 0; y < rows; y++) {
    let line = "";
    for (let x = 0; x < cols; x++) {
      line += cellAt(state, x, y);
    }
    lines.push(line);
  }
  return lines;
}

export function statusView(state) {
  if (state?.board == null) return ["(no board loaded)"];
  const { board } = state;
  const destKeys = new Set((board.dests ?? []).map(([x, y]) => `${x},${y}`));
  const onDests = (board.crates ?? []).filter(([x, y]) => destKeys.has(`${x},${y}`)).length;
  const worker = board.worker == null ? "?" : `(${board.worker[0]},${board.worker[1]})`;
  return [`Level ${(state.level ?? 0) + 1} · moves ${state.moves ?? 0} · worker ${worker} · crates ${onDests}/${board.dests?.length ?? 0} on destinations${solved(board) ? " · Solved!" : ""}`];
}

export function describeEvent(event, state) {
  if (event == null) return "(no events yet)";
  switch (event.type) {
    case "loaded": return `loaded level ${(state?.level ?? 0) + 1}`;
    case "moved": return `moved ${event.details?.direction ?? ""}`.trim();
    case "selected": return `selected level ${event.details.level + 1}`;
    case "compacted": return "compacted";
    default: return event.type;
  }
}

export function eventView(state) {
  return [`last event: ${describeEvent(state?.events?.at(-1), state)}`];
}

export const defaultViews = Object.freeze([boardView, statusView, eventView]);

// --- Sprite board (hazmat half-blocks; see tui.js.md for the POC decision) ---

const spritePixels = Object.fromEntries(Object.entries(SPRITES).map(([name, sprite]) => [name,
  sprite.rows.map(row => Array.from({ length: sprite.w }, (_unused, x) =>
    [0, 2, 4, 6].map(shift => parseInt(row.slice(x * 8 + shift, x * 8 + shift + 2), 16)))),
]));

const terrainSprites = {
  "back-building": "backBuilding",
  "building": "building",
  "ground": "ground",
  "dest": "dest",
  "ground-water": "groundWater",
  "water": "water",
};

const spriteBackground = [24, 32, 24];

function overPixel(dst, src) {
  const sa = src[3] / 255;
  const da = dst[3] / 255;
  const alpha = sa + da * (1 - sa);
  if (alpha === 0) return [0, 0, 0, 0];
  return [0, 1, 2].map(channel => Math.round((src[channel] * sa + dst[channel] * da * (1 - sa)) / alpha)).concat(Math.round(alpha * 255));
}

function flattenOverBackground(px) {
  const over = overPixel([spriteBackground[0], spriteBackground[1], spriteBackground[2], 255], px);
  return over.slice(0, 3);
}

function truecolorFg(rgb) {
  return `\x1b[38;2;${rgb[0]};${rgb[1]};${rgb[2]}m`;
}
function truecolorBg(rgb) {
  return `\x1b[48;2;${rgb[0]};${rgb[1]};${rgb[2]}m`;
}

// Every sprite fits within its tile block: terrain, crates, and worker are
// all sampled to the same per-tile pixel grid (8x8) and blitted at tile origins.
export function spriteBoardView(state) {
  if (state?.board == null) return ["(no board loaded)"];
  const { board } = state;
  const rows = board.fixtures?.length ?? 0;
  const cols = board.fixtures?.[0]?.length ?? 0;
  const perTile = 8;
  const grid = Array.from({ length: rows * perTile }, () => Array.from({ length: cols * perTile }, () => [0, 0, 0, 0]));
  function blit(name, originX, originY) {
    const sprite = spritePixels[name];
    if (sprite == null) return;
    sprite.forEach((row, dy) => row.forEach((px, dx) => {
      const x = originX + dx;
      const y = originY + dy;
      if (grid[y]?.[x] != null) grid[y][x] = overPixel(grid[y][x], px);
    }));
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const what = board.fixtures[y][x];
      if (what != null) blit(terrainSprites[tile(what, board.fixtures, [x, y])], x * perTile, y * perTile);
    }
  }
  for (const [crateX, crateY] of board.crates ?? []) {
    blit("crate", crateX * perTile, crateY * perTile);
  }
  if (board.worker != null) {
    // Worker sprite is exactly one tile (8x8 px): it fits its block, in proportion with terrain.
    blit("worker", board.worker[0] * perTile, board.worker[1] * perTile);
  }
  const lines = [];
  for (let y = 0; y < rows * perTile; y += 2) {
    let line = "";
    for (let x = 0; x < cols * perTile; x++) {
      line += `${truecolorFg(flattenOverBackground(grid[y][x]))}${truecolorBg(flattenOverBackground(grid[y + 1][x]))}▀${reset}`;
    }
    lines.push(line);
  }
  return lines;
}

// The standard view stack for an interactive host. Plug in another view by
// inserting its function into this array — order is top-to-bottom on screen,
// and the shell redraws the whole stack on every state change.
export function interactiveViews(env = {}) {
  return [supportsSprites(env) ? spriteBoardView : boardView, statusView, eventView];
}

export function supportsSprites(env = {}) {
  if (env.SOKOBAN_TUI_SPRITES === "0") return false;
  if (env.SOKOBAN_TUI_SPRITES === "1") return true;
  return env.COLORTERM === "truecolor" || env.COLORTERM === "24bit"
    || (env.TERM ?? "").includes("kitty") || (env.TERM ?? "").includes("wezterm");
}
