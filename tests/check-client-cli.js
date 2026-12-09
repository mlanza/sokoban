const dec = new TextDecoder();

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function clientCommand(port) {
  const args = ["--agent", "--host", "127.0.0.1", "--port", String(port), "--new"];
  return Deno.build.os === "windows"
    ? new Deno.Command("cmd", { args: ["/c", "bin\\client-cli.cmd", ...args], stdout: "piped", stderr: "piped" })
    : new Deno.Command("bin/client-cli", { args, stdout: "piped", stderr: "piped" });
}

async function runAdmin(operation, endpoint) {
  const args = ["--agent", operation, "--daemon", endpoint];
  const command = Deno.build.os === "windows"
    ? new Deno.Command("cmd", { args: ["/c", "bin\\daemon-admin.cmd", ...args], stdout: "piped", stderr: "piped" })
    : new Deno.Command("bin/daemon-admin", { args, stdout: "piped", stderr: "piped" });
  const start = performance.now();
  const output = await command.output();
  return { ...output, elapsed: performance.now() - start };
}

async function runClient(port) {
  const child = clientCommand(port).spawn();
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
  ["client-cli", ["--agent", "--help"], "TRACER BULLET"],
  ["sokoban-daemon", ["--agent", "--help"], "long-running"],
  ["daemon-admin", ["--agent", "--help"], "inspect"],
  ["daemon-admin", ["--agent", "inspect", "--help"], "Never starts"],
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
  const first = await runClient(port);
  const pidMatch = first.stderr.match(/Started local daemon pid (\d+) at/);
  daemonPid = pidMatch == null ? null : Number(pidMatch[1]);
  assert(first.code === 0, `Expected client CLI to succeed: ${first.stderr}`);
  assert(first.elapsed < 1000, `Cold client took ${first.elapsed.toFixed(0)}ms; expected under one second.`);
  assert(daemonPid != null, "Expected a spawned daemon pid.");
  const initial = JSON.parse(first.stdout);
  assert(initial.endpoint === `http://127.0.0.1:${port}`, "Expected configured endpoint.");

  const second = await runClient(port);
  assert(second.code === 0, `Expected reuse to succeed: ${second.stderr}`);
  assert(second.elapsed < 1000, "Expected reused client to exit in under one second.");
  assert(!second.stderr.includes("Started local daemon"), "Reuse must not spawn another daemon.");
  assert(JSON.parse(second.stdout).daemonId === initial.daemonId, "Daemon must survive client exit and retain its identity.");
  const admin = await runAdmin("inspect", initial.endpoint);
  const elapsed = admin.elapsed;
  assert(admin.code === 0, `Admin inspection failed: ${dec.decode(admin.stderr)}`);
  assert(elapsed < 1000, "Admin must exit within one second.");
  assert(JSON.parse(dec.decode(admin.stdout)).daemonId === initial.daemonId, "Admin must see the same daemon as both client invocations.");
  console.log(`PASS: client self-start ${first.elapsed.toFixed(0)}ms; reuse ${second.elapsed.toFixed(0)}ms; admin inspect ${elapsed.toFixed(0)}ms; same daemonId ${initial.daemonId}`);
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
