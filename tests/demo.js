// Demo: Four Boards, One Daemon, Driven by an Agent (see demo.md).
//
// One command, from the repository root:
//
//   deno run --allow-read --allow-write --allow-run --allow-net \
//     tests/demo.js [--levels 1,2,3,4] [--daemon http://127.0.0.1:4327] \
//     [--solutions <path>] [--heap-mb 12288] [--solve-timeout-ms 300000] \
//     [--setup-only]
//
// --setup-only stops after the daemon, sessions, plans, and windows
// are up and verified: no opening speeches, no moves. It is the
// preparation half of the pre-flight ritual in demo.md section 0.
//
// --levels lists the four board levels in slot order (default 1,2,3,4;
// e.g. --levels 1,2,3,6). The first three boards are solved, each with
// one spoken summation beat; the fourth is stopped three moves short,
// shown undo, and left live in its full-screen window. Exactly four
// levels are required.
//
// The script does the whole setup itself: it speaks the opening line,
// closes leftover demo tabs for the chosen daemon port, stops any
// daemon already on that port, starts a fresh daemon, creates the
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
//   bin/sokoban init <n> --file ./level-data/boxxle.sok |
//     bin/sokoban command load | bin/sokoban query solve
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

const dec = new TextDecoder();
const enc = new TextEncoder();
const sleep = ms => new Promise(r => setTimeout(r, ms));

const args = Deno.args;
function argValue(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
}
if (args.includes("--help") || args.includes("-h")) {
  console.log("Usage: tests/demo.js [--levels 1,2,3,4] [--daemon <url>] [--solutions <path>] [--heap-mb <mb>] [--solve-timeout-ms <ms>] [--setup-only]");
  Deno.exit(0);
}
const levelsArg = argValue("--levels") ?? "1,2,3,4";
const levels = levelsArg.split(",").map(part => Number(part.trim()));
if (levels.length !== 4 || levels.some(n => !Number.isInteger(n) || n < 1)) {
  console.error(`--levels must list exactly four positive level numbers, got "${levelsArg}"`);
  Deno.exit(2);
}
const daemon = argValue("--daemon") ?? "http://127.0.0.1:4327";
const daemonUrl = new URL(daemon);
const port = daemonUrl.port || "4327";
const solutionsPath = argValue("--solutions");
const heapMb = argValue("--heap-mb") ?? "12288";
const solveTimeoutMs = Number(argValue("--solve-timeout-ms") ?? 300000);
const setupOnly = args.includes("--setup-only");
const DEMO_DIR = ".work/demo";

// ---------- process helpers ----------

async function run(command, cmdArgs, input = null, timeoutMs = 0) {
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
  await run("speak", [text]).catch(e => console.log("speak failed", e.message));
}

async function browserCmd(cmdArgs) {
  const r = await run("browser", cmdArgs);
  return (r.stdout + r.stderr).trim();
}

async function daemonInspect() {
  const r = await run("bin/daemon-admin", ["--agent", "inspect", "--daemon", daemon]);
  return r.code === 0 ? JSON.parse(r.stdout) : null;
}

async function clientCli(cmdArgs) {
  const r = await run("bin/client-cli", ["--agent", "--daemon", daemon, ...cmdArgs]);
  if (r.code !== 0) throw new Error(`client-cli ${cmdArgs.join(" ")} rc=${r.code} ${(r.stderr || r.stdout).trim()}`);
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
}

// ---------- plans, via the CLI solve query ----------

