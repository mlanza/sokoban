// Demo: Four Boards, One Daemon, Driven by an Agent (see demo.md).
//
// One command, from the repository root:
//
//   deno run --allow-read --allow-write --allow-run --allow-net \
//     tests/demo.js [--levels 1,2,3,4] [--endpoint http://127.0.0.1:4327] \
//     [--solutions <path>] [--heap-mb 12288] [--solve-timeout-ms 300000] \
//     [--fps <rate>] [--fps-per-window <rate>]
//
// One run, two phases (demo.md section 0): first a pre-flight
// (verify plans/tools and reuse or start the static server), then,
// in the same invocation, it speaks the hang-on line and launches
// the daemon, sessions, and browser windows live in view of the
// audience. There is no --setup-only mode and no separate setup
// task — flags passed to this one invocation are the ones that
// take effect in it.
//
// --levels lists the four board levels in slot order (default 1,2,3,4;
// e.g. --levels 1,2,3,6). The first three boards are solved, each with
// one spoken summation beat; the fourth is stopped three moves short,
// shown undo, and left live in its full-screen window. Exactly four
// levels are required.
//
// Pacing: --fps <n> sends n moves per second in total across the
// active boards (the default, 10: a 100 ms start-to-start interval).
// --fps-per-window <n> instead sends n moves per second per
// browser window whose board is still in rotation (a solved
// board's window, still up for its 10 s hold, is not counted), so
// the aggregate falls as boards solve (for
// n = 4: 16/s with four boards up, 12/s with three, and so on).
// The two are mutually exclusive. Pacing is start-to-start; a rate
// the CLI spawn latency cannot sustain simply runs as fast as
// possible. The final board's last five moves keep a 500 ms floor
// (demo.md's deliberate slowdown), and undo uses the same rate for
// its one remaining board. Unknown, duplicate, or value-less
// arguments throw (exit 2) rather than being ignored, so a flag
// the script did not act on can never look like it was honoured.
// No environment variables are involved in configuring the demo.
//
// A full run does the whole setup itself, live: it speaks the
// hang-on line,
// closes leftover demo tabs for the chosen daemon port, attaches to
// any daemon already running on the chosen demo endpoint (or starts a
// fresh one there), creates the
// four single-level sessions, obtains a move plan per level, opens
// and focuses one Vivaldi window per quadrant, verifies the browser
// attachments, speaks the opening line, then drives the boards in
// round-robin through the intermittent client CLI (one invocation per
// move, latest concurrency token each time). It leaves the daemon and
// the final window running. Session credentials and window ids are
// kept in .work/demo/ (gitignored); keys are never printed.
//
// Move plans come from the Atomic CLI solve query:
//
//   bin/sokoban init <n> --level-data ./level-data/boxxle.sok |
//     bin/sokoban query solve
//
// The solve step is run as `deno run --v8-flags=--max-old-space-size=<mb>`
// because the core search is memory-hungry: harder levels may need a
// larger heap and a little longer (Level 6 takes ~1 minute at 12 GB).
// A solve query carries no guarantee — it may report solved:false or
// fail outright. The first three boards require a plan and abort
// without one. The final board requires no guarantee: if the query
// yields no plan, an optional --solutions JSON file
// ({ "<level>": ["up", ...] }) is consulted, and failing that the
// final board is driven with a few exploratory worker-only moves so
// the undo ending still has something to reverse.
import { up, down, left, right } from "../libs/sokoban/core.js";
import { createProcessAdapter } from "./demo-platform.js";
import { createNarration } from "./demo-narration.js";

const dec = new TextDecoder();
const enc = new TextEncoder();
const sleep = ms => new Promise(r => setTimeout(r, ms));

