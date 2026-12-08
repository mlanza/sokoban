const enc = new TextEncoder();
const dec = new TextDecoder();

async function run(args, input = null) {
  const proc = new Deno.Command("deno", {
    args: ["run", "--allow-read", "sokoban/cli.js", ...args],
    stdin: "piped",
    stdout: "piped",
    stderr: "piped",
  });
  const child = proc.spawn();

  if (input != null) {
    const writer = child.stdin.getWriter();
    await writer.write(enc.encode(input));
    await writer.close();
  }

  const output = await child.output();
  const stdout = dec.decode(output.stdout);
  const stderr = dec.decode(output.stderr);

  return { code: output.code, stdout, stderr };
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

const help = await run(["--help"]);
assert(help.code === 0, "Expected --help to exit successfully.");
assert(help.stdout.includes("--agent"), "Expected help to advertise --agent.");

const init = await run(["--agent", "init", "1", "--file", "./levels.sok"]);
assert(init.code === 0, `Expected init to succeed: ${init.stderr}`);

const boot = await run(["--agent", "c", "boot"], init.stdout);
assert(boot.code === 0, `Expected boot to succeed: ${boot.stderr}`);

const trim = await run(["--agent", "c", "trim"], boot.stdout);
assert(trim.code === 0, `Expected trim to succeed: ${trim.stderr}`);
assert(JSON.parse(trim.stdout).source == null, "Expected trim to remove source.");
assert(JSON.parse(trim.stdout).levels == null, "Expected trim to remove levels.");

const noAgentTrim = await run(["c", "trim"], boot.stdout);
assert(noAgentTrim.code !== 0, "Expected trim to fail without --agent.");
assert(/trim/i.test(noAgentTrim.stderr), "Expected non-agent trim to be rejected.");

const move = await run(["--agent", "c", "move", "up"], trim.stdout);
assert(move.code === 0, `Expected move to succeed after trim: ${move.stderr}`);

const status = await run(["--agent", "q", "status"], move.stdout);
assert(status.code === 0, `Expected status to succeed: ${status.stderr}`);
assert(/"match":true/.test(status.stdout), "Expected a playable world state after move.");

console.log("CLI agent contract checks passed.");
