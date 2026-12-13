// Demo: Four Boards, One Daemon, Driven by an Agent (see demo.md).
//
// One command, from the repository root:
//
//   deno run --allow-read --allow-write --allow-run --allow-net \
//     tests/demo.js [--levels 1,2,3,4] [--daemon http://127.0.0.1:4327] \
//     [--solutions <path>] [--heap-mb 12288] [--solve-timeout-ms 300000] \
//     [--setup-only]
//
// --setup-only is the read-only half of the pre-flight ritual in
// demo.md section 0: the agent reads the script and verifies plans,
// tools, and the static server, then stops. It starts no daemon,
// creates no sessions, and opens no windows — launching the four
// browser windows is part of the live presentation, after the go,
// so the audience watches the agent handle the browsers. A full run
// (no --setup-only) performs that launch in view of the audience.
//
// --levels lists the four board levels in slot order (default 1,2,3,4;
// e.g. --levels 1,2,3,6). The first three boards are solved, each with
// one spoken summation beat; the fourth is stopped three moves short,
// shown undo, and left live in its full-screen window. Exactly four
// levels are required.
//
// A full run does the whole setup itself, live: it speaks the
// hang-on line,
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

// Spoken lines live only in demo.md (the §1 blockquotes, then the six
// Summation quotes, in order). Read them from there so edits to the
// playbook are what gets spoken — never a second hard-coded copy.
const speeches = [...(await Deno.readTextFile("demo.md")).matchAll(/^> "(.+)"$/gm)].map(m => m[1]);
if (speeches.length !== 8) throw new Error(`expected 8 spoken lines in demo.md (§1 x2 + Summation x6), found ${speeches.length}`);
const [hangOn, opening, ...summation] = speeches;

if (setupOnly) {
  // Read-only pre-flight (demo.md §0): understand the script, verify
  // the cached plans and tools, start nothing, open nothing, speak
  // nothing. The daemon, sessions, and browser windows are launched
  // later, live in front of the audience, by a full run.
  const problems = [];
  const probes = { deno: ["--version"], browser: ["--help"], speak: ["--help"] };
  console.log(`pre-flight (read-only): levels=${levels.join(",")} daemon=${daemon} speeches=${speeches.length} (demo.md)`);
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
    problems.push("static server unreachable at http://localhost:8080/ (run: deno task serve)");
  }
  let setupOverrides = {};
  if (solutionsPath) setupOverrides = JSON.parse(await Deno.readTextFile(solutionsPath));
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
  console.log("SETUP ONLY done: script read, plans/tools/server verified");
  console.log("nothing started, no sessions created, no windows opened, no speeches spoken");
  Deno.exit(0);
}

await Deno.mkdir(DEMO_DIR, { recursive: true });
await speak(hangOn, "hang-on");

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

await speak(opening, "opening");

// ---------- drive the boards in turn ----------

const [beat1, beat2, beat3, beat4, ending, closing] = summation;
const beats = [beat1, beat2, beat3];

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
// Undo must visibly reverse crate pushes, not just rewind walking:
// undoing only worker steps looks like nothing happened (demo.md §4).
// So undo at least eight moves, and keep going until the crates are
// back at different cells than where the board stopped.
const cratesKey = crates => JSON.stringify([...crates].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
const stoppedCrates = cratesKey((await clientCli(["--session", s4.sessionId, "--api-key", s4.apiKey, "--snapshot"])).state.board.crates);
let undos = 0;
for (;;) {
  const r = await clientCli(["--session", s4.sessionId, "--api-key", s4.apiKey, "--undo", "--concurrency", s4.concurrency]);
  if (!r?.state) { console.log("undo exhausted at", undos, "pushReversed=", undos > 0); break; }
  s4.concurrency = r.concurrency; undos++;
  const pushReversed = cratesKey(r.state.board.crates) !== stoppedCrates;
  if (undos >= 8 && pushReversed) { console.log(`undo several complete: ${undos}, moves=${r.state.moves}, pushReversed=${pushReversed}`); break; }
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