const args = Deno.args;
function failArg(message) {
  console.error(message);
  Deno.exit(2);
}
const valueArgNames = ["--levels", "--endpoint", "--solutions", "--heap-mb", "--solve-timeout-ms", "--fps", "--fps-per-window"];
const argValues = new Map();
let helpRequested = false;
let cacheBust = false;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--help" || arg === "-h") { helpRequested = true; continue; }
  if (arg === "--cache-bust") {
    if (cacheBust) failArg("duplicate argument --cache-bust");
    cacheBust = true;
    continue;
  }
  if (arg === "--setup-only") failArg("--setup-only is no longer supported: demo-setup was merged into demo. Run `deno task demo` instead.");
  if (!valueArgNames.includes(arg)) failArg(`unknown argument "${arg}" (valid: ${valueArgNames.join(", ")}, --help)`);
  if (argValues.has(arg)) failArg(`duplicate argument "${arg}"; pass it once`);
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) failArg(`"${arg}" requires a value`);
  argValues.set(arg, value);
  i++;
}
if (helpRequested) {
  console.log("Usage: tests/demo.js [--levels 1,2,3,4] [--endpoint <url>] [--solutions <path>] [--heap-mb <mb>] [--solve-timeout-ms <ms>] [--fps <rate>] [--fps-per-window <rate>] [--cache-bust]");
  Deno.exit(0);
}
function argValue(name) {
  return argValues.get(name) ?? null;
}
const levelsArg = argValue("--levels") ?? "1,2,3,4";
const levels = levelsArg.split(",").map(part => Number(part.trim()));
if (levels.length !== 4 || levels.some(n => !Number.isInteger(n) || n < 1)) {
  console.error(`--levels must list exactly four positive level numbers, got "${levelsArg}"`);
  Deno.exit(2);
}
const daemon = argValue("--endpoint") ?? "http://127.0.0.1:4327";
let daemonUrl;
try { daemonUrl = new URL(daemon); } catch { failArg(`--endpoint must be a URL, got "${daemon}"`); }
const port = daemonUrl.port || "4327";
const solutionsPath = argValue("--solutions");
const heapMb = argValue("--heap-mb") ?? "12288";
const solveTimeoutMs = Number(argValue("--solve-timeout-ms") ?? 300000);
if (!/^\d+$/.test(heapMb) || Number(heapMb) <= 0) failArg(`--heap-mb must be a positive whole number of MB, got "${heapMb}"`);
if (!Number.isFinite(solveTimeoutMs) || solveTimeoutMs < 0) failArg(`--solve-timeout-ms must be a non-negative number, got "${argValue("--solve-timeout-ms")}"`);
function parseRate(name, raw) {
  if (raw === null) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) failArg(`${name} must be a positive number, got "${raw}"`);
  return value;
}
const fps = parseRate("--fps", argValue("--fps"));
const fpsPerWindow = parseRate("--fps-per-window", argValue("--fps-per-window"));
if (fps !== null && fpsPerWindow !== null) failArg("--fps and --fps-per-window are mutually exclusive; pass only one");
const pace = fpsPerWindow !== null
  ? { label: `--fps-per-window ${fpsPerWindow}`, perWindow: fpsPerWindow }
  : { label: `--fps ${fps ?? 10} aggregate`, aggregate: fps ?? 10 };
function moveIntervalMs(activeBoards, floorMs = 0) {
  const boards = Math.max(1, activeBoards);
  const totalFps = pace.perWindow ? pace.perWindow * boards : pace.aggregate;
  return Math.max(floorMs, 1000 / totalFps);
}
async function paceSince(startedAt, activeBoards, floorMs = 0) {
  const wait = moveIntervalMs(activeBoards, floorMs) - (Date.now() - startedAt);
  if (wait > 0) await sleep(wait);
}
const DEMO_DIR = ".work/demo";

// ---------- process helpers ----------

const platform = createProcessAdapter({ os: Deno.build.os, denoPath: Deno.execPath(), execute });
const run = platform.run;

async function execute(command, cmdArgs, input = null, timeoutMs = 0, background = false) {
  if (background) {
    const child = new Deno.Command(command, { args: cmdArgs, stdin: "null", stdout: "null", stderr: "null" }).spawn();
    const status = await child.status;
    return { code: status.code, stdout: "", stderr: "background launcher failed; inspect .work/demo logs" };
  }
  const child = new Deno.Command(command, {
    args: cmdArgs, stdin: "piped", stdout: "piped", stderr: "piped",
  }).spawn();
  let timer = null;
  const timeout = timeoutMs > 0
    ? new Promise(resolve => { timer = setTimeout(() => { try { child.kill(); } catch { /* already gone */ } resolve("timeout"); }, timeoutMs); })
    : null;
  const writer = child.stdin.getWriter();
  if (input !== null) await writer.write(enc.encode(input));
  await writer.close();
  const done = child.output().then(out => ({ timedOut: false, code: out.code, stdout: dec.decode(out.stdout), stderr: dec.decode(out.stderr) }));
  const result = timeout ? await Promise.race([done, timeout.then(() => ({ timedOut: true, code: -1, stdout: "", stderr: "timeout" }))]) : await done;
  if (timer) clearTimeout(timer);
  return result;
}

