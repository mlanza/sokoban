import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { init, moves, replayWorld } from "../sokoban/core.js";
import load from "../sokoban/load.js";
import { sokoban } from "../sokoban/shell.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function rejects(operation, message) {
  let error = null;
  try {
    operation();
  } catch (caught) {
    error = caught;
  }
  assert(error instanceof RangeError && error.message === message, "Expected history validation error.");
}

function moveOnce(game) {
  const command = moves(_.deref(game).board).find(command => command.type === "move");
  assert(command != null, "Fixture needs a legal move.");
  _.act(game, command);
}

function assertReplay(seed, state) {
  assert(JSON.stringify(replayWorld(seed, state.events)) === JSON.stringify(state),
    "Restored world's event record must still replay.");
  assert(!("history" in state) && !(state instanceof _.Journal), "Journal must not leak into world state.");
  assert(state.events.every(event => !["undo", "redo", "undone", "redone"].includes(event.type)),
    "Meta commands must not produce game events.");
}

Deno.test("undo and redo restore complete worlds without recording meta events", async function () {
  const seed = init({ file: "./levels.sok", from: 1, to: 2 });
  const game = sokoban(seed, load);
  rejects(() => _.act(game, { type: "undo" }), "Nothing to undo.");
  rejects(() => _.act(game, { type: "redo" }), "Nothing to redo.");
  assert(_.deref(game) === seed, "Rejected meta commands leave the seed unchanged.");
  await _.act(game, { type: "load" });
  const loaded = _.deref(game);
  moveOnce(game);
  const moved = _.deref(game);
  _.act(game, { type: "next" });
  const selected = _.deref(game);
  assert(_.undoable(game) && !_.redoable(game), "Availability must reflect Journal state.");
  for (const expected of [moved, loaded]) {
    const returned = _.act(game, { type: "undo" });
    assert(returned === expected && _.deref(game) === expected, "Undo must restore the exact prior world.");
    assertReplay(seed, returned);
  }
  assert(!_.undoable(game), "Undo stops at loaded, not at the seed.");
  rejects(() => _.undo(game), "Nothing to undo.");
  assert(_.deref(game) === loaded, "Rejected undo must not remove the loaded world.");
  for (const expected of [moved, selected]) {
    const returned = _.act(game, { type: "redo" });
    assert(returned === expected, "Redo must restore the exact later world.");
    assertReplay(seed, returned);
  }
  rejects(() => _.redo(game), "Nothing to redo.");
});

Deno.test("new commands branch history; no-op and rejected commands preserve redo", async function () {
  const game = sokoban(init({ file: "./levels.sok", from: 1, to: 2 }), load);
  await _.act(game, { type: "load" });
  const loaded = _.deref(game);
  moveOnce(game);
  _.act(game, { type: "undo" });
  _.act(game, { type: "reset" }); // Pristine board: no-op.
  assert(_.deref(game) === loaded && _.redoable(game), "No-op must not destroy redo.");
  let rejected = false;
  try {
    _.act(game, { type: "move", details: { direction: "invalid" } });
  } catch {
    rejected = true;
  }
  assert(rejected && _.deref(game) === loaded && _.redoable(game), "Rejection must not destroy redo.");
  _.act(game, { type: "next" });
  assert(!_.redoable(game), "A new accepted change discards the abandoned future.");
  rejects(() => _.act(game, { type: "redo" }), "Nothing to redo.");
  assert(_.deref(game).events.map(event => event.type).join(",") === "loaded,selected",
    "Branch history must contain only its own perfect event record.");
});

Deno.test("reset and compact are ordinary undoable changes", async function () {
  const seed = init({ file: "./levels.sok" });
  const game = sokoban(seed, load);
  await _.act(game, { type: "load" });
  moveOnce(game);
  const moved = _.deref(game);
  _.act(game, { type: "reset" });
  const reset = _.deref(game);
  _.act(game, { type: "undo" });
  assert(_.deref(game) === moved, "Undo reset must restore the moved board and history.");
  _.act(game, { type: "redo" });
  assert(_.deref(game) === reset, "Redo reset must restore its prior record.");
  _.compact(game);
  const compacted = _.deref(game);
  _.act(game, { type: "undo" });
  assert(_.deref(game) === reset, "Undo compact must restore levels.");
  _.act(game, { type: "redo" });
  assert(_.deref(game) === compacted, "Redo compact must restore the compacted world.");
  assertReplay(seed, compacted);
});

Deno.test("subscriptions expose plain current/prior worlds, including undo and redo", async function () {
  const seed = init({ file: "./levels.sok" });
  const game = sokoban(seed, load);
  const seen = [];
  const unsubscribe = $.sub(game, pair => seen.push(pair));
  await _.act(game, { type: "load" });
  const loaded = _.deref(game);
  moveOnce(game);
  const moved = _.deref(game);
  _.act(game, { type: "undo" });
  assert(seen.at(-1)[0] === loaded && seen.at(-1)[1] === moved, "Undo notification must expose world snapshots.");
  _.act(game, { type: "redo" });
  assert(seen.at(-1)[0] === moved && seen.at(-1)[1] === loaded, "Redo notification must expose world snapshots.");
  assert(seen.flat().every(state => state == null || !(state instanceof _.Journal)), "No Journal in subscriptions.");
  assert(JSON.stringify(_.deref(game)).includes('"board"'), "Serialization must remain ordinary world JSON.");
  unsubscribe();
});
