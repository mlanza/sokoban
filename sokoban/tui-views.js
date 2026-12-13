// Pure TUI views: world state in, terminal lines out. No I/O, no terminal
// control sequences beyond per-cell color, no animation — the shell redraws
// these whole views whenever the state changes.
import { solved } from "./core.js";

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