async function speak(text, label) {
  console.log(`SPEAK[${label}]: ${text.slice(0, 70)}...`);
  const startedAt = Date.now();
  await narration.speak(text);
  console.log(`SPEAK[${label}] playback completed in ${Date.now() - startedAt}ms`);
}

async function browserCmd(cmdArgs) {
  const r = await run("browser", cmdArgs);
  if (r.code !== 0) {
    const message = (r.stderr || r.stdout).trim();
    // A valid window may remain unfocused because Windows forbids stealing
    // focus. A missing window is a different error and must abort setup.
    if (cmdArgs[0] === "focus" && message.includes("foreground lock")) return `WARNING: ${message}`;
    throw new Error(`browser ${cmdArgs[0]} failed (${r.code}): ${message}`);
  }
  return (r.stdout + r.stderr).trim();
}

async function daemonInspect() {
  const r = await run("bin/daemon-admin", ["--agent", "inspect", "--endpoint", daemon]);
  return r.code === 0 ? JSON.parse(r.stdout) : null;
}

async function clientCli(cmdArgs) {
  const r = await run("bin/client-cli", ["--agent", "--endpoint", daemon, ...cmdArgs]);
  if (r.code !== 0) throw new Error(`client-cli ${cmdArgs.join(" ")} rc=${r.code} ${(r.stderr || r.stdout).trim()}`);
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
}

// ---------- plans, via the CLI solve query ----------

async function cliSolveMoves(level) {
  const t0 = Date.now();
  const init = await run("bin/sokoban", ["--agent", "init", String(level), "--level-data", "./level-data/boxxle.sok"]);
  if (init.code !== 0) throw new Error(`init ${level}: ${init.stderr.trim()}`);
  const solve = await run("deno", [
    "run", "--allow-read", "--allow-net", `--v8-flags=--max-old-space-size=${heapMb}`,
    "bin/sokoban.js", "--agent", "query", "solve",
  ], init.stdout, solveTimeoutMs);
  if (solve.timedOut) throw new Error(`solve query ${level} timed out after ${solveTimeoutMs}ms`);
  if (solve.code !== 0) throw new Error(`solve query ${level} exited ${solve.code}: ${solve.stderr.trim().split("\n")[0] ?? ""}`);
  const plan = JSON.parse(solve.stdout);
  console.log(`L${level}: query solve solved=${plan.solved} steps=${plan.steps ?? 0} explored=${plan.explored ?? "?"} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (!plan.solved) return null;
  return plan.moves.flatMap(m => typeof m === "string" ? [m] : m.details?.directions ?? m.directions ?? []);
}

// Exploratory worker-only moves for a final board with no guaranteed
// plan: walk to neighbouring floor tiles (never pushing a crate), so
// the board visibly moves and undo has something to reverse.
function exploratoryMoves(board) {
  const fns = { up, down, left, right };
  const reverse = { up: "down", down: "up", left: "right", right: "left" };
  let state = { worker: board.worker, crates: board.crates, fixtures: board.fixtures };
  const moves = [];
  let prev = null;
  while (moves.length < 12) {
    let advanced = false;
    for (const name of ["right", "down", "left", "up"]) {
      if (name === reverse[prev]) continue;
      const next = fns[name](state);
      const moved = next.worker.join() !== state.worker.join();
      const pushed = JSON.stringify(next.crates) !== JSON.stringify(state.crates);
      if (moved && !pushed) { moves.push(name); prev = name; state = next; advanced = true; break; }
    }
    if (!advanced) break;
  }
  return moves;
}

// ---------- setup: attached-or-fresh daemon, four sessions, plans, windows ----------

// Spoken lines live only in demo.md (the §1 blockquotes, then the six
// Summation quotes, in order). Read them from there so edits to the
// playbook are what gets spoken — never a second hard-coded copy.
const speeches = [...(await Deno.readTextFile("demo.md")).matchAll(/^> "(.+)"$/gm)].map(m => m[1]);
if (speeches.length !== 8) throw new Error(`expected 8 spoken lines in demo.md (§1 x2 + Summation x6), found ${speeches.length}`);
const [hangOn, opening, ...summation] = speeches;
const narration = createNarration({
  request: fetch,
  warm: async function () {
    const result = await run("speak", ["--voices"]);
    if (result.code !== 0) throw new Error(`speech service unavailable: ${result.stderr}`);
  },
  read: Deno.readFile,
  write: Deno.writeFile,
  cacheBust,
  report: console.log,
  play: platform.playAudio,
  directory: `${Deno.cwd()}/${DEMO_DIR}`,
  baseUrl: `http://127.0.0.1:${Deno.env.get("SPEAK_PORT") ?? "18765"}`,
  voice: Deno.env.get("SPEAK_VOICE"),
});


