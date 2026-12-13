// Pure TUI views: world state in, terminal lines out. No I/O, no animation —
// the shell redraws these whole views whenever the state changes.
//
// The board uses the same ASCII legend as the .sok level files:
//   # wall   % water   (space) floor   . destination
//   $ crate  * crate on destination   @ worker   + worker on destination
// Colors are decoration only; the characters carry the meaning.
import { solved } from "./core.js";

const reset = "\x1b[0m";
const colors = {
  wall: "\x1b[90m",
  water: "\x1b[34m",
  dest: "\x1b[33m",
  crate: "\x1b[33m",
  crateDest: "\x1b[32m",
  worker: "\x1b[1m\x1b[93m",
};

export const cellGlyphs = Object.freeze({
  wall: "#",
  water: "%",
  ground: " ",
  dest: ".",
  crate: "$",
  crateDest: "*",
  worker: "@",
  workerDest: "+",
  void: " ",
});

function cellAt(state, x, y) {
  const { board } = state;
  const what = board.fixtures?.[y]?.[x] ?? null;
  const isDest = what === "." || board.dests?.some(dest => dest[0] === x && dest[1] === y);
  if (board.worker?.[0] === x && board.worker?.[1] === y) {
    return `${colors.worker}${isDest ? cellGlyphs.workerDest : cellGlyphs.worker}${reset}`;
  }
  const hasCrate = board.crates?.some(crate => crate[0] === x && crate[1] === y);
  if (hasCrate) {
    return `${isDest ? colors.crateDest : colors.crate}${isDest ? cellGlyphs.crateDest : cellGlyphs.crate}${reset}`;
  }
  switch (what) {
    case "#": return `${colors.wall}${cellGlyphs.wall}${reset}`;
    case "%": return `${colors.water}${cellGlyphs.water}${reset}`;
    case ".": return `${colors.dest}${cellGlyphs.dest}${reset}`;
    case " ": return cellGlyphs.ground;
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

boardView.essential = true;
boardView.minimum = state => state?.board == null
  ? { width: "(no board loaded)".length, height: 1 }
  : { width: state.board.fixtures?.[0]?.length ?? 0, height: state.board.fixtures?.length ?? 0 };

export function statusView(state) {
  if (state?.board == null) return ["(no board loaded)"];
  const { board } = state;
  const destKeys = new Set((board.dests ?? []).map(([x, y]) => `${x},${y}`));
  const onDests = (board.crates ?? []).filter(([x, y]) => destKeys.has(`${x},${y}`)).length;
  const worker = board.worker == null ? "?" : `(${board.worker[0]},${board.worker[1]})`;
  return [
    `Level ${(state.level ?? 0) + 1}`,
    `moves ${state.moves ?? 0} · worker ${worker} · crates ${onDests}/${board.dests?.length ?? 0} on dests${solved(board) ? " · Solved!" : ""}`,
  ];
}

statusView.minimum = state => {
  const lines = statusView(state);
  return { width: Math.max(0, ...lines.map(line => [...line].length)), height: lines.length };
};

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

function describeListEvent(event) {
  switch (event.type) {
    case "loaded": return "loaded";
    case "moved": return `moved ${event.details?.direction ?? ""}`.trim();
    case "selected": return `selected level ${event.details.level + 1}`;
    case "compacted": return "compacted";
    default: return event.type;
  }
}

// Right-docked event list: the most recent events that fit, with a
// displayed/total count. The viewport (when supplied) budgets lines
// around the board, status, notice, and entry line; the cap is 25.
export function eventListView(state, viewport = null) {
  const events = state?.events ?? [];
  const boardLines = state?.board?.fixtures?.length ?? 0;
  const budget = viewport?.rows == null ? 25 : Math.max(0, Math.min(25, viewport.rows - (boardLines + 5)));
  const shown = Math.min(events.length, budget);
  const lines = [`events ${shown}/${events.length}`];
  events.slice(events.length - shown).forEach((event, index) => {
    lines.push(`${events.length - shown + index + 1}. ${describeListEvent(event)}`);
  });
  return lines;
}
eventListView.placement = "right";
eventListView.minimum = state => {
  const events = state?.events ?? [];
  const header = `events ${Math.min(1, events.length)}/${events.length}`;
  const lastEntry = events.length === 0 ? "" : `${events.length}. ${describeListEvent(events.at(-1))}`;
  return { width: Math.max(header.length, lastEntry.length), height: events.length === 0 ? 1 : 2 };
};

export const defaultViews = Object.freeze([statusView, boardView, eventListView]);

// The standard view stack for an interactive host. Plug in another view by
// inserting its function into this array — order is top-to-bottom on screen
// (views with placement "right" dock in the right column instead), and the
// shell redraws the whole stack on every state change.
export function interactiveViews() {
  return [statusView, boardView, eventListView];
}
