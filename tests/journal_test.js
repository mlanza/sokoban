import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { actuate, aggregate, init, moves } from "../libs/sokoban/core.js";
import load from "../libs/sokoban/load.js";
import { sokoban } from "../libs/sokoban/shell.js";

function assert(value, message) { if (!value) throw new Error(message); }
function rejects(operation, message) {
  let caught;
  try { operation(); } catch (error) { caught = error; }
  assert(caught instanceof RangeError && caught.message === message, "Expected history validation error.");
}
// Behavior probes (undo/redo availability is not exposed query surface):
// dispatch, then dispatch back, asserting the identical world is restored.
function canUndo(game) {
  const state = _.deref(game);
  try { $.dispatch(game, { type: "undo" }); } catch { return false; }
  $.dispatch(game, { type: "redo" });
  assert(_.deref(game) === state, "Undo probe must restore the identical world.");
  return true;
}
function canRedo(game) {
  const state = _.deref(game);
  try { $.dispatch(game, { type: "redo" }); } catch { return false; }
  $.dispatch(game, { type: "undo" });
  assert(_.deref(game) === state, "Redo probe must restore the identical world.");
  return true;
}
function moveOnce(game) {
  const command = moves(_.deref(game).board).find(command => command.type === "move");
  assert(command != null, "Fixture needs a legal move.");
  $.dispatch(game, command);
}
function assertReplay(seed, state) {
  assert(JSON.stringify(_.deref(state.events.reduce(actuate, aggregate(seed)))) === JSON.stringify(state), "Checkpoint worlds must retain records that fold back to them.");
  assert(!(state instanceof _.Journal) && !("history" in state), "Journal must not leak.");
}

Deno.test("undo/redo restore revisions within a fresh level-entry checkpoint", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 });
  const game = sokoban(seed, load);
  await $.dispatch(game, { type: "load" });
  const loaded = _.deref(game);
  moveOnce(game);
  const moved = _.deref(game);
  $.dispatch(game, { type: "undo" });
  assert(_.deref(game) === loaded, "Undo returns to level entry.");
  $.dispatch(game, { type: "redo" });
  assert(_.deref(game) === moved, "Redo restores the move.");
  $.dispatch(game, { type: "next" });
  const selected = _.deref(game);
  assert(!canUndo(game) && !canRedo(game), "Selection starts a fresh Journal baseline.");
  rejects(() => $.dispatch(game, { type: "undo" }), "Nothing to undo.");
  moveOnce(game);
  $.dispatch(game, { type: "undo" });
  assert(_.deref(game) === selected, "Undo can reach the selected baseline.");
  rejects(() => $.dispatch(game, { type: "undo" }), "Nothing to undo.");
  assertReplay(seed, _.deref(game));
});

Deno.test("reset reverts the entire checkpoint and flushes both undo and redo, even on a pristine board", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok" });
  const game = sokoban(seed, load);
  await $.dispatch(game, { type: "load" });
  const checkpoint = _.deref(game);
  moveOnce(game);
  $.dispatch(game, { type: "compact" });
  $.dispatch(game, { type: "reset" });
  assert(_.deref(game) === checkpoint, "Reset restores the exact world, including levels and event record.");
  assert(!canUndo(game) && !canRedo(game), "Reset flushes all attempt history.");
  rejects(() => $.dispatch(game, { type: "undo" }), "Nothing to undo.");
  rejects(() => $.dispatch(game, { type: "redo" }), "Nothing to redo.");
  moveOnce(game);
  $.dispatch(game, { type: "undo" });
  assert(canRedo(game), "Fixture must have a redo branch at the pristine board.");
  $.dispatch(game, { type: "reset" });
  assert(_.deref(game) === checkpoint && !canRedo(game), "Pristine reset still abandons redo.");
  assertReplay(seed, _.deref(game));
});

Deno.test("rejections and no-op navigation preserve redo; a new move branches history", async () => {
  const game = sokoban(init({ file: "./tests/fixtures/journal.sok", from: 1, to: 1 }), load);
  await $.dispatch(game, { type: "load" });
  moveOnce(game);
  $.dispatch(game, { type: "undo" });
  try { $.dispatch(game, { type: "move", details: { directions: ["invalid"] } }); } catch { /* Expected rejection. */ }
  $.dispatch(game, { type: "next" });
  assert(canRedo(game), "Rejected moves and boundary navigation preserve redo.");
  moveOnce(game);
  assert(!canRedo(game), "New state-changing moves discard redo.");
});

Deno.test("subscriptions and transported worlds preserve plain checkpoint state", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 });
  const game = sokoban(seed, load);
  const seen = [];
  const unsubscribe = $.sub(game, pair => seen.push(pair));
  await $.dispatch(game, { type: "load" });
  moveOnce(game);
  $.dispatch(game, { type: "next" });
  const checkpoint = _.deref(game);
  moveOnce(game);
  const moved = _.deref(game);
  const transported = sokoban(JSON.parse(JSON.stringify(moved)));
  assert(!canUndo(transported), "A transported shell starts at its sole-revision floor; undo cannot cross construction.");
  $.dispatch(transported, { type: "reset" });
  assert(JSON.stringify(_.deref(transported)) === JSON.stringify(moved), "Transported reset has no earlier revision to revert to; world and selection are unchanged.");
  $.dispatch(game, { type: "reset" });
  assert(seen.at(-1)[0] === checkpoint && seen.at(-1)[1] === moved, "Reset publishes the restored world and prior world.");
  assert(seen.flat().every(state => state == null || !(state instanceof _.Journal)), "Subscriptions never expose Journal.");
  assertReplay(seed, checkpoint);
  unsubscribe();
});

Deno.test("plural move composes as one event and rejects whole when any step is off", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 1 });
  const game = sokoban(seed, load);
  await $.dispatch(game, { type: "load" });
  const loaded = _.deref(game);
  const eventsBefore = loaded.events.length;
  $.dispatch(game, { type: "move", details: { directions: ["up", "right"] } });
  const moved = _.deref(game);
  assert(moved.events.length === eventsBefore + 1, "Plural move records exactly one event.");
  assert(JSON.stringify(moved.events.at(-1).details) === JSON.stringify({ directions: ["up", "right"] }), "The realized event mirrors the command directions.");
  assertReplay(seed, moved);
  $.dispatch(game, { type: "undo" });
  assert(_.deref(game) === loaded, "One undo steps back the whole plural command.");
  let blockedError;
  try { $.dispatch(game, { type: "move", details: { directions: ["left", "up"] } }); } catch (error) { blockedError = error; }
  assert(blockedError instanceof RangeError, "A blocked step rejects the plural move whole.");
  assert(_.deref(game) === loaded, "A rejected plural move applies nothing.");
  let invalidError;
  try { $.dispatch(game, { type: "move", details: { directions: ["up", "sideways"] } }); } catch (error) { invalidError = error; }
  assert(invalidError?.message === "Invalid move direction: sideways", "An invalid direction rejects the plural move.");
  assert(_.deref(game) === loaded, "An invalid plural move applies nothing.");
  assert(canRedo(game), "Rejected plural moves preserve redo.");
});
