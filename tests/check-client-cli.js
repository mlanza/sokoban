import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { connect, configFromSearch } from "../libs/sokoban/main/client-selection.js";
import { moves } from "../libs/sokoban/core.js";

const dec = new TextDecoder();

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function waitFor(condition, message) {
  for (let i = 0; i < 200; i++) {
    if (condition()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error(message);
}

function clientWrapper(args) {
  return Deno.build.os === "windows"
    ? new Deno.Command("cmd", { args: ["/c", "bin\\client-cli.cmd", ...args], stdout: "piped", stderr: "piped" })
    : new Deno.Command("bin/client-cli", { args, stdout: "piped", stderr: "piped" });
}

function clientCommand(port, args = ["session", "new"]) {
  const baseArgs = ["--agent", "--host", "127.0.0.1", "--port", String(port), ...args];
  return Deno.build.os === "windows"
    ? new Deno.Command("cmd", { args: ["/c", "bin\\client-cli.cmd", ...baseArgs], stdout: "piped", stderr: "piped" })
    : new Deno.Command("bin/client-cli", { args: baseArgs, stdout: "piped", stderr: "piped" });
}

async function runAdmin(operation, endpoint, extra = []) {
  const args = ["--agent", operation, "--endpoint", endpoint, ...extra];
  const command = Deno.build.os === "windows"
    ? new Deno.Command("cmd", { args: ["/c", "bin\\daemon-admin.cmd", ...args], stdout: "piped", stderr: "piped" })
    : new Deno.Command("bin/daemon-admin", { args, stdout: "piped", stderr: "piped" });
  const start = performance.now();
  const output = await command.output();
  return { ...output, elapsed: performance.now() - start };
}

async function runClient(port, args) {
  const child = clientCommand(port, args).spawn();
  const start = performance.now();
  const timer = setTimeout(() => child.kill(), 2000);
  try {
    const output = await child.output();
    return {
      code: output.code,
      stdout: dec.decode(output.stdout),
      stderr: dec.decode(output.stderr),
      elapsed: performance.now() - start,
    };
  } finally {
    clearTimeout(timer);
  }
}

for (const [name, args, expected] of [
  ["client-cli", ["--agent", "--help"], "session"],
  ["sokoban-daemon", ["--agent", "--help"], "health metadata"],
  ["daemon-admin", ["--agent", "--help"], "inspect"],
  ["daemon-admin", ["--agent", "inspect", "--help"], "retained session summaries"],
  ["daemon-admin", ["--agent", "stop", "--help"], "entire daemon"],
]) {
  const command = Deno.build.os === "windows"
    ? new Deno.Command("cmd", { args: ["/c", `bin\\${name}.cmd`, ...args], stdout: "piped", stderr: "piped" })
    : new Deno.Command(`bin/${name}`, { args, stdout: "piped", stderr: "piped" });
  const output = await command.output();
  assert(output.code === 0, `${name} help failed: ${dec.decode(output.stderr)}`);
  assert(dec.decode(output.stdout).toLowerCase().includes(expected.toLowerCase()), `${name} help must explain ${expected}.`);
}
console.log("PASS: all wrapper root/subcommand help works with --agent");

{
  const bogus = await clientWrapper(["--agent", "--bogus"]).output();
  const diagnostic = JSON.parse(dec.decode(bogus.stderr));
  assert(bogus.code === 1 && bogus.stdout.length === 0, "client-cli parser failure must leave stdout clean and exit 1.");
  assert(diagnostic.status === 400 && diagnostic.code === "invalid-arguments" && /--bogus/.test(diagnostic.message), "client-cli parser failure must be a JSON diagnostic.");
  const queryHelp = await clientWrapper(["--agent", "query", "--help"]).output();
  assert(queryHelp.code === 0 && dec.decode(queryHelp.stdout).replaceAll(/\x1B\[[0-9;]*m/g, "").includes("query <operation>"), "client-cli query --help must show subcommand help despite the required argument.");
}
console.log("PASS: client-cli parser errors are JSON diagnostics; subcommand --help needs no argument");

// Choose a free local port rather than assuming a fixed demo port is unused.
const listener = Deno.listen({ hostname: "127.0.0.1", port: 0 });
const port = listener.addr.port;
listener.close();
let daemonPid = null;
let checkFailed = false;
try {
  const created = await runClient(port, ["session", "new"]);
  const pidMatch = created.stderr.match(/Started local daemon pid (\d+) at/);
  daemonPid = pidMatch == null ? null : Number(pidMatch[1]);
  assert(created.code === 0, `Expected new-session client CLI to succeed: ${created.stderr}`);
  assert(created.elapsed < 2000, `Cold client took ${created.elapsed.toFixed(0)}ms; expected under two seconds including the 750ms absent-endpoint probe.`);
  assert(daemonPid != null, "Expected a spawned daemon pid.");
  const first = JSON.parse(created.stdout);
  assert(first.endpoint === `http://127.0.0.1:${port}`, "Expected configured endpoint.");
  assert(typeof first.sessionId === "string" && typeof first.clientId === "string" && typeof first.apiKey === "string", "Expected daemon, session, and client identity tokens.");
  assert(first.kind === "cli" && first.mode === "intermittent", "Expected the CLI client model in the session response.");

  const collections = await runClient(port, ["query", "level-data"]);
  assert(collections.code === 0, `Collection discovery failed: ${collections.stderr}`);
  const names = JSON.parse(collections.stdout);
  assert(names.includes("boxxle") && names.includes("handmade") && names.every(name => !name.includes(".sok")), "Discovery returns collection names without credentials.");

  const joined = await runClient(port, ["session", "join", "--session-id", first.sessionId, "--api-key", first.apiKey]);
  assert(joined.code === 0, `Expected retained-identity join to succeed: ${joined.stderr}`);
  assert(joined.elapsed < 1000, "Expected retained-identity client to exit in under one second.");
  assert(!joined.stderr.includes("Started local daemon"), "Join must not spawn another daemon.");
  const second = JSON.parse(joined.stdout);
  assert(second.sessionId === first.sessionId, "The daemon must retain the opened session.");
  assert(second.daemonId === first.daemonId, "The daemon identity must stay stable across invocations.");
  assert(second.clientId === first.clientId, "Retained api-key joins must reuse the same client identity.");
  assert(second.apiKey === first.apiKey, "Retained api-key joins must preserve the same apiKey.");
  assert(second.kind === "cli" && second.mode === "intermittent", "Expected the join response to preserve the client model.");

  const otherOutput = await runClient(port, ["session", "new", "--level-data", "handmade"]);
  assert(otherOutput.code === 0, `Second shell creation failed: ${otherOutput.stderr}`);
  const other = JSON.parse(otherOutput.stdout);
  assert(other.sessionId !== first.sessionId, "Daemon must host multiple sessions.");
  let current = first;
  for (let step = 0; step < 2; step++) {
    const command = moves(current.state.board).find(command => command.type === "move");
    const moved = await runClient(port, ["command", `move ${command.details.directions[0]}`, "--session-id", first.sessionId, "--api-key", first.apiKey,
      "--concurrency", current.concurrency]);
    assert(moved.code === 0, `Move failed: ${moved.stderr}`);
    const events = JSON.parse(moved.stdout);
    assert(events.events.length === 1 && !events.state, "Move must return shell events, not a snapshot.");
    const snapshot = await runClient(port, ["state", "--session-id", first.sessionId, "--api-key", first.apiKey]);
    assert(snapshot.code === 0, `Snapshot failed: ${snapshot.stderr}`);
    const next = JSON.parse(snapshot.stdout);
    assert(next.concurrency === events.concurrency && next.concurrency !== current.concurrency, "Board token must advance.");
    const stale = await runClient(port, ["command", `move ${command.details.directions[0]}`, "--session-id", first.sessionId, "--api-key", first.apiKey,
      "--concurrency", current.concurrency]);
    assert(stale.code === 1 && JSON.parse(stale.stderr).code === "concurrency-mismatch", "Stale command must return JSON failure.");
    assert(JSON.stringify(JSON.parse(stale.stdout).state) === JSON.stringify(next.state), "Failure must return unchanged current state.");
    current = next;
  }
  const untouched = await runClient(port, ["state", "--session-id", other.sessionId, "--api-key", other.apiKey]);
  assert(untouched.code === 0 && JSON.stringify(JSON.parse(untouched.stdout).state) === JSON.stringify(other.state), "The second shell must remain unchanged.");
  const badKey = await runClient(port, ["session", "join", "--session-id", first.sessionId, "--api-key", other.apiKey]);
  assert(badKey.code === 1 && badKey.stdout === "" && JSON.parse(badKey.stderr).code === "invalid-api-key", "Wrong-session key must fail without creating a client.");
  console.log("PASS: two independent shells; two moves and snapshots; stale command and wrong-session key rejected");

  const admin = await runAdmin("inspect", first.endpoint);
  const elapsed = admin.elapsed;
  assert(admin.code === 0, `Admin inspection failed: ${dec.decode(admin.stderr)}`);
  assert(elapsed < 1000, "Admin must exit within one second.");
  const inspected = JSON.parse(dec.decode(admin.stdout));
  assert(inspected.sessionCount === 2, "Admin inspect must report both retained shells.");
  assert(inspected.sessions.length === 2 && inspected.sessions[0].sessionId === first.sessionId, "Admin inspect must list both open sessions.");
  assert(inspected.sessions[0].clientCount === 1, "Admin inspect must show a single retained client identity.");
  assert(inspected.sessions[0].clients.every(client => client.kind === "cli" && client.mode === "intermittent"), "Admin inspect must show the intermittent CLI model.");
  const fullAtom = await runAdmin("inspect", first.endpoint, ["--atom"]);
  assert(fullAtom.code === 0 && JSON.parse(dec.decode(fullAtom.stdout)).sessions[0].atom.levels.length > 0, "Admin --atom must reveal real world levels.");
  const compactAtom = await runAdmin("inspect", first.endpoint, ["--atom", "--compact"]);
  assert(compactAtom.code === 0 && !dec.decode(compactAtom.stdout).includes('"levels":'), "Admin --compact must omit all level collections.");
  assert(JSON.stringify(JSON.parse(dec.decode(compactAtom.stdout)).sessions[0].atom.board) === JSON.stringify(current.state.board), "Admin atom must agree with the actual moved shell.");
  const afterInspection = await runClient(port, ["state", "--session-id", first.sessionId, "--api-key", first.apiKey]);
  assert(JSON.stringify(JSON.parse(afterInspection.stdout)) === JSON.stringify(current), "Admin compaction must leave the shell and its events unchanged.");
  console.log("PASS: admin --atom / --compact expose shell state without mutating it");

  const sourced = await runClient(port, ["session", "new", "--level-data", "boxxle", "--from", "2", "--to", "3", "--level", "3"]);
  assert(sourced.code === 0, `Source-selected session failed: ${sourced.stderr}`);
  const sourcedData = JSON.parse(sourced.stdout);
  assert(sourcedData.state.level === 2 && sourcedData.state.from === 2 && sourcedData.state.to === 3, "Wrapper --from/--to/--level must select the requested window and starting level.");
  const sourcedClose = await runClient(port, ["close", "--soft", "--session-id", sourcedData.sessionId, "--api-key", sourcedData.apiKey]);
  assert(sourcedClose.code === 0 && sourcedClose.stdout === "" && sourcedClose.stderr === "", "Soft close of a lone client must be silent success.");
  const sourcedGhost = await runClient(port, ["state", "--session-id", sourcedData.sessionId, "--api-key", sourcedData.apiKey]);
  assert(sourcedGhost.code === 1 && JSON.parse(sourcedGhost.stderr).code === "invalid-api-key", "Closed session keys must be invalid.");

  const pinged = await runClient(port, ["ping", "--session-id", first.sessionId, "--api-key", first.apiKey]);
  assert(pinged.code === 0 && pinged.stdout === "" && pinged.stderr === "", "Ping must be silent success.");
  const undone = await runClient(port, ["command", "undo", "--session-id", first.sessionId, "--api-key", first.apiKey, "--concurrency", current.concurrency]);
  assert(undone.code === 0, `Undo failed: ${undone.stderr}`);
  const undoneData = JSON.parse(undone.stdout);
  assert(JSON.stringify(undoneData.state.board) !== JSON.stringify(current.state.board), "Undo must move the board back.");
  const afterUndo = await runClient(port, ["state", "--session-id", first.sessionId, "--api-key", first.apiKey]);
  assert(JSON.stringify(JSON.parse(afterUndo.stdout)) === JSON.stringify(undoneData), "Undo snapshot must match the shell snapshot.");
  const redone = await runClient(port, ["command", "redo", "--session-id", first.sessionId, "--api-key", first.apiKey, "--concurrency", undoneData.concurrency]);
  assert(redone.code === 0 && JSON.stringify(JSON.parse(redone.stdout).state.board) === JSON.stringify(current.state.board), "Redo must restore the moved board.");
  console.log("PASS: source selection, silent ping, and undo/redo snapshots agree with the shell");

  const browser = await connect(configFromSearch(`?daemon=${first.endpoint}&sessionId=${first.sessionId}&apiKey=${first.apiKey}`));
  assert(browser.backend === "daemon" && browser.capabilities.includes("move"), "Browser adapter must attach as a writable daemon client.");
  assert(JSON.stringify(_.deref(browser).board) === JSON.stringify(current.state.board), "Browser mirror must start at the existing session snapshot.");
  const cliMove = moves(current.state.board).find(command => command.type === "move");
  const cliMoved = await runClient(port, ["command", `move ${cliMove.details.directions[0]}`, "--session-id", first.sessionId, "--api-key", first.apiKey, "--concurrency", current.concurrency]);
  assert(cliMoved.code === 0, `CLI move for browser proof failed: ${cliMoved.stderr}`);
  const cliEvents = JSON.parse(cliMoved.stdout);
  await waitFor(() => JSON.stringify(_.deref(browser).events.at(-1)) === JSON.stringify(cliEvents.events[0]), "Browser mirror did not receive the CLI move over SSE.");
  const browserMove = moves(_.deref(browser).board).find(command => command.type === "move");
  await $.dispatch(browser, browserMove);
  const afterBrowserMove = await runClient(port, ["state", "--session-id", first.sessionId, "--api-key", first.apiKey]);
  assert(afterBrowserMove.code === 0, `Snapshot after browser move failed: ${afterBrowserMove.stderr}`);
  assert(JSON.stringify(JSON.parse(afterBrowserMove.stdout).state.board) === JSON.stringify(_.deref(browser).board), "Browser write must land in the daemon shell.");
  const atomView = await runAdmin("inspect", first.endpoint, ["--atom"]);
  assert(atomView.code === 0, `Admin atom inspection after browser move failed: ${dec.decode(atomView.stderr)}`);
  const atomSession = JSON.parse(dec.decode(atomView.stdout)).sessions.find(session => session.sessionId === first.sessionId);
  assert(JSON.stringify(atomSession.atom.board) === JSON.stringify(_.deref(browser).board), "Admin atom must agree with the browser-moved board.");
  const untouchedAgain = await runClient(port, ["state", "--session-id", other.sessionId, "--api-key", other.apiKey]);
  assert(untouchedAgain.code === 0 && JSON.stringify(JSON.parse(untouchedAgain.stdout).state) === JSON.stringify(other.state), "Browser activity must not disturb the other session.");
  await browser.close();
  console.log("PASS: browser adapter mirrors CLI moves over SSE and its own writes reach the daemon; other session unchanged");

  const extra = await runClient(port, ["session", "join", "--session-id", first.sessionId]);
  assert(extra.code === 0, `Extra join failed: ${extra.stderr}`);
  const extraData = JSON.parse(extra.stdout);
  const blockedClose = await runClient(port, ["close", "--soft", "--session-id", first.sessionId, "--api-key", first.apiKey]);
  assert(blockedClose.code === 1 && JSON.parse(blockedClose.stderr).code === "session-in-use", "Soft close must be blocked by the extra attached client.");
  assert(JSON.parse(blockedClose.stdout).clients.length === 1 && JSON.parse(blockedClose.stdout).clients[0].clientId === extraData.clientId, "Blocked close must list the blocking client.");
  const extraDisc = await runClient(port, ["disconnect", "--session-id", first.sessionId, "--api-key", extraData.apiKey]);
  assert(extraDisc.code === 0 && extraDisc.stdout === "" && extraDisc.stderr === "", "Disconnect must be silent success.");
  const extraGhost = await runClient(port, ["state", "--session-id", first.sessionId, "--api-key", extraData.apiKey]);
  assert(extraGhost.code === 1 && JSON.parse(extraGhost.stderr).code === "invalid-api-key", "Disconnected key must be invalid.");
  const firstClose = await runClient(port, ["close", "--soft", "--session-id", first.sessionId, "--api-key", first.apiKey]);
  assert(firstClose.code === 0 && firstClose.stdout === "", "Soft close must succeed after the blocker disconnects.");
  console.log("PASS: blocked soft close lists blockers; disconnect unblocks; close is silent");
  console.log(`PASS: client new ${created.elapsed.toFixed(0)}ms; retained-identity join ${joined.elapsed.toFixed(0)}ms; admin inspect ${elapsed.toFixed(0)}ms; same daemonId ${first.daemonId}`);
} catch (error) {
  checkFailed = true;
  throw error;
} finally {
  if (daemonPid != null) {
    const stopped = await runAdmin("stop", `http://127.0.0.1:${port}`);
    if (stopped.code !== 0) {
      // Emergency cleanup only; a failed admin stop still fails this check.
      try {
        Deno.kill(daemonPid, "SIGTERM");
      } catch (error) {
        if (!(error instanceof Deno.errors.NotFound)) throw error;
      }
    }
    if (!checkFailed) assert(stopped.code === 0, `Admin stop failed: ${dec.decode(stopped.stderr)}`);
    assert(stopped.stdout.length === 0, "Successful stop must be silent.");
    // Graceful shutdown can take a moment to drain pooled fetch connections; poll until the listener refuses.
    let running = true;
    for (let i = 0; i < 20 && running; i++) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/health`);
        await response.body?.cancel();
        running = response.ok;
      } catch {
        running = false;
      }
      if (running) await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert(!running, "Admin stop must make the daemon endpoint unreachable.");
    console.log("PASS: admin stop succeeded; daemon endpoint is no longer reachable");
  }
}
