import { parse } from "../sok/parse.js";
import { levelAt, solved, structureSok, up, down, left, right } from "../libs/sokoban/core.js";
import { solveV2 } from "../libs/sokoban/solve-v2.js";

function assert(value, message) {
  if (!value) throw new Error(message);
}

const moves = { up, down, left, right };

function board(text) {
  const model = structureSok(parse(`# Test\n## Level\n\`\`\`\n${text}\n\`\`\`\n`));
  return levelAt(model.levels, 0);
}

function replay(state, directions) {
  return directions.reduce(function (current, direction) {
    return moves[direction](current);
  }, state);
}

function assertSolved(state, result, message) {
  assert(result.solved, `${message}: expected a solution`);
  assert(result.reason === null, `${message}: solved results have no reason`);
  assert(result.steps === result.moves.length, `${message}: steps counts moves`);
  assert(result.moves.every(function (direction) {
    return Object.hasOwn(moves, direction);
  }), `${message}: moves are direction words`);
  assert(solved(replay(state, result.moves)), `${message}: moves replay to a solved board`);
}

function assertDeadlocked(state, message) {
  const result = solveV2(state);
  assert(!result.solved && result.deadlocked, `${message}: expected a deadlock`);
  assert(result.moves.length === 0 && result.steps === 0, `${message}: deadlocks return no moves`);
}

Deno.test("solveV2 solves a one-push level", function () {
  const state = board("#####\n#@$.#\n#####");
  const result = solveV2(state);
  assertSolved(state, result, "tiny");
  assert(result.pushes === 1, "tiny: exactly one push");
});

Deno.test("solveV2 expands pushes into walking moves around crates", function () {
  const state = board("#######\n#     #\n# $   #\n#  @  #\n#   . #\n#     #\n#######");
  const result = solveV2(state);
  assertSolved(state, result, "detour");
  assert(result.pushes >= 2, "detour: several pushes");
  assert(result.steps > result.pushes, "detour: walking adds moves beyond pushes");
});

Deno.test("solveV2 solves a two-crate level", function () {
  const state = board("########\n#      #\n# $  . #\n#  @   #\n# .  $ #\n#      #\n########");
  const result = solveV2(state);
  assertSolved(state, result, "two crates");
  assert(result.pushes >= 2, "two crates: at least one push per crate");
});

Deno.test("solveV2 reports a corner deadlock", function () {
  assertDeadlocked(board("#####\n#@$##\n#.# #\n#####"), "corner");
});

Deno.test("solveV2 reports a 2x2 crate freeze", function () {
  assertDeadlocked(board("#######\n#@$$  #\n# $$  #\n# ..  #\n# ..  #\n#######"), "2x2 freeze");
});

Deno.test("solveV2 returns immediately for an already solved board", function () {
  const state = board("####\n#@*#\n####");
  const result = solveV2(state);
  assert(result.solved && result.steps === 0, "already solved: no moves needed");
  assert(result.moves.length === 0 && result.explored === 0, "already solved: no search");
});

Deno.test("solveV2 respects maxNodes and leaves its input untouched", function () {
  const state = board("########\n#      #\n# $  . #\n#  @   #\n# .  $ #\n#      #\n########");
  const before = JSON.stringify(state);
  const limited = solveV2(state, { maxNodes: 0 });
  assert(!limited.solved && limited.reason === "Search limit reached.", "maxNodes: stops with a reason");
  assert(JSON.stringify(state) === before, "solveV2 does not mutate the input");
});
