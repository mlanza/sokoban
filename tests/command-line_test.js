import {
  configuredQuery,
  normalizeQuery,
  showRequestedHelp,
  parseCommandString,
  parseLine,
  parseQueryString,
} from "../libs/sokoban/command-line.js";
import { init, reachable, status } from "../libs/sokoban/core.js";
import load from "../libs/sokoban/load.js";
import { sokoban } from "../libs/sokoban/shell.js";
import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function equal(actual, expected, message) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${message}\n  actual:   ${JSON.stringify(actual)}\n  expected: ${JSON.stringify(expected)}`);
}

Deno.test("shared grammar parses commands canonically and case-insensitively", () => {
  equal(parseCommandString("move up right"), { type: "move", details: { directions: ["up", "right"] } }, "Expected plural move.");
  equal(parseCommandString("MOVE Up"), { type: "move", details: { directions: ["up"] } }, "Expected case-insensitive move.");
  equal(parseCommandString("undo"), { type: "undo" }, "Expected meta command.");
  equal(parseCommandString("status"), null, "Expected queries not to parse as commands.");
  equal(parseCommandString("move sideways"), null, "Expected bad direction to be rejected.");
  equal(parseCommandString("--move up"), null, "Expected flag-driver spelling to be rejected.");
  equal(parseLine("quit"), { kind: "local", type: "quit" }, "Expected host-local quit.");
  equal(parseLine("  "), null, "Expected blank line to parse as null.");
});

Deno.test("shared grammar parses queries with their configuring flags and arguments", () => {
  equal(parseQueryString("status"), { type: "status" }, "Expected status query.");
  equal(parseQueryString("moves"), { type: "moves", info: false, illegal: false }, "Expected bare moves query.");
  equal(parseQueryString("moves --info --illegal"), { type: "moves", info: true, illegal: true }, "Expected moves flags to configure the query.");
  equal(parseQueryString("reachable"), { type: "reachable" }, "Expected reachable query.");
  equal(parseQueryString("path 3 4"), { type: "path", target: [3, 4] }, "Expected path target.");
  equal(parseQueryString("path 3"), null, "Expected path to require both coordinates.");
  equal(parseQueryString("pushes"), { type: "pushes" }, "Expected bare pushes query.");
  equal(parseQueryString("pushes 2 1"), { type: "pushes", target: [2, 1] }, "Expected pushes target.");
  equal(parseQueryString("pushes 2"), null, "Expected pushes target to be both or neither.");
  equal(parseQueryString("deadlocks"), { type: "deadlocks" }, "Expected deadlocks query.");
  equal(parseQueryString("solve"), { type: "solve", cacheBust: false }, "Expected bare solve query.");
  equal(parseQueryString("solve --cache-bust"), { type: "solve", cacheBust: true }, "Expected solve flag to configure the query.");
  equal(parseQueryString("solve --bogus"), null, "Expected unknown solve flag to be rejected.");
  equal(parseQueryString("move up"), null, "Expected commands not to parse as queries.");
  equal(normalizeQuery({ type: "path", target: [1, 2] }), { type: "path", target: [1, 2] }, "Expected structured queries to normalize.");
  equal(normalizeQuery({ type: "path" }), null, "Expected structured path without target to be rejected.");
  equal(normalizeQuery({ type: "teleport" }), null, "Expected unknown structured query to be rejected.");
});

Deno.test("requested help walks leading verbs to the targeted command", async () => {
  const shown = [];
  const leaf = { getName: () => "path", getAliases: () => [], showHelp: async () => shown.push("path") };
  const group = { getName: () => "query", getAliases: () => ["q"], getCommands: () => [leaf], showHelp: async () => shown.push("query") };
  const root = { getName: () => "app", getAliases: () => [], getCommands: () => [group], showHelp: async () => shown.push("root") };
  assert(await showRequestedHelp(root, ["query", "path", "--help"]) === true, "Expected help to be shown for a nested request.");
  assert(await showRequestedHelp(root, ["--agent", "--help"]) === true, "Expected root help to combine with --agent.");
  assert(await showRequestedHelp(root, ["query", "status"]) === false, "Expected no help without a help flag.");
  equal(shown, ["path", "root"], "Expected the targeted command help, then root help.");
});

Deno.test("configured queries partially apply config and await only the board", async () => {
  const game = sokoban(init({ file: "./level-data/boxxle.sok", level: 0, from: 1, to: 1 }), load);
  await $.dispatch(game, { type: "load" });
  const board = _.deref(game).board;
  equal(configuredQuery({ type: "status" })(board), status(board), "Expected configured status to match the core function.");
  equal(configuredQuery({ type: "reachable" })(board), reachable(board), "Expected configured reachable to match the core function.");
  const movesRun = configuredQuery(parseQueryString("moves --info --illegal"));
  const movesFacts = movesRun(board);
  assert(Array.isArray(movesFacts) && movesFacts.some(entry => entry.info != null), "Expected --info to be partially applied into the moves query.");
  const solved = configuredQuery(parseQueryString("solve"))(board);
  assert(solved.solved === true && solved.cached === true, "Expected cached solve through the configured query.");
  const searched = configuredQuery(parseQueryString("solve --cache-bust"))(board);
  assert(searched.solved === true && searched.cached !== true && searched.explored > 0, "Expected --cache-bust to be partially applied into the solve query.");
});