{
  // Phase 1 (demo.md §0): verify plans/tools and ensure the static
  // server is ready. Start no game, open nothing, speak nothing.
  // Phase 2 follows immediately in the same run: the daemon,
  // sessions, and browser windows launch live in front of the
  // audience.
  const problems = [];
  const probes = { deno: ["--version"], browser: ["--help"], speak: ["--help"] };
  console.log(`pre-flight: levels=${levels.join(",")} daemon=${daemon} pace=${pace.label} speeches=${speeches.length} (demo.md)`);
  for (const [tool, probeArgs] of Object.entries(probes)) {
    let found = true;
    try { await run(tool, probeArgs); } catch { found = false; }
    console.log(`tool ${tool}: ${found ? "found" : "NOT FOUND"}`);
    if (!found) problems.push(`tool not runnable: ${tool}`);
  }
  try {
    const res = await fetch("http://localhost:8080/", { signal: AbortSignal.timeout(2000) });
    console.log(`static server http://localhost:8080/: HTTP ${res.status}`);
    if (!res.ok) problems.push("static server not responding OK (run: deno task serve)");
  } catch {
    try {
      console.log("static server absent; starting it on port 8080");
      await Deno.mkdir(DEMO_DIR, { recursive: true });
      await platform.startServer(DEMO_DIR);
      let ready = false;
      for (let i = 0; i < 25 && !ready; i++) {
        await sleep(200);
        try {
          const res = await fetch("http://localhost:8080/", { signal: AbortSignal.timeout(1000) });
          ready = res.ok;
          await res.body?.cancel();
        } catch { /* server still starting */ }
      }
      if (!ready) throw new Error("server did not become ready; see .work/demo/server logs");
      console.log("static server http://localhost:8080/: ready");
    } catch (err) {
      problems.push(`static server unavailable: ${err.message}`);
    }
  }
  let setupOverrides = {};
  if (solutionsPath) {
    try { setupOverrides = JSON.parse(await Deno.readTextFile(solutionsPath)); }
    catch (err) { failArg(`--solutions "${solutionsPath}" could not be read as JSON (${err.message})`); }
  }
  for (const level of levels) {
    try {
      const moves = await cliSolveMoves(level) ?? setupOverrides[level];
      console.log(`L${level}: plan verified (${moves ? moves.length : 0} moves)`);
      if (!moves) problems.push(`L${level}: no plan from query solve and no --solutions override`);
    } catch (err) {
      console.log(`L${level}: solve query failed (${err.message})`);
      if (!setupOverrides[level]) problems.push(`L${level}: ${err.message}`);
    }
  }
  if (problems.length) {
    for (const p of problems) console.error("PRE-FLIGHT PROBLEM:", p);
    Deno.exit(1);
  }
  console.log("preparing narration audio (no playback)");
  await Deno.mkdir(DEMO_DIR, { recursive: true });
  await narration.prepare(speeches);
  console.log("pre-flight done: plans/tools/server verified; narration ready");
  console.log("no game daemon, sessions, windows, or speeches started during pre-flight");
  console.log("launching now");
}

