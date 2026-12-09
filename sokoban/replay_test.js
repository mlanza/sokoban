import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { init, replayWorld, moves, levelAt } from "./core.js";
import boot from "./boot.js";
import { sokoban } from "./shell.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function equal(actual, expected, message) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), message);
}

function transported(value) {
  return JSON.parse(JSON.stringify(value));
}

function assertReplay(seed, game) {
  const state = _.deref(game);
  equal(replayWorld(transported(seed), transported(state.events)), state,
    "Seed plus serialized events must reproduce the complete world.");
  assert(!("initial" in state), "World state must not keep an initial board.");
}

function moveOnce(game) {
  const command = moves(_.deref(game).board).find(command => command.type === "move");
  assert(command != null, "Fixture must have a legal move.");
  _.act(game, command);
}

Deno.test("boot records levels and establishes the selected board in one event", async function () {
  const seed = init({ file: "./levels.sok", level: 1, from: 2, to: 2 });
  const original = transported(seed);
  const game = sokoban(seed, boot);
  let notifications = 0;
  $.on(game, "booted", function () {
    assert(_.deref(game).board != null, "Board must exist before booted notification.");
    notifications++;
  });
  await _.act(game, { type: "boot" });
  const state = _.deref(game);
  assert(state.events.length === 1, "Boot must record exactly one event.");
  const event = state.events[0];
  assert(event.type === "booted", "Expected a booted record.");
  assert(event.details.levels[0].fixtures != null, "Levels must contain structured board data.");
  equal(state.board, levelAt(state.levels, 1), "Boot must activate the configured level.");
  assert(state.prev === null && state.next === null, "Selected range must hold.");
  assert(notifications === 1, "Existing booted notification must fire once.");
  equal(seed, original, "Boot must not mutate its seed.");
  assertReplay(seed, game);

  // Component event actuation has no adapter or file reader.
  const restored = sokoban(transported(seed));
  _.actuate(restored, transported(event));
  equal(_.deref(restored), state, "Component and replay must use the same reduction.");
});

Deno.test("boot, moves, next, prev, and reset form a replayable progression", async function () {
  const seed = init({ file: "./levels.sok", from: 1, to: 2 });
  const game = sokoban(seed, boot);
  await _.act(game, { type: "boot" });
  assertReplay(seed, game);
  moveOnce(game);
  assertReplay(seed, game);
  const captured = transported(_.deref(game));
  _.act(game, { type: "next" });
  equal(_.deref(game).events.at(-1), { type: "selected", details: { level: 1 } },
    "Next must record selection, not clear history.");
  assertReplay(seed, game);
  moveOnce(game);
  assertReplay(seed, game);
  _.act(game, { type: "prev" });
  equal(_.deref(game).board, levelAt(_.deref(game).levels, 0), "Prev must start the selected level afresh.");
  assertReplay(seed, game);
  moveOnce(game);
  _.act(game, { type: "reset" });
  equal(_.deref(game).board, levelAt(_.deref(game).levels, 0), "Reset must restore from levels.");
  assertReplay(seed, game);
  const state = _.deref(game);
  equal(replayWorld(captured, transported(state.events.slice(captured.events.length))), state,
    "Later captured state plus subsequent events must reproduce the world.");
  equal(state.events.map(event => event.type),
    ["booted", "moved", "selected", "moved", "selected", "moved", "resetted"],
    "History must preserve logical progression across levels.");
});

Deno.test("blocked movement and out-of-range navigation do not add events", async function () {
  const game = sokoban(init({ file: "./levels.sok", from: 1, to: 1 }), boot);
  await _.act(game, { type: "boot" });
  const state = _.deref(game);
  _.act(game, { type: "next" });
  _.act(game, { type: "prev" });
  _.act(game, { type: "reset" });
  assert(_.deref(game) === state, "Boundary navigation and pristine reset must do nothing.");
  const seed = init();
  const board = { fixtures: [["#", "#", "#"], ["#", " ", "#"], ["#", "#", "#"]], worker: [1, 1], crates: [], dests: [] };
  const enclosed = sokoban({ ...seed, board });
  const before = _.deref(enclosed);
  _.act(enclosed, { type: "move", details: { direction: "up" } });
  assert(_.deref(enclosed) === before, "Blocked movement must not record an event.");
});

Deno.test("compacted worlds can reset and navigate using recorded boot levels", async function () {
  const seed = init({ file: "./levels.sok", from: 1, to: 2 });
  const game = sokoban(seed, boot);
  await _.act(game, { type: "boot" });
  _.compact(game);
  assert(!("levels" in _.deref(game)), "Compaction must still remove the top-level collection.");
  assertReplay(seed, game);
  const compacted = _.deref(game);
  _.compact(game);
  assert(_.deref(game) === compacted, "Repeated compaction must be a no-op.");
  moveOnce(game);
  _.act(game, { type: "reset" });
  assertReplay(seed, game);
  _.act(game, { type: "next" });
  assert(_.deref(game).level === 1, "Record supplies the levels needed after compaction.");
  assertReplay(seed, game);
});

Deno.test("invalid commands and failed boot leave the seeded state unchanged", async function () {
  const seed = init({ level: 999999 });
  const game = sokoban(seed, boot);
  for (const type of ["load", "nonsense"]) {
    let rejected = false;
    try {
      _.act(game, { type });
    } catch {
      rejected = true;
    }
    assert(rejected, `${type} must not be accepted.`);
    assert(_.deref(game) === seed, "Rejected command must not mutate state.");
  }
  const adapter = { async boot() { return { levels: [] }; } };
  const invalid = sokoban(seed, adapter);
  let rejected = false;
  try {
    await _.act(invalid, { type: "boot" });
  } catch {
    rejected = true;
  }
  assert(rejected, "Invalid selected level must reject boot.");
  assert(_.deref(invalid) === seed, "Failed boot must not record a partial event.");
});
