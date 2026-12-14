import { resolve } from "node:path";

const enc = new TextEncoder();
const dec = new TextDecoder();

async function run(args, input = null) {
  const proc = new Deno.Command("deno", {
    args: ["run", "--allow-read", "bin/sokoban.js", ...args],
    stdin: "piped",
    stdout: "piped",
    stderr: "piped",
  });
  const child = proc.spawn();

  if (input != null) {
    const writer = child.stdin.getWriter();
    try {
      await writer.write(enc.encode(input));
    } catch {
      // Child may exit before consuming stdin (a rejected command);
      // its exit code and stderr below are the assertion surface.
    }
    try {
      await writer.close();
    } catch {
      // Already closed by the child's exit.
    }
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

function stripAnsi(text) {
  return text.replace(/\x1B\[[0-9;]*m/g, "");
}

const bogus = await run(["--bogus"]);
assert(bogus.code === 64, "Expected parser failure to exit 64.");
assert(bogus.stdout === "", "Expected parser failure to leave stdout clean.");
const bogusDiagnostic = JSON.parse(bogus.stderr);
assert(bogusDiagnostic.status === 400 && bogusDiagnostic.code === "invalid-arguments" && /--bogus/.test(bogusDiagnostic.message), "Expected parser failure as a JSON diagnostic.");

const agentHelp = await run(["--agent", "--help"]);
assert(agentHelp.code === 0 && stripAnsi(agentHelp.stdout).includes("Usage:") && stripAnsi(agentHelp.stdout).includes("sokoban"), "Expected --agent --help to show root help.");

const pathHelp = await run(["query", "path", "--help"]);
assert(pathHelp.code === 0 && stripAnsi(pathHelp.stdout).includes("query path"), "Expected nested subcommand --help despite required arguments.");

const help = await run(["--help"]);
assert(help.code === 0, "Expected --help to exit successfully.");
assert(stripAnsi(help.stdout).includes("--agent"), "Expected help to advertise --agent.");

const commandHelp = await run(["c", "--help"]);
assert(commandHelp.code === 0, "Expected command help to exit successfully.");
assert(!/\n\s+compact\s/m.test(stripAnsi(commandHelp.stdout)), "Expected compact to stay hidden without --agent.");

const agentCommandHelp = await run(["--agent", "c", "--help"]);
assert(agentCommandHelp.code === 0, "Expected agent command help to exit successfully.");
assert(/\n\s+compact\s/m.test(stripAnsi(agentCommandHelp.stdout)), "Expected compact to appear in agent mode.");

const init = await run(["--agent", "init", "1", "--from", "1", "--to", "1", "--level-data", "./level-data/boxxle.sok"]);
assert(init.code === 0, `Expected init to succeed: ${init.stderr}`);
const loadedState = JSON.parse(init.stdout);
assert(loadedState.from === 1, "Expected init to preserve from.");
assert(loadedState.to === 1, "Expected init to preserve to.");
assert(loadedState.board != null, "Expected init to load the selected level.");
assert(loadedState.events?.[0]?.type === "loaded", "Expected init to record the loaded event.");
assert(loadedState.next == null, "Expected a single-level range to have no next level.");

const initHelp = await run(["--agent", "init", "--help"]);
assert(initHelp.code === 0 && stripAnsi(initHelp.stdout).includes("--level-data"), "Init help advertises --level-data.");
assert(!stripAnsi(initHelp.stdout).includes("--level-data-dir") && !stripAnsi(initHelp.stdout).includes("--file"), "Init help drops the old input flags.");
for (const flag of ["--file", "--level-data-dir"]) {
  const rejected = await run(["--agent", "init", "1", flag, "./level-data/boxxle.sok"]);
  assert(rejected.code === 64 && rejected.stdout === "", `Expected rejection of ${flag}.`);
  assert(JSON.parse(rejected.stderr).code === "invalid-arguments", "Old flags produce JSON parser diagnostics.");
}
const absoluteInit = await run(["--agent", "init", "1", "--level-data", resolve("level-data/boxxle.sok")]);
assert(absoluteInit.code === 0 && JSON.parse(absoluteInit.stdout).board != null, "Absolute level-data paths load.");
const stdinInit = await run(["--agent", "init", "1"], await Deno.readTextFile("./level-data/boxxle.sok"));
assert(stdinInit.code === 0 && JSON.parse(stdinInit.stdout).board != null, "Stdin remains supported without --level-data.");

const cachedSolve = await run(["--agent", "q", "solve"], init.stdout);
assert(cachedSolve.code === 0, `Expected cached solve to succeed: ${cachedSolve.stderr}`);
const cachedPlan = JSON.parse(cachedSolve.stdout);
assert(cachedPlan.solved === true, "Expected boxxle level 1 cached solution to solve.");
assert(cachedPlan.cached === true, "Expected the baked-in :: Solution: attribute to be picked up.");
assert(cachedPlan.explored === 0, "Expected a cached solution to skip searching.");
assert(cachedPlan.steps === cachedPlan.moves.length, "Expected cached steps to match its moves.");

const cacheBustSolve = await run(["--agent", "q", "solve", "--cache-bust"], init.stdout);
assert(cacheBustSolve.code === 0, `Expected --cache-bust solve to succeed: ${cacheBustSolve.stderr}`);
const searchedPlan = JSON.parse(cacheBustSolve.stdout);
assert(searchedPlan.solved === true, "Expected --cache-bust solve to search and solve.");
assert(searchedPlan.cached !== true, "Expected --cache-bust to ignore the cached solution.");
assert(searchedPlan.explored > 0, "Expected --cache-bust to actually search.");

const compact = await run(["--agent", "c", "compact"], init.stdout);
assert(compact.code === 0, `Expected compact to succeed: ${compact.stderr}`);
assert(JSON.parse(compact.stdout).source == null, "Expected compact to remove source.");
assert(JSON.parse(compact.stdout).levels == null, "Expected compact to remove levels.");

const noAgentCompact = await run(["c", "compact"], init.stdout);
assert(noAgentCompact.code !== 0, "Expected compact to fail without --agent.");
assert(/compact/i.test(noAgentCompact.stderr), "Expected non-agent compact to be rejected.");


const move = await run(["--agent", "c", "move", "up"], compact.stdout);
assert(move.code === 0, `Expected move to succeed after compact: ${move.stderr}`);

const status = await run(["--agent", "q", "status"], move.stdout);
assert(status.code === 0, `Expected status to succeed: ${status.stderr}`);
assert(/"match":true/.test(status.stdout), "Expected a playable world state after move.");

const next = await run(["--agent", "c", "next"], compact.stdout);
assert(next.code === 0, `Expected next to remain stable after compact: ${next.stderr}`);
const nextState = JSON.parse(next.stdout);
assert(nextState.level === JSON.parse(compact.stdout).level, "Expected next to be a no-op after compact.");
assert(nextState.board != null, "Expected next to preserve the live board after compact.");

for (const command of ["undo", "redo"]) {
  assert(!new RegExp(`\\n\\s+${command}\\s`, "m").test(stripAnsi(commandHelp.stdout)),
    `Expected ${command} to stay out of CLI help.`);
  const result = await run(["c", command], init.stdout);
  assert(result.code !== 0, `Expected CLI ${command} to remain unavailable.`);
}

console.log("CLI agent contract checks passed.");