await Deno.mkdir(DEMO_DIR, { recursive: true });
await speak(hangOn, "hang-on");

let overridePlans = {};
if (solutionsPath) {
  overridePlans = JSON.parse(await Deno.readTextFile(solutionsPath));
  console.log(`override plans loaded from ${solutionsPath}: levels ${Object.keys(overridePlans).join(",")}`);
}

// Close leftover demo tabs for this daemon port, then attach to the
// daemon already running on the chosen demo endpoint if there is one
// (the endpoint is the demo's own, distinct from the static server on
// 8080); only start a fresh daemon when nothing is listening there.
// Attaching also preserves the previous run's left-live take-over
// session until its tab is closed above; new sessions are created
// fresh below either way.
if (platform.supportsTabCleanup) {
  console.log("closing leftover demo tabs for port", port);
  console.log((await browserCmd(["tabs", "close", "--browser", "Vivaldi", "--url", `127.0.0.1%3A${port}`])).split("\n")[0]);
} else {
  console.log("Windows: leaving existing browser windows alone; only solved windows from this run will close");
}
let info = await daemonInspect();
if (info) {
  console.log(`daemon already running on ${daemon} (id ${info.daemonId}, ${info.sessionCount} sessions); attaching`);
} else {
  await platform.startDaemon(port, DEMO_DIR);
  for (let i = 0; i < 25 && !info; i++) { info = await daemonInspect(); if (!info) await sleep(200); }
  if (!info || info.sessionCount !== 0) throw new Error(`fresh daemon on ${daemon} did not come up clean: ${JSON.stringify(info)}`);
  console.log(`daemon fresh on ${daemon} (id ${info.daemonId}, 0 sessions)`);
}

const sessions = [];
for (let slot = 1; slot <= 4; slot++) {
  const level = levels[slot - 1];
  const created = await clientCli(["session", "new", "--level-data", "boxxle", "--from", String(level), "--to", String(level), "--level", String(level)]);
  const cred = { sessionId: created.sessionId, apiKey: created.apiKey, concurrency: created.concurrency, daemon };
  await Deno.writeTextFile(`${DEMO_DIR}/cred${slot}.json`, JSON.stringify(cred));
  sessions.push({ ...cred, level, slot, i: 0, isFinal: slot === 4 });
  console.log(`session ${slot}: L${level} = ${created.sessionId}`);
}
info = await daemonInspect();
console.log(`daemon now holds ${info.sessionCount} sessions`);

for (const s of sessions) {
  let moves = null, source = null;
  try {
    moves = await cliSolveMoves(s.level);
    if (moves) source = "query solve";
  } catch (err) {
    console.log(`L${s.level}: solve query yielded no guaranteed plan (${err.message})`);
  }
  if (!moves && overridePlans[s.level]) { moves = overridePlans[s.level]; source = `--solutions ${solutionsPath}`; }
  if (!moves && !s.isFinal) throw new Error(`L${s.level} has no plan from the solve query and no override; aborting before any move`);
  if (!moves) {
    const snap = await clientCli(["state", "--session-id", s.sessionId, "--api-key", s.apiKey]);
    moves = exploratoryMoves(snap.state.board);
    source = "exploratory (no guaranteed plan)";
    console.log(`L${s.level}: no guaranteed plan; final board will be driven exploratorily (${moves.length} moves)`);
  }
  s.moves = moves;
  s.target = s.isFinal ? Math.max(0, moves.length - 3) : moves.length;
  console.log(`L${s.level}: plan of ${moves.length} moves from ${source}`);
}

