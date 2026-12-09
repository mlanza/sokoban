const dec = new TextDecoder();

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function clientCommand(port) {
  const args = ["--host", "127.0.0.1", "--port", String(port), "--new"];
  return Deno.build.os === "windows"
    ? new Deno.Command("cmd", { args: ["/c", "bin\\client-cli.cmd", ...args], stdout: "piped", stderr: "piped" })
    : new Deno.Command("bin/client-cli", { args, stdout: "piped", stderr: "piped" });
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
  console.log(`PASS: wrapper self-start ${first.elapsed.toFixed(0)}ms; reuse ${second.elapsed.toFixed(0)}ms; same daemonId ${initial.daemonId}`);
} finally {
  if (daemonPid != null) {
    Deno.kill(daemonPid, "SIGTERM");
  }
}
