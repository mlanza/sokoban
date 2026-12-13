import { connect } from "../libs/sokoban/daemon-client.js";
import { parseCommandLine, runTui } from "../libs/sokoban/tui.js";
import { boardView, eventListView, eventView, interactiveViews, statusView } from "../libs/sokoban/tui-views.js";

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

Deno.test("TUI views render the .sok ASCII legend, status facts, and the last event without animation", () => {
  equal(boardView(fixtureState).map(stripAnsi), ["###", "#*#", "#@#"], "Board view uses the .sok legend: # wall, * crate on destination, @ worker.");
  assert(interactiveViews().length === 3 && interactiveViews()[0] === statusView && interactiveViews()[1] === boardView, "Standard stack puts stats above the board, event list docked right.");
  equal(boardView({ board: null }), ["(no board loaded)"], "Missing board renders a placeholder.");
  equal(statusView(fixtureState), ["Level 1", "moves 2 · worker (1,2) · crates 1/2 on dests"], "Stats put the level marker on its own first line above the other stats.");
  equal(eventView(fixtureState), ["last event: moved up"], "Event view describes the latest recorded event.");
});

Deno.test("event list view shows the most recent events that fit with a displayed/total count", () => {
  equal(eventListView.placement, "right", "Event list docks in the right column.");
  equal(eventListView(fixtureState), ["events 2/2", "1. loaded", "2. moved up"], "Short history lists every event with its global number.");
  const many = { ...fixtureState, events: Array.from({ length: 30 }, (_u, i) => ({ eventId: `e${i}`, type: "moved", details: { direction: "up" } })) };
  const capped = eventListView(many);
  assert(capped[0] === "events 25/30" && capped.length === 26, "List caps at 25 entries.");
  assert(capped[1].startsWith("6."), "Capped list starts at the oldest shown event number.");
  const fitted = eventListView(many, { rows: 10 });
  assert(fitted[0] === "events 2/30", "Viewport height shrinks the list to what fits around the board.");
  equal(eventListView({ events: [] }), ["events 0/0"], "Empty history still shows the count.");
  assert(interactiveViews()[2] === eventListView, "Standard stack docks the event list instead of a last-event line.");
  assert(boardView.essential === true, "Board view is essential and never dropped by layout.");
});

Deno.test("views declare their minimum size from state", () => {
  equal(boardView.minimum(fixtureState), { width: 3, height: 3 }, "Board minimum is its fixture dimensions.");
  const statusMin = statusView.minimum(fixtureState);
  assert(statusMin.height === 2 && statusMin.width === Math.max(...statusView(fixtureState).map(line => [...line].length)), "Status minimum covers both stat lines.");
  equal(eventListView.minimum({ events: [] }), { width: 30, height: 1 }, "Empty event list minimum is its fixed pane width.");
  const listMin = eventListView.minimum(fixtureState);
  assert(listMin.height === 2 && listMin.width === 30 && eventListView.fixedWidth === 30, "Event list pane is fixed at 30 chars, text left-aligned inside it.");
});

