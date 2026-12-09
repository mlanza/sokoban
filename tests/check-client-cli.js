const dec = new TextDecoder();

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function waitForHealth(port) {
  const url = `http://127.0.0.1:${port}/health`;
  for (let i = 0; i < 50; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return await response.json();
      }
    } catch {
      // Keep waiting.
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  throw new Error(`Daemon did not become ready at ${url}.`);
}

async function runClient(port) {
  const proc = new Deno.Command("deno", {
    args: ["run", "--allow-net", "sokoban/client-cli.js", "--daemon", `http://127.0.0.1:${port}`, "--new"],
    stdout: "piped",
    stderr: "piped",
  });
  const output = await proc.output();
  return {
    code: output.code,
    stdout: dec.decode(output.stdout),
    stderr: dec.decode(output.stderr),
  };
}

const port = 48885;
const daemon = new Deno.Command("deno", {
  args: ["run", "--allow-net", "sokoban/daemon.js", "--host", "127.0.0.1", "--port", String(port)],
  stdout: "piped",
  stderr: "piped",
});
const child = daemon.spawn();

try {
  const health = await waitForHealth(port);
  assert(health.data.endpoint === `http://127.0.0.1:${port}`, "Expected daemon health to advertise the configured endpoint.");

  const client = await runClient(port);
  assert(client.code === 0, `Expected client CLI to succeed: ${client.stderr}`);
  const parsed = JSON.parse(client.stdout);
  assert(parsed.endpoint === `http://127.0.0.1:${port}`, "Expected client CLI to print daemon data.");
  assert(parsed.status === "listening", "Expected client CLI to confirm daemon readiness.");
} finally {
  child.kill();
  await child.output().catch(() => null);
}
