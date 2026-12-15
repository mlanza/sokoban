// Play a daemon session with the intermittent CLI at a watchable pace.
//
// Usage:
//   deno run --allow-read --allow-run --allow-net tests/watch-solve.js \
//     --session-id <id> --api-key <key> [--fps <moves-per-second>] [--continuous]
//
// Each move is a separate client-cli invocation carrying the latest
// concurrency token, so an attached browser mirrors progress over SSE.
// A stale token (for example a concurrent browser move) aborts the run
// rather than guessing. Without --continuous the run stops when the
// starting level is solved; with it, the script advances to and solves
// each following level until the final level is solved.
import { solve, solved } from "../libs/sokoban/core.js";

const args = Deno.args;
function argValue(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
}

const sessionId = argValue("--session-id") ?? Deno.env.get("SOKOBAN_SESSION");
const apiKey = argValue("--api-key") ?? Deno.env.get("SOKOBAN_API_KEY");
const fps = Number(argValue("--fps") ?? 4);
const continuous = args.includes("--continuous");
if (!sessionId || !apiKey || !(fps > 0)) {
  console.error("Usage: watch-solve.js --session-id <id> --api-key <key> [--fps <moves-per-second>] [--continuous]");
  Deno.exit(2);
}
const delayMs = Math.round(1000 / fps);
const dec = new TextDecoder();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function runClient(argv) {
  const output = await new Deno.Command("bin/client-cli", {
    args: ["--agent", ...argv, "--session-id", sessionId, "--api-key", apiKey],
    stdout: "piped",
    stderr: "piped",
  }).output();
  const stdout = dec.decode(output.stdout);
  const stderr = dec.decode(output.stderr);
  if (output.code !== 0) throw new Error(`client-cli ${argv.join(" ")} failed (${output.code}): ${stderr || stdout}`);
  return stdout.trim() === "" ? null : JSON.parse(stdout);
}

let lastLevel = null;
for (;;) {
  const snapshot = await runClient(["state"]);
  const { state } = snapshot;
  if (state.level !== lastLevel) {
    lastLevel = state.level;
    console.log(`level ${state.level + 1}: worker=${JSON.stringify(state.board.worker)} crates=${state.board.crates.length} moves=${state.moves}`);
  }
  if (solved(state.board)) {
    if (state.next == null) {
      console.log(`level ${state.level + 1} solved (final level)`);
      break;
    }
    if (!continuous) {
      console.log(`level ${state.level + 1} solved`);
      break;
    }
    console.log(`level ${state.level + 1} solved; advancing`);
    await runClient(["command", "next", "--concurrency", snapshot.concurrency]);
    await sleep(delayMs);
    continue;
  }
  const plan = solve(state.board);
  if (!plan.solved) throw new Error(`level ${state.level + 1} has no solution from here: ${plan.reason}`);
  const solution = plan.moves.flatMap(move => typeof move === "string" ? [move] : move.details?.directions ?? move.directions ?? []);
  console.log(`solving level ${state.level + 1} in ${solution.length} moves at ${fps} fps`);
  let concurrency = snapshot.concurrency;
  for (let i = 0; i < solution.length; i++) {
    const result = await runClient(["command", `move ${solution[i]}`, "--concurrency", concurrency]);
    if (!result.events || result.events.length === 0) {
      throw new Error(`move ${i + 1} (${solution[i]}) made no change on level ${state.level + 1}; aborting`);
    }
    concurrency = result.concurrency;
    console.log(`  move ${i + 1}/${solution.length}: ${solution[i]}`);
    await sleep(delayMs);
  }
}
console.log("PASS: watch-solve finished");