Deno.test("shell drops the right column when declared minimums exceed the terminal width", async () => {
  const boardStub = Object.assign(() => ["BOARD"], { minimum: () => ({ width: 10, height: 2 }) });
  const sideStub = Object.assign(() => ["EVENTS"], { placement: "right", minimum: () => ({ width: 10, height: 2 }) });
  const client = { getState: () => fixtureState, onChange: () => () => {}, async act() {} };
  async function* quitKeys() {
    for (const ch of "quit") yield { key: ch };
    yield { key: "enter" };
  }
  const narrow = [];
  await runTui({ client, views: [boardStub, sideStub], keys: quitKeys(), write: text => narrow.push(text), size: () => ({ columns: 15, rows: 10 }) });
  const narrowText = narrow.map(stripAnsi).join("\n");
  assert(narrowText.includes("BOARD") && !narrowText.includes("EVENTS"), "Narrow terminal drops the right column but keeps the board.");
  const wide = [];
  await runTui({ client, views: [boardStub, sideStub], keys: quitKeys(), write: text => wide.push(text), size: () => ({ columns: 30, rows: 10 }) });
  assert(wide.map(stripAnsi).join("\n").match(/BOARD\s+EVENTS/) != null, "Wide terminal docks the right column beside the board.");
  const wideLine = wide.map(stripAnsi).join("\n").split("\n").find(line => line.includes("EVENTS"));
  assert(wideLine.replaceAll("\r", "").length === 30, "Right column is flush with the right edge of the terminal.");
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
  await runTui({ client, keys: keys(), write: text => frames.push(text), size: () => ({ columns: 80, rows: 12 }), kbd: true });
  equal(acted, [
    { type: "move", details: { direction: "up" } },
    { type: "undo" },
  ], "Arrow key and typed line issue the same commands as the browser.");
  assert(frames[0].includes("\x1b[?1049h"), "Shell enters the alternate screen.");
  assert(frames.some(frame => stripAnsi(frame).includes("arrow keys move")) && frames.some(frame => stripAnsi(frame).includes("Ctrl-Z undo")), "--kbd hint advertises keypress driving.");
  assert(frames.some(frame => frame.includes("\x1b[7m")), "Entry line renders a visible block cursor.");
  assert(frames.every(frame => !frame.includes("\x1b[?25l")), "Shell never hides the terminal cursor.");
  assert(frames.some(frame => stripAnsi(frame).includes("> undo")), "Typed input renders on the entry line.");
  assert(frames.some(frame => stripAnsi(frame).includes("moves 3")), "State change from a command rerenders views.");
  const strippedFrames = frames.map(stripAnsi);
  assert(strippedFrames.some(frame => frame.split("\r\n").some(line => line.startsWith("Level 1") && /events \d+\/\d+$/.test(line))), "Stats render above the board with the event header docked right.");
  assert(strippedFrames.some(frame => frame.includes("3. moved")), "Right column lists events beside the board.");
  assert(frames.every(frame => !frame.includes("\x1b[2K")), "Frames must never erase whole lines after writing them (that blanks the screen).");
  assert(frames.some(frame => /moves 3[^\x1b]*\x1b\[0K/.test(frame)), "Lines end with erase-to-end-of-line after their text.");
  const rendered = stripAnsi(frames.find(frame => frame.includes("moves 3")));
  const renderedLines = rendered.split("\x1b[H").at(-1).split("\r\n");
  assert(renderedLines.at(-1).startsWith(">"), "Input line is pinned to the bottom row.");
  assert(frames.at(-1).includes("\x1b[?1049l"), "Shell leaves the alternate screen on quit.");
});

Deno.test("TUI shell is command-driven by default and ignores arrow and history keys until --kbd", async () => {
  const acted = [];
  const client = {
    getState: () => fixtureState,
    onChange: () => () => {},
    async act(command) { acted.push(command); },
  };
  async function* keys() {
    yield { key: "up" };
    yield { key: "z", ctrlKey: true };
    yield { key: "y", ctrlKey: true };
    for (const ch of "move up") yield { key: ch };
    yield { key: "enter" };
    for (const ch of "undo") yield { key: ch };
    yield { key: "enter" };
    for (const ch of "quit") yield { key: ch };
    yield { key: "enter" };
  }
  const frames = [];
  await runTui({ client, keys: keys(), write: text => frames.push(text), size: () => ({ columns: 110, rows: 8 }) });
  equal(acted, [{ type: "move", details: { direction: "up" } }, { type: "undo" }], "Only typed commands act; arrow and Ctrl-Z/Ctrl-Y keys are ignored without kbd.");
  assert(frames.some(frame => stripAnsi(frame).includes("Ctrl-C quits")) && !frames.some(frame => stripAnsi(frame).includes("Ctrl-Z")), "Default hint advertises command entry only, with no keypress driving.");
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
  const done = runTui({ client, keys: keys(), write: text => frames.push(text), size: () => ({ columns: 80, rows: 8 }) });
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
  await runTui({ client, keys: keys(), write: text => frames.push(text), size: () => ({ columns: 80, rows: 8 }), blinkMs: 5 });
  assert(frames.some(frame => frame.includes(">") && frame.includes("\x1b[7m")), "Cursor block renders in the on phase.");
  assert(frames.some(frame => frame.includes(">") && !frame.includes("\x1b[7m")), "Cursor block disappears in the off phase.");
});

Deno.test("TUI shell maps Ctrl-Z/Ctrl-Y history keys under --kbd like the browser", async () => {
  const acted = [];
  const client = {
    getState: () => fixtureState,
    onChange: () => () => {},
    async act(command) { acted.push(command); },
  };
  async function* keys() {
    yield { key: "z", ctrlKey: true };
    yield { key: "y", ctrlKey: true };
    yield { key: "Z", ctrlKey: true, shiftKey: true };
    for (const ch of "quit") yield { key: ch };
    yield { key: "enter" };
  }
  await runTui({ client, keys: keys(), write: () => {}, size: () => ({ columns: 80, rows: 8 }), kbd: true });
  equal(acted.map(command => command.type), ["undo", "redo", "redo"], "Ctrl-Z undoes; Ctrl-Y and Ctrl-Shift-Z redo, matching browser-controls.");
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
