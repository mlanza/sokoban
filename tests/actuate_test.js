import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { actuate, init, moves, levelAt } from "../libs/sokoban/core.js";
import load from "../libs/sokoban/load.js";
import { sokoban } from "../libs/sokoban/shell.js";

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
  equal(transported(state.events).reduce(actuate, transported(seed)), state,
    "Seed plus serialized events must reproduce the complete world.");
  assert(!("initial" in state), "World state must not keep an initial board.");
}

function moveOnce(game) {
  const command = moves(_.deref(game).board).find(command => command.type === "move");
  assert(command != null, "Fixture must have a legal move.");
  _.act(game, command);
}

Deno.test("load records levels and establishes the selected board in one event", async function () {
  const seed = init({ file: "./tests/fixtures/journal.sok", level: 1, from: 2, to: 2 });
  const original = transported(seed);
  const game = sokoban(seed, load);
  let notifications = 0;
  $.on(game, "loaded", function () {
    assert(_.deref(game).board != null, "Board must exist before loaded notification.");
    notifications++;
  });
  await _.act(game, { type: "load" });
  const state = _.deref(game);
  assert(state.events.length === 1, "Load must record exactly one event.");
  const event = state.events[0];
  assert(event.type === "loaded", "Expected a loaded record.");
  assert(event.details.levels[0].fixtures != null, "Levels must contain structured board data.");
  equal(state.board, levelAt(state.levels, 1), "Load must activate the configured level.");
  assert(state.prev === null && state.next === null, "Selected range must hold.");
  assert(notifications === 1, "Loaded notification must fire once.");
  equal(seed, original, "Load must not mutate its seed.");
  assertReplay(seed, game);

  // Component event actuation has no adapter or file reader.
  const restored = sokoban(transported(seed));
  _.actuate(restored, transported(event));
  equal(_.deref(restored), state, "Component and direct folding must use the same reduction.");
});

Deno.test("load, moves, next, prev, and reset form a foldable progression", async function () {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 });
  const game = sokoban(seed, load);
  await _.act(game, { type: "load" });
  assertReplay(seed, game);
  moveOnce(game);
  assertReplay(seed, game);
  const captured = transported(_.deref(game));
  _.act(game, { type: "next" });
  const { eventId: selectedId, ...selected } = _.deref(game).events.at(-1);
  assert(typeof selectedId === "string" && selectedId.length === 5, "Recorded selection must carry a short eventId.");
  equal(selected, { type: "selected", details: { level: 1 } },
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
  equal(transported(state.events.slice(captured.events.length)).reduce(actuate, captured), state,
    "Later captured state plus subsequent events must reproduce the world.");
  equal(state.events.map(event => event.type),
    ["loaded", "moved", "selected", "moved", "selected"],
    "Reset discards the current attempt but preserves records preceding its checkpoint.");
});

Deno.test("newly recorded events carry short ids that folding preserves", async function () {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 });
  const game = sokoban(seed, load);
  await _.act(game, { type: "load" });
  moveOnce(game);
  _.act(game, { type: "next" });
  const state = _.deref(game);
  assert(state.events.every(event => typeof event.eventId === "string" && event.eventId.length === 5),
    "Loaded, moved, and selected records must carry 5-character eventIds.");
  assert(new Set(state.events.map(event => event.eventId)).size === state.events.length,
    "Recorded eventIds must be distinct within the session.");
  const restored = sokoban(transported(seed));
  for (const event of transported(state.events)) {
    _.actuate(restored, event);
  }
  equal(_.deref(restored), state, "Replay must preserve recorded eventIds rather than restamping them.");
});

Deno.test("blocked movement and out-of-range navigation do not add events", async function () {
  const game = sokoban(init({ file: "./tests/fixtures/journal.sok", from: 1, to: 1 }), load);
  await _.act(game, { type: "load" });
  const state = _.deref(game);
  _.act(game, { type: "next" });
  _.act(game, { type: "prev" });
  _.act(game, { type: "reset" });
  assert(_.deref(game) === state, "Boundary navigation and pristine reset must do nothing.");
  const seed = init();
  const board = { fixtures: [["#", "#", "#"], ["#", " ", "#"], ["#", "#", "#"]], worker: [1, 1], crates: [], dests: [] };
  const enclosed = sokoban({ ...seed, board });
  const before = _.deref(enclosed);
  _.act(enclosed, { type: "move", details: { directions: ["up"] } });
  assert(_.deref(enclosed) === before, "Blocked movement must not record an event.");
});

Deno.test("compacted worlds can reset and navigate using recorded loaded levels", async function () {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 });
  const game = sokoban(seed, load);
  await _.act(game, { type: "load" });
  _.compact(game);
  assert(!("levels" in _.deref(game)), "Compaction must still remove the top-level collection.");
  assertReplay(seed, game);
  const compacted = _.deref(game);
  _.compact(game);
  assert(_.deref(game) === compacted, "Repeated compaction must be a no-op.");
  moveOnce(game);
  _.act(game, { type: "reset" });
  assert("levels" in _.deref(game), "Reset restores the entire pre-compaction checkpoint.");
  assertReplay(seed, game);
  _.act(game, { type: "next" });
  assert(_.deref(game).level === 1, "Record supplies the levels needed after compaction.");
  assertReplay(seed, game);
});

Deno.test("invalid commands and failed load leave the seeded state unchanged", async function () {
  const seed = init({ level: 999999 });
  const game = sokoban(seed, load);
  for (const type of ["boot", "nonsense"]) {
    let rejected = false;
    try {
      _.act(game, { type });
    } catch {
      rejected = true;
    }
    assert(rejected, `${type} must not be accepted.`);
    assert(_.deref(game) === seed, "Rejected command must not mutate state.");
  }
  const adapter = { async load() { return { levels: [] }; } };
  const invalid = sokoban(seed, adapter);
  let rejected = false;
  try {
    await _.act(invalid, { type: "load" });
  } catch {
    rejected = true;
  }
  assert(rejected, "Invalid selected level must reject load.");
  assert(_.deref(invalid) === seed, "Failed load must not record a partial event.");
});
