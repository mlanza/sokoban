import { moves } from "../sokoban/core.js";

const dec = new TextDecoder();

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function clientCommand(port, args = ["--new"]) {
  const baseArgs = ["--agent", "--host", "127.0.0.1", "--port", String(port), ...args];
  return Deno.build.os === "windows"
    ? new Deno.Command("cmd", { args: ["/c", "bin\\client-cli.cmd", ...baseArgs], stdout: "piped", stderr: "piped" })
    : new Deno.Command("bin/client-cli", { args: baseArgs, stdout: "piped", stderr: "piped" });
}

async function runAdmin(operation, endpoint, extra = []) {
  const args = ["--agent", operation, "--daemon", endpoint, ...extra];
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

// Choose a free local port rather than assuming a fixed demo port is unused.
const listener = Deno.listen({ hostname: "127.0.0.1", port: 0 });
const port = listener.addr.port;
listener.close();
let daemonPid = null;
try {
  const created = await runClient(port, ["--new"]);
  const pidMatch = created.stderr.match(/Started local daemon pid (\d+) at/);
  daemonPid = pidMatch == null ? null : Number(pidMatch[1]);
  assert(created.code === 0, `Expected new-session client CLI to succeed: ${created.stderr}`);
  assert(created.elapsed < 1000, `Cold client took ${created.elapsed.toFixed(0)}ms; expected under one second.`);
  assert(daemonPid != null, "Expected a spawned daemon pid.");
  const first = JSON.parse(created.stdout);
  assert(first.endpoint === `http://127.0.0.1:${port}`, "Expected configured endpoint.");
  assert(typeof first.sessionId === "string" && typeof first.clientId === "string" && typeof first.apiKey === "string", "Expected daemon, session, and client identity tokens.");
  assert(first.kind === "cli" && first.mode === "intermittent", "Expected the CLI client model in the session response.");

  const joined = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey]);
  assert(joined.code === 0, `Expected retained-identity join to succeed: ${joined.stderr}`);
  assert(joined.elapsed < 1000, "Expected retained-identity client to exit in under one second.");
  assert(!joined.stderr.includes("Started local daemon"), "Join must not spawn another daemon.");
  const second = JSON.parse(joined.stdout);
  assert(second.sessionId === first.sessionId, "The daemon must retain the opened session.");
  assert(second.daemonId === first.daemonId, "The daemon identity must stay stable across invocations.");
  assert(second.clientId === first.clientId, "Retained api-key joins must reuse the same client identity.");
  assert(second.apiKey === first.apiKey, "Retained api-key joins must preserve the same apiKey.");
  assert(second.kind === "cli" && second.mode === "intermittent", "Expected the join response to preserve the client model.");

  const otherOutput = await runClient(port, ["--new"]);
  assert(otherOutput.code === 0, `Second shell creation failed: ${otherOutput.stderr}`);
  const other = JSON.parse(otherOutput.stdout);
  assert(other.sessionId !== first.sessionId, "Daemon must host multiple sessions.");
  let current = first;
  for (let step = 0; step < 2; step++) {
    const command = moves(current.state.board).find(command => command.type === "move");
    const moved = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey,
      "--move", command.details.direction, "--concurrency", current.concurrency]);
    assert(moved.code === 0, `Move failed: ${moved.stderr}`);
    const events = JSON.parse(moved.stdout);
    assert(events.events.length === 1 && !events.state, "Move must return shell events, not a snapshot.");
    const snapshot = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey, "--snapshot"]);
    assert(snapshot.code === 0, `Snapshot failed: ${snapshot.stderr}`);
    const next = JSON.parse(snapshot.stdout);
    assert(next.concurrency === events.concurrency && next.concurrency !== current.concurrency, "Board token must advance.");
    const stale = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey,
      "--move", command.details.direction, "--concurrency", current.concurrency]);
    assert(stale.code === 1 && JSON.parse(stale.stderr).code === "concurrency-mismatch", "Stale command must return JSON failure.");
    assert(JSON.stringify(JSON.parse(stale.stdout).state) === JSON.stringify(next.state), "Failure must return unchanged current state.");
    current = next;
  }
  const untouched = await runClient(port, ["--session", other.sessionId, "--api-key", other.apiKey, "--snapshot"]);
  assert(untouched.code === 0 && JSON.stringify(JSON.parse(untouched.stdout).state) === JSON.stringify(other.state), "The second shell must remain unchanged.");
  const badKey = await runClient(port, ["--session", first.sessionId, "--api-key", other.apiKey]);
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
  const afterInspection = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey, "--snapshot"]);
  assert(JSON.stringify(JSON.parse(afterInspection.stdout)) === JSON.stringify(current), "Admin compaction must leave the shell and its events unchanged.");
  console.log("PASS: admin --atom / --compact expose shell state without mutating it");

  const sourced = await runClient(port, ["--new", "--from", "2", "--to", "3", "--level", "3"]);
  assert(sourced.code === 0, `Source-selected session failed: ${sourced.stderr}`);
  const sourcedData = JSON.parse(sourced.stdout);
  assert(sourcedData.state.level === 2 && sourcedData.state.from === 2 && sourcedData.state.to === 3, "Wrapper --from/--to/--level must select the requested window and starting level.");
  const sourcedClose = await runClient(port, ["--session", sourcedData.sessionId, "--api-key", sourcedData.apiKey, "--close", "soft"]);
  assert(sourcedClose.code === 0 && sourcedClose.stdout === "" && sourcedClose.stderr === "", "Soft close of a lone client must be silent success.");
  const sourcedGhost = await runClient(port, ["--session", sourcedData.sessionId, "--api-key", sourcedData.apiKey, "--snapshot"]);
  assert(sourcedGhost.code === 1 && JSON.parse(sourcedGhost.stderr).code === "invalid-api-key", "Closed session keys must be invalid.");

  const pinged = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey, "--ping"]);
  assert(pinged.code === 0 && pinged.stdout === "" && pinged.stderr === "", "Ping must be silent success.");
  const undone = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey, "--undo", "--concurrency", current.concurrency]);
  assert(undone.code === 0, `Undo failed: ${undone.stderr}`);
  const undoneData = JSON.parse(undone.stdout);
  assert(JSON.stringify(undoneData.state.board) !== JSON.stringify(current.state.board), "Undo must move the board back.");
  const afterUndo = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey, "--snapshot"]);
  assert(JSON.stringify(JSON.parse(afterUndo.stdout)) === JSON.stringify(undoneData), "Undo snapshot must match the shell snapshot.");
  const redone = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey, "--redo", "--concurrency", undoneData.concurrency]);
  assert(redone.code === 0 && JSON.stringify(JSON.parse(redone.stdout).state.board) === JSON.stringify(current.state.board), "Redo must restore the moved board.");
  console.log("PASS: source selection, silent ping, and undo/redo snapshots agree with the shell");

  const extra = await runClient(port, ["--session", first.sessionId]);
  assert(extra.code === 0, `Extra join failed: ${extra.stderr}`);
  const extraData = JSON.parse(extra.stdout);
  const blockedClose = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey, "--close", "soft"]);
  assert(blockedClose.code === 1 && JSON.parse(blockedClose.stderr).code === "session-in-use", "Soft close must be blocked by the extra attached client.");
  assert(JSON.parse(blockedClose.stdout).clients.length === 1 && JSON.parse(blockedClose.stdout).clients[0].clientId === extraData.clientId, "Blocked close must list the blocking client.");
  const extraDisc = await runClient(port, ["--session", first.sessionId, "--api-key", extraData.apiKey, "--disconnect"]);
  assert(extraDisc.code === 0 && extraDisc.stdout === "" && extraDisc.stderr === "", "Disconnect must be silent success.");
  const extraGhost = await runClient(port, ["--session", first.sessionId, "--api-key", extraData.apiKey, "--snapshot"]);
  assert(extraGhost.code === 1 && JSON.parse(extraGhost.stderr).code === "invalid-api-key", "Disconnected key must be invalid.");
  const firstClose = await runClient(port, ["--session", first.sessionId, "--api-key", first.apiKey, "--close", "soft"]);
  assert(firstClose.code === 0 && firstClose.stdout === "", "Soft close must succeed after the blocker disconnects.");
  console.log("PASS: blocked soft close lists blockers; disconnect unblocks; close is silent");
  console.log(`PASS: client new ${created.elapsed.toFixed(0)}ms; retained-identity join ${joined.elapsed.toFixed(0)}ms; admin inspect ${elapsed.toFixed(0)}ms; same daemonId ${first.daemonId}`);
} finally {
  if (daemonPid != null) {
    const stopped = await runAdmin("stop", `http://127.0.0.1:${port}`);
    if (stopped.code !== 0) {
      // Emergency cleanup only; a failed admin stop still fails this check.
      Deno.kill(daemonPid, "SIGTERM");
    }
    assert(stopped.code === 0, `Admin stop failed: ${dec.decode(stopped.stderr)}`);
    assert(stopped.stdout.length === 0, "Successful stop must be silent.");
    let running = false;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`);
      await response.body?.cancel();
      running = response.ok;
    } catch {
      // Connection refused proves the daemon has closed its listener.
    }
    assert(!running, "Admin stop must make the daemon endpoint unreachable.");
    console.log("PASS: admin stop succeeded; daemon endpoint is no longer reachable");
  }
}