async function cliSolveMoves(level) {
  const t0 = Date.now();
  const init = await run("bin/sokoban", ["--agent", "init", String(level), "--file", "./level-data/boxxle.sok"]);
  if (init.code !== 0) throw new Error(`init ${level}: ${init.stderr.trim()}`);
  const load = await run("bin/sokoban", ["--agent", "command", "load"], init.stdout);
  if (load.code !== 0) throw new Error(`load ${level}: ${load.stderr.trim()}`);
  const solve = await run("deno", [
    "run", "--allow-read", "--allow-net", `--v8-flags=--max-old-space-size=${heapMb}`,
    "bin/sokoban.js", "--agent", "query", "solve",
  ], load.stdout, solveTimeoutMs);
  if (solve.timedOut) throw new Error(`solve query ${level} timed out after ${solveTimeoutMs}ms`);
  if (solve.code !== 0) throw new Error(`solve query ${level} exited ${solve.code}: ${solve.stderr.trim().split("\n")[0] ?? ""}`);
  const plan = JSON.parse(solve.stdout);
  console.log(`L${level}: query solve solved=${plan.solved} steps=${plan.steps ?? 0} explored=${plan.explored ?? "?"} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (!plan.solved) return null;
  return plan.moves.map(m => typeof m === "string" ? m : m.details?.direction ?? m.direction);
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

// ---------- setup: fresh daemon, four sessions, plans, windows ----------

await Deno.mkdir(DEMO_DIR, { recursive: true });
if (!setupOnly) await speak("Hang on a second while I get things ready…", "hang-on");

let overridePlans = {};
if (solutionsPath) {
  overridePlans = JSON.parse(await Deno.readTextFile(solutionsPath));
  console.log(`override plans loaded from ${solutionsPath}: levels ${Object.keys(overridePlans).join(",")}`);
}

// Close leftover demo tabs for this daemon port, then freshen the daemon.
console.log("closing leftover demo tabs for port", port);
console.log((await browserCmd(["tabs", "close", "--browser", "Vivaldi", "--url", `127.0.0.1%3A${port}`])).split("\n")[0]);
if (await daemonInspect()) {
  const stop = await run("bin/daemon-admin", ["--agent", "stop", "--daemon", daemon]);
  console.log("stopped existing daemon on", daemon, "rc=", stop.code);
  for (let i = 0; i < 25 && await daemonInspect(); i++) await sleep(200);
}
await run("/bin/sh", ["-c", `nohup ./bin/sokoban-daemon --agent --host 127.0.0.1 --port ${port} > ${DEMO_DIR}/daemon.log 2>&1 & echo $! > ${DEMO_DIR}/daemon.pid`]);
let info = null;
for (let i = 0; i < 25 && !info; i++) { info = await daemonInspect(); if (!info) await sleep(200); }
if (!info || info.sessionCount !== 0) throw new Error(`fresh daemon on ${daemon} did not come up clean: ${JSON.stringify(info)}`);
console.log(`daemon fresh on ${daemon} (id ${info.daemonId}, 0 sessions)`);

const sessions = [];
for (let slot = 1; slot <= 4; slot++) {
  const level = levels[slot - 1];
  const created = await clientCli(["--new", "--file", "./level-data/boxxle.sok", "--from", String(level), "--to", String(level), "--level", String(level)]);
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
    const snap = await clientCli(["--session", s.sessionId, "--api-key", s.apiKey, "--snapshot"]);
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
  windows[String(s.slot)] = receipt.windowId;
  console.log(`L${s.level} window=${receipt.windowId} rect=${JSON.stringify(receipt.rect)} verified=${receipt.verified}`);
}
await Deno.writeTextFile(`${DEMO_DIR}/windows.json`, JSON.stringify(windows));

let attached = false;
for (let i = 0; i < 50 && !attached; i++) {
  info = await daemonInspect();
  attached = info?.sessions?.every(s => s.clients.some(c => c.kind === "browser" && c.status === "connected"));
  if (!attached) await sleep(200);
}
if (!attached) throw new Error("browser windows did not attach to all four sessions");
console.log("all four sessions have a connected browser client");
for (const s of sessions) console.log("focus>", await browserCmd(["focus", "Vivaldi", "--agent", "--window-id", s.windowId]));

if (setupOnly) {
  console.log(`SETUP ONLY done: levels=${levels.join(",")} daemon=${daemon} windows=${sessions.map(s => `L${s.level}:${s.windowId}`).join(" ")}`);
  console.log("no speeches spoken, no moves made; daemon and windows left ready");
  Deno.exit(0);
}
await speak("Four windows, four running games — same daemon, four separate sessions. I'll move them in turn, from out here.", "opening");

// ---------- drive the boards in turn ----------

const beats = [
`Underneath all four windows sits one small piece of logic that knows Sokoban — how crates push, what a wall is, when a board is done. It has no screen, no keyboard, and no network. It just takes a board and a move, and answers with the new board. That is the functional core. And notice: Sokoban is only the example — a small game, easy to show you. The idea to take home is not the game. It is this shape underneath it.`,
`Because that core is headless, a surrounding shell can hold it as a live, running game — remembering the board, applying moves in order, and announcing what changed. The daemon is just a host for several of those live games at once, one per session. Nothing about the rules had to be rewritten to run four of them side by side. Scale that up and it becomes an enterprise-grade app — more rules, more users, many more sessions — but the shape is identical: a headless core, a live shell around it, and interfaces attached at the edges.`,
`And because the running game announces its changes instead of owning a screen, any interface can attach to it. Your browser window is one: it watches the announcements and draws the tiles you recognize. Out here, I am another: I send one move at a time and read back plain structured answers. Same game, two very different seats. And that clean split is what makes agentic operations sane: the agent is not impersonating a person at the keyboard, and it is not reaching inside the human's program. It has its own proper surface, issuing the same commands, getting the same answers, leaving the same track. That clean separation of concerns is the real prize.`];
const beat4 = `That is the whole idea — and Sokoban was small on purpose, just to make it easy to present. Build the logic once, as a headless core wrapped in a small shell, and then let everyone connect the way that suits them. You get the familiar picture, with arrows under your fingers. An agent gets the precise, machine-readable surface it prefers. The agent is not reaching into the human's game from outside — it is playing in the same running session, in plain sight.`;
const ending = `I was just about to solve this board, but stopped. This is to show you a feature that the architecture gives us: undo. It was there for the taking. Free. No extra effort required. Watch as I undo several moves.`;
const closing = `And that is the demonstration. The final board is still live, playable — it's yours to finish if you like.`;

let closedCount = 0;
async function closeAfterMin10(s) {
  const wait = Math.max(0, 10000 - (Date.now() - s.solvedAt));
  if (wait) { console.log(`holding L${s.level} window ${Math.round(wait / 1000)}s more (10s minimum post-win)`); await sleep(wait); }
  console.log(`CLOSE window L${s.level} (${s.windowId}) orchestrated, >=10s after solve`);
  console.log("close>", await browserCmd(["tabs", "close", "--browser", "Vivaldi", "--window-id", s.windowId, "--url", s.sessionId]));
  closedCount++;
  if (closedCount === 3) {
    const last = sessions[3];
    console.log(`RESIZE remaining window L${last.level} (${last.windowId}) full screen`);
    console.log("resize>", await browserCmd(["open", "Vivaldi", "--agent", "--json", "--window-id", last.windowId, "--x", "0%", "--y", "0%", "--width", "100%", "--height", "100%"]));
  }
}

let solvedCount = 0, beat4Spoken = false, active = true;
while (active) {
  active = false;
  for (const s of sessions) {
    if (s.i >= s.target) continue;
    active = true;
    if (s.isFinal && s.moves.length - s.i === 5 && !beat4Spoken) { beat4Spoken = true; await speak(beat4, "beat4-nearly-done"); }
    const dir = s.moves[s.i];
    const r = await clientCli(["--session", s.sessionId, "--api-key", s.apiKey, "--move", dir, "--concurrency", s.concurrency]);
    if (!r?.events?.length) throw new Error(`no-change L${s.level} move ${s.i + 1} ${dir}`);
    s.concurrency = r.concurrency; s.i++;
    console.log(`L${s.level} ${s.i}/${s.moves.length} ${dir}`);
    if (!s.isFinal && s.i === s.moves.length) {
      const st = await clientCli(["--session", s.sessionId, "--api-key", s.apiKey, "--status"]);
      console.log(`L${s.level} status`, JSON.stringify(st));
      if (!st.solved) throw new Error(`L${s.level} not solved`);
      s.solvedAt = Date.now();
      await speak(beats[solvedCount++], `solved-${solvedCount}`);
      await closeAfterMin10(s);
    }
    await sleep(s.isFinal && s.moves.length - s.i <= 5 ? 500 : 120);
  }
}
console.log("all solved windows closed + resized in flow; closedCount=", closedCount);

const s4 = sessions[3];
const st4 = await clientCli(["--session", s4.sessionId, "--api-key", s4.apiKey, "--status"]);
console.log(`L${s4.level} stopped short:`, JSON.stringify(st4), s4.i, "of", s4.moves.length);
if (st4.solved) throw new Error("final level solved — script violation");
await speak(ending, "ending-undo");
let undos = 0;
for (;;) {
  const r = await clientCli(["--session", s4.sessionId, "--api-key", s4.apiKey, "--undo", "--concurrency", s4.concurrency]);
  if (!r?.state) { console.log("undo exhausted at", undos); break; }
  s4.concurrency = r.concurrency; undos++;
  if (undos >= 8) { console.log(`undo several complete: ${undos}, moves=${r.state.moves}`); break; }
  if (undos > 300) throw new Error("undo exceeded");
  await sleep(150);
}
const snap4 = await clientCli(["--session", s4.sessionId, "--api-key", s4.apiKey, "--snapshot"]);
s4.concurrency = snap4.concurrency;
console.log(`L${s4.level} after undo moves=`, snap4.state.moves);
await speak(closing, "close");
console.log("DEMO DONE levels=", levels.join(","), "solved=", solvedCount, "undos=", undos, "closed=", closedCount);
for (const s of sessions) {
  await Deno.writeTextFile(`${DEMO_DIR}/cred${s.slot}.json`, JSON.stringify({ sessionId: s.sessionId, apiKey: s.apiKey, concurrency: s.concurrency, daemon }));
}
console.log(`daemon left running on ${daemon}; final L${s4.level} window left up and playable`);