const placements = [["0%", "0%"], ["50%", "0%"], ["0%", "50%"], ["50%", "50%"]];
const windows = {};
for (const s of sessions) {
  const [x, y] = placements[s.slot - 1];
  const qs = new URLSearchParams({ backend: "daemon", daemon, sessionId: s.sessionId, apiKey: s.apiKey });
  const receiptText = await browserCmd(["tabs", "open", "--browser", "Vivaldi", "--agent", "--json",
    `http://localhost:8080/?${qs}`, "--x", x, "--y", y, "--width", "50%", "--height", "50%"]);
  let receipt;
  try { receipt = JSON.parse(receiptText.split("\n").pop()); }
  catch { throw new Error(`could not parse placed-open receipt for L${s.level}: ${receiptText.slice(0, 200)}`); }
  await Deno.writeTextFile(`${DEMO_DIR}/win${s.slot}.json`, JSON.stringify(receipt));
  s.windowId = receipt.windowId;
  s.windowState = "open";
  windows[String(s.slot)] = receipt.windowId;
  console.log(`L${s.level} window=${receipt.windowId} rect=${JSON.stringify(receipt.rect)} verified=${receipt.verified}`);
}
await Deno.writeTextFile(`${DEMO_DIR}/windows.json`, JSON.stringify(windows));

// Only this run's sessions must attach: an attached daemon may also hold
// stale sessions from earlier runs whose browser clients are long gone.
const runSessionIds = new Set(sessions.map(s => s.sessionId));
let attached = false;
for (let i = 0; i < 50 && !attached; i++) {
  info = await daemonInspect();
  attached = info?.sessions?.filter(s => runSessionIds.has(s.sessionId)).length === runSessionIds.size
    && [...runSessionIds].every(id => info.sessions.find(s => s.sessionId === id).clients.some(c => c.kind === "browser" && c.status === "connected"));
  if (!attached) await sleep(200);
}
if (!attached) throw new Error("browser windows did not attach to all four sessions");
console.log("all four sessions have a connected browser client");
for (const s of sessions) console.log("focus>", await browserCmd(["focus", "Vivaldi", "--agent", "--window-id", s.windowId]));

await speak(opening, "opening");

// ---------- drive the boards in turn ----------

const [beat1, beat2, beat3, beat4, ending, closing] = summation;
const beats = [beat1, beat2, beat3];

let closedCount = 0;
// Window lifecycle for the pace math: "open" (board still being
// driven) -> "fading" (solved; window still up showing the
// fade/leap/walk-off, but not driven and not counted) -> "closed".
// --fps-per-window multiplies by this count, evaluated per move.
const activeWindows = () => sessions.filter(s => s.windowState === "open" && s.i < s.target).length;
function logPaceNow(after) {
  const n = activeWindows();
  console.log(`pace: ${n} active window(s) ${after} -> ~${Math.round(1000 / moveIntervalMs(n))} moves/sec aggregate (${pace.label})`);
}
async function closeAfterMin10(s) {
  if (s.isFinal || !s.solvedAt || s.windowState !== "fading") throw new Error(`refusing to close unconfirmed or final board L${s.level}`);
  const wait = Math.max(0, 10000 - (Date.now() - s.solvedAt));
  if (wait) { console.log(`holding L${s.level} window ${Math.round(wait / 1000)}s more (10s minimum post-win)`); await sleep(wait); }
  console.log(`CLOSE window L${s.level} (${s.windowId}) orchestrated, >=10s after solve`);
  console.log("close>", await platform.closeWindow(s.windowId, s.sessionId));
  s.windowState = "closed";
  closedCount++;
  logPaceNow(`after closing L${s.level} window`);
  if (closedCount === 3) {
    const last = sessions[3];
    console.log(`RESIZE remaining window L${last.level} (${last.windowId}) full screen`);
    console.log("resize>", await browserCmd(["open", "Vivaldi", "--agent", "--json", "--window-id", last.windowId, "--x", "0%", "--y", "0%", "--width", "100%", "--height", "100%"]));
  }
}

const pendingCloses = [];
function scheduleClose(s) {
  // Capture errors immediately: a timer may finish while narration is playing.
  pendingCloses.push(closeAfterMin10(s).then(() => null, error => error));
}

