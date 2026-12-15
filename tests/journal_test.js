import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { actuate, init, moves } from "../libs/sokoban/core.js";
import load from "../libs/sokoban/load.js";
import { sokoban } from "../libs/sokoban/shell.js";

function assert(value, message) { if (!value) throw new Error(message); }
function rejects(operation, message) {
  let caught;
  try { operation(); } catch (error) { caught = error; }
  assert(caught instanceof RangeError && caught.message === message, "Expected history validation error.");
}
function moveOnce(game) {
  const command = moves(_.deref(game).board).find(command => command.type === "move");
  assert(command != null, "Fixture needs a legal move.");
  _.act(game, command);
}
function assertReplay(seed, state) {
  assert(JSON.stringify(state.events.reduce(actuate, seed)) === JSON.stringify(state), "Checkpoint worlds must retain records that fold back to them.");
  assert(!(state instanceof _.Journal) && !("history" in state), "Journal must not leak.");
}

Deno.test("undo/redo restore revisions within a fresh level-entry checkpoint", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 });
  const game = sokoban(seed, load);
  await _.act(game, { type: "load" });
  const loaded = _.deref(game);
  moveOnce(game);
  const moved = _.deref(game);
  assert(_.act(game, { type: "undo" }) === loaded, "Undo returns to level entry.");
  assert(_.act(game, { type: "redo" }) === moved, "Redo restores the move.");
  _.act(game, { type: "next" });
  const selected = _.deref(game);
  assert(!_.undoable(game) && !_.redoable(game), "Selection starts a fresh Journal baseline.");
  rejects(() => _.undo(game), "Nothing to undo.");
  moveOnce(game);
  assert(_.act(game, { type: "undo" }) === selected, "Undo can reach the selected baseline.");
  rejects(() => _.undo(game), "Nothing to undo.");
  assertReplay(seed, _.deref(game));
});

Deno.test("reset reverts the entire checkpoint and flushes both undo and redo, even on a pristine board", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok" });
  const game = sokoban(seed, load);
  await _.act(game, { type: "load" });
  const checkpoint = _.deref(game);
  moveOnce(game);
  _.compact(game);
  _.act(game, { type: "reset" });
  assert(_.deref(game) === checkpoint, "Reset restores the exact world, including levels and event record.");
  assert(!_.undoable(game) && !_.redoable(game), "Reset flushes all attempt history.");
  rejects(() => _.undo(game), "Nothing to undo.");
  rejects(() => _.redo(game), "Nothing to redo.");
  moveOnce(game);
  _.undo(game);
  assert(_.redoable(game), "Fixture must have a redo branch at the pristine board.");
  _.act(game, { type: "reset" });
  assert(_.deref(game) === checkpoint && !_.redoable(game), "Pristine reset still abandons redo.");
  assertReplay(seed, _.deref(game));
});

Deno.test("rejections and no-op navigation preserve redo; a new move branches history", async () => {
  const game = sokoban(init({ file: "./tests/fixtures/journal.sok", from: 1, to: 1 }), load);
  await _.act(game, { type: "load" });
  moveOnce(game);
  _.undo(game);
  try { _.act(game, { type: "move", details: { directions: ["invalid"] } }); } catch { /* Expected rejection. */ }
  _.act(game, { type: "next" });
  assert(_.redoable(game), "Rejected moves and boundary navigation preserve redo.");
  moveOnce(game);
  assert(!_.redoable(game), "New state-changing moves discard redo.");
});

Deno.test("subscriptions and transported worlds preserve plain checkpoint state", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 });
  const game = sokoban(seed, load);
  const seen = [];
  const unsubscribe = $.sub(game, pair => seen.push(pair));
  await _.act(game, { type: "load" });
  moveOnce(game);
  _.act(game, { type: "next" });
  const checkpoint = _.deref(game);
  moveOnce(game);
  const moved = _.deref(game);
  const transported = sokoban(JSON.parse(JSON.stringify(moved)));
  assert(!_.undoable(transported), "A transported shell starts at its sole-revision floor; undo cannot cross construction.");
  _.act(transported, { type: "reset" });
  assert(JSON.stringify(_.deref(transported)) === JSON.stringify(moved), "Transported reset has no earlier revision to revert to; world and selection are unchanged.");
  _.act(game, { type: "reset" });
  assert(seen.at(-1)[0] === checkpoint && seen.at(-1)[1] === moved, "Reset publishes the restored world and prior world.");
  assert(seen.flat().every(state => state == null || !(state instanceof _.Journal)), "Subscriptions never expose Journal.");
  assertReplay(seed, checkpoint);
  unsubscribe();
});

Deno.test("plural move composes as one event and rejects whole when any step is off", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 1 });
  const game = sokoban(seed, load);
  await _.act(game, { type: "load" });
  const loaded = _.deref(game);
  const eventsBefore = loaded.events.length;
  _.act(game, { type: "move", details: { directions: ["up", "right"] } });
  const moved = _.deref(game);
  assert(moved.events.length === eventsBefore + 1, "Plural move records exactly one event.");
  assert(JSON.stringify(moved.events.at(-1).details) === JSON.stringify({ directions: ["up", "right"] }), "The realized event mirrors the command directions.");
  assertReplay(seed, moved);
  _.act(game, { type: "undo" });
  assert(_.deref(game) === loaded, "One undo steps back the whole plural command.");
  let blockedError;
  try { _.act(game, { type: "move", details: { directions: ["left", "up"] } }); } catch (error) { blockedError = error; }
  assert(blockedError instanceof RangeError, "A blocked step rejects the plural move whole.");
  assert(_.deref(game) === loaded, "A rejected plural move applies nothing.");
  let invalidError;
  try { _.act(game, { type: "move", details: { directions: ["up", "sideways"] } }); } catch (error) { invalidError = error; }
  assert(invalidError?.message === "Invalid move direction: sideways", "An invalid direction rejects the plural move.");
  assert(_.deref(game) === loaded, "An invalid plural move applies nothing.");
  assert(_.redoable(game), "Rejected plural moves preserve redo.");
});
