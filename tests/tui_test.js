import { connect } from "../clients/daemon-client.js";
import { parseCommandLine, runTui } from "../sokoban/tui.js";
import { boardView, eventView, interactiveViews, spriteBoardView, statusView, supportsSprites } from "../sokoban/tui-views.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function equal(actual, expected, message) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), message);
}
function stripAnsi(text) {
  return text.replaceAll(/\x1b\[[0-9;]*[A-Za-z]/g, "");
}

const fixtureState = {
  level: 0,
  moves: 2,
  board: {
    fixtures: [["#", "#", "#"], ["#", ".", "#"], ["#", " ", "#"]],
    worker: [1, 2],
    crates: [[1, 1]],
    dests: [[1, 1], [2, 2]],
  },
  events: [
    { eventId: "ev001", type: "loaded" },
    { eventId: "ev002", type: "moved", details: { direction: "up" } },
  ],
};

Deno.test("TUI views render board glyphs, status facts, and the last event without animation", () => {
  equal(boardView(fixtureState).map(stripAnsi), ["███", "█▣█", "█@█"], "Board view maps fixtures, crates, destinations, and worker to glyphs.");
  equal(boardView({ board: null }), ["(no board loaded)"], "Missing board renders a placeholder.");
  const status = statusView(fixtureState)[0];
  assert(status.includes("Level 1") && status.includes("moves 2") && status.includes("worker (1,2)"), "Status view reports level, moves, and worker.");
  assert(status.includes("crates 1/2 on destinations"), "Status view counts crates on destinations.");
  equal(eventView(fixtureState), ["last event: moved up"], "Event view describes the latest recorded event.");
});

Deno.test("sprite board view renders hazmat half-blocks at eight pixels per tile", () => {
  const lines = spriteBoardView(fixtureState);
  assert(lines.length === 12, "Sprite board renders four terminal lines per tile row.");
  for (const line of lines) {
    assert(line.includes("\x1b[38;2;"), "Sprite cells carry truecolor foreground.");
    assert(stripAnsi(line).replaceAll("▀", "").trim() === "", "Sprite cells are half-blocks only.");
    assert(stripAnsi(line).length === 24, "Three tiles wide render as twenty-four half-block cells.");
  }
  assert(supportsSprites({ COLORTERM: "truecolor" }), "Truecolor signals sprite support.");
  assert(!supportsSprites({}), "No signal means glyph fallback.");
  assert(!supportsSprites({ COLORTERM: "truecolor", SOKOBAN_TUI_SPRITES: "0" }), "Env override disables sprites.");
  assert(supportsSprites({ SOKOBAN_TUI_SPRITES: "1" }), "Env override forces sprites.");
  assert(interactiveViews({ COLORTERM: "truecolor" })[0] === spriteBoardView, "Truecolor hosts get the sprite board view first.");
  assert(interactiveViews({})[0] === boardView, "Other hosts get the glyph board view first.");
  assert(interactiveViews({}).length === 3, "Standard stack is board, status, and event views.");
});

Deno.test("TUI command line parses the same commands the browser issues", () => {
  equal(parseCommandLine("move right"), { type: "move", details: { direction: "right" } }, "Expected typed move command.");
  equal(parseCommandLine("--move up"), { type: "move", details: { direction: "up" } }, "Expected intermittent flag spelling to parse the same.");
  equal(parseCommandLine("--undo"), { type: "undo" }, "Expected intermittent meta flag spelling to parse the same.");
  equal(parseCommandLine("left"), { type: "move", details: { direction: "left" } }, "Expected bare direction move.");
  equal(parseCommandLine("undo"), { type: "undo" }, "Expected meta command.");
  equal(parseCommandLine("quit"), { type: "quit" }, "Expected local quit.");
  equal(parseCommandLine("  "), null, "Empty line is no command.");
  for (const text of ["move sideways", "teleport", "next please"]) {
    let error = null;
    try { parseCommandLine(text); } catch (caught) { error = caught; }
    assert(error != null, `Expected rejection for ${JSON.stringify(text)}.`);
  }
});

Deno.test("TUI shell redraws on arrow moves and typed commands, pins input at the bottom, and restores the terminal", async () => {
  let state = fixtureState;
  const listeners = new Set();
  const acted = [];
  const client = {
    getState: () => state,
    onChange(callback) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    async act(command) {
      acted.push(command);
      state = {
        ...state,
        moves: state.moves + 1,
        board: { ...state.board, worker: [state.board.worker[0], state.board.worker[1] - 1] },
        events: [...state.events, { eventId: `ev${acted.length}00`, type: "moved", details: { direction: command.details?.direction } }],
      };
      for (const callback of listeners) callback();
    },
  };
  async function* keys() {
    yield { key: "up" };
    for (const ch of "undo") yield { key: ch };
    yield { key: "enter" };
    for (const ch of "quit") yield { key: ch };
    yield { key: "enter" };
  }
  const frames = [];
  await runTui({ client, keys: keys(), write: text => frames.push(text), size: () => ({ columns: 24, rows: 8 }), kbd: true });
  equal(acted, [
    { type: "move", details: { direction: "up" } },
    { type: "undo" },
  ], "Arrow key and typed line issue the same commands as the browser.");
  assert(frames[0].includes("\x1b[?1049h"), "Shell enters the alternate screen.");
  assert(frames.some(frame => frame.includes("\x1b[7m")), "Entry line renders a visible block cursor.");
  assert(frames.every(frame => !frame.includes("\x1b[?25l")), "Shell never hides the terminal cursor.");
  assert(frames.some(frame => stripAnsi(frame).includes("> undo")), "Typed input renders on the entry line.");
  assert(frames.some(frame => stripAnsi(frame).includes("moves 3")), "State change from a command rerenders views.");
  assert(frames.every(frame => !frame.includes("\x1b[2K")), "Frames must never erase whole lines after writing them (that blanks the screen).");
  assert(frames.some(frame => /moves 3[^\x1b]*\x1b\[0K/.test(frame)), "Lines end with erase-to-end-of-line after their text.");
  const rendered = stripAnsi(frames.find(frame => frame.includes("moves 3")));
  const renderedLines = rendered.split("\x1b[H").at(-1).split("\r\n");
  assert(renderedLines.at(-1).startsWith(">"), "Input line is pinned to the bottom row.");
  assert(frames.at(-1).includes("\x1b[?1049l"), "Shell leaves the alternate screen on quit.");
});

Deno.test("TUI shell is command-driven by default and ignores arrow keys until --kbd", async () => {
  const acted = [];
  const client = {
    getState: () => fixtureState,
    onChange: () => () => {},
    async act(command) { acted.push(command); },
  };
  async function* keys() {
    yield { key: "up" };
    for (const ch of "move up") yield { key: ch };
    yield { key: "enter" };
    for (const ch of "quit") yield { key: ch };
    yield { key: "enter" };
  }
  await runTui({ client, keys: keys(), write: () => {}, size: () => ({ columns: 24, rows: 8 }) });
  equal(acted, [{ type: "move", details: { direction: "up" } }], "Only the typed command acts; the arrow key is ignored without kbd.");
});

Deno.test("TUI renders external updates while a command is in flight and keeps the typed buffer", async () => {
  let state = fixtureState;
  const listeners = new Set();
  let resolveAct = null;
  const client = {
    getState: () => state,
    onChange(callback) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    act(command) {
      return new Promise((resolve) => { resolveAct = () => { state = { ...state, moves: state.moves + 1 }; resolve(); }; });
    },
  };
  let openGate;
  const gate = new Promise(resolve => { openGate = resolve; });
  async function* keys() {
    for (const ch of "move up") yield { key: ch };
    yield { key: "enter" };
    await gate;
    for (const ch of "quit") yield { key: ch };
    yield { key: "enter" };
  }
  const frames = [];
  const done = runTui({ client, keys: keys(), write: text => frames.push(text), size: () => ({ columns: 24, rows: 8 }) });
  for (let i = 0; i < 100 && resolveAct == null; i++) await new Promise(resolve => setTimeout(resolve, 1));
  assert(resolveAct != null, "Typed command should be in flight.");
  state = { ...fixtureState, moves: 99 };
  for (const callback of listeners) callback();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert(frames.some(frame => stripAnsi(frame).includes("moves 99")), "External update renders while the command is still in flight.");
  resolveAct();
  openGate();
  await done;
});

Deno.test("TUI entry cursor blinks by toggling its block rendering", async () => {
  const client = {
    getState: () => fixtureState,
    onChange: () => () => {},
    async act() {},
  };
  async function* keys() {
    await new Promise(resolve => setTimeout(resolve, 30));
    for (const ch of "quit") yield { key: ch };
    yield { key: "enter" };
  }
  const frames = [];
  await runTui({ client, keys: keys(), write: text => frames.push(text), size: () => ({ columns: 24, rows: 8 }), blinkMs: 5 });
  assert(frames.some(frame => frame.includes(">") && frame.includes("\x1b[7m")), "Cursor block renders in the on phase.");
  assert(frames.some(frame => frame.includes(">") && !frame.includes("\x1b[7m")), "Cursor block disappears in the off phase.");
});

Deno.test("shared daemon client mints a cli/interactive identity when asked", async () => {
  const world = { level: 0, moves: 0, board: { fixtures: [[" "]], worker: [0, 0], crates: [], dests: [] }, events: [] };
  let joinBody = null;
  const fetcher = async function (url, init = {}) {
    if (String(url).endsWith("/join")) {
      joinBody = JSON.parse(init.body);
      return { ok: true, status: 200, json: async () => ({ error: null, data: { sessionId: "s1", clientId: "ctui1", apiKey: "ak_tui", kind: "cli", mode: "interactive", state: world, concurrency: "tok0" } }) };
    }
    if (String(url).endsWith("/stream")) {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ kind: "snapshot", sessionId: "s1", state: world, concurrency: "tok0" })}\n\n`));
        },
      });
      return { ok: true, status: 200, body };
    }
    return { ok: true, status: 204, json: async () => ({}) };
  };
  const client = await connect({
    backend: "daemon",
    daemon: { endpoint: "http://127.0.0.1:4317", sessionId: "s1", apiKey: "k1", kind: "cli", mode: "interactive" },
  }, { fetcher });
  assert(joinBody.kind === "cli" && joinBody.mode === "interactive", "CLI attachment declares cli/interactive instead of browser/interactive.");
  assert(client.capabilities.includes("move"), "CLI client advertises the same commands as the browser.");
  await client.close();
});