let solvedCount = 0, beat4Spoken = false, active = true;
while (active) {
  active = false;
  for (const s of sessions) {
    if (s.i >= s.target) continue;
    active = true;
    if (s.isFinal && s.moves.length - s.i === 5 && !beat4Spoken) { beat4Spoken = true; await speak(beat4, "beat4-nearly-done"); }
    const dir = s.moves[s.i];
    const moveStartedAt = Date.now();
    const r = await clientCli(["command", `move ${dir}`, "--session-id", s.sessionId, "--api-key", s.apiKey, "--concurrency", s.concurrency]);
    if (!r?.events?.length) throw new Error(`no-change L${s.level} move ${s.i + 1} ${dir}`);
    s.concurrency = r.concurrency; s.i++;
    console.log(`L${s.level} ${s.i}/${s.moves.length} ${dir}`);
    if (!s.isFinal && s.i === s.moves.length) {
      const st = await clientCli(["query", "status", "--session-id", s.sessionId, "--api-key", s.apiKey]);
      console.log(`L${s.level} status`, JSON.stringify(st));
      if (!st.solved) throw new Error(`L${s.level} not solved`);
      s.solvedAt = Date.now();
      s.windowState = "fading";
      scheduleClose(s);
      await speak(beats[solvedCount++], `solved-${solvedCount}`);
    }
    const nearEnd = s.isFinal && s.moves.length - s.i <= 5;
    await paceSince(moveStartedAt, activeWindows(), nearEnd ? 500 : 0);
  }
}
const closeResults = await Promise.all(pendingCloses);
const closeError = closeResults.find(result => result !== null);
if (closeError) throw closeError;
console.log("all solved windows closed + resized in flow; closedCount=", closedCount);

const s4 = sessions[3];
const st4 = await clientCli(["query", "status", "--session-id", s4.sessionId, "--api-key", s4.apiKey]);
console.log(`L${s4.level} stopped short:`, JSON.stringify(st4), s4.i, "of", s4.moves.length);
if (st4.solved) throw new Error("final level solved — script violation");
await speak(ending, "ending-undo");
// Undo must visibly reverse crate pushes, not just rewind walking:
// undoing only worker steps looks like nothing happened (demo.md §4).
// So undo at least eight moves, and keep going until the crates are
// back at different cells than where the board stopped.
const cratesKey = crates => JSON.stringify([...crates].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
const stoppedCrates = cratesKey((await clientCli(["state", "--session-id", s4.sessionId, "--api-key", s4.apiKey])).state.board.crates);
let undos = 0;
for (;;) {
  const undoStartedAt = Date.now();
  const r = await clientCli(["command", "undo", "--session-id", s4.sessionId, "--api-key", s4.apiKey, "--concurrency", s4.concurrency]);
  if (!r?.state) { console.log("undo exhausted at", undos, "pushReversed=", undos > 0); break; }
  s4.concurrency = r.concurrency; undos++;
  const pushReversed = cratesKey(r.state.board.crates) !== stoppedCrates;
  if (undos >= 8 && pushReversed) { console.log(`undo several complete: ${undos}, moves=${r.state.moves}, pushReversed=${pushReversed}`); break; }
  if (undos > 300) throw new Error("undo exceeded");
  await paceSince(undoStartedAt, 1);
}
const snap4 = await clientCli(["state", "--session-id", s4.sessionId, "--api-key", s4.apiKey]);
s4.concurrency = snap4.concurrency;
console.log(`L${s4.level} after undo moves=`, snap4.state.moves);
await speak(closing, "close");
console.log("DEMO DONE levels=", levels.join(","), "pace=", pace.label, "solved=", solvedCount, "undos=", undos, "closed=", closedCount);
for (const s of sessions) {
  await Deno.writeTextFile(`${DEMO_DIR}/cred${s.slot}.json`, JSON.stringify({ sessionId: s.sessionId, apiKey: s.apiKey, concurrency: s.concurrency, daemon }));
}
// Stop speech only. The game daemon stays alive so the closing line is
// true: the final board is still playable from its browser window
// (keys submit commands to the daemon-backed session). Stopping the
// daemon here would discard the in-memory session mid-takeover.
const speechStopped = await run("speak", ["--daemon-stop"]);
if (speechStopped.code !== 0) throw new Error(`speech daemon shutdown failed: ${speechStopped.stderr}`);
console.log("speech daemon shutdown requested; web server and game daemon left running");
console.log(`final L${s4.level} window left open; session left live for takeover (stop the game daemon with bin/daemon-admin stop when done)`);
