import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { init, moves } from "../libs/sokoban/core.js";
import load from "../libs/sokoban/load.js";
import { sokoban } from "../libs/sokoban/shell.js";

function assert(value, message) { if (!value) throw new Error(message); }
function moveOnce(game) {
  $.dispatch(game, moves(_.deref(game).board).find(command => command.type === "move"));
}
// Behavior probe: redo, then undo back to the identical world.
function canRedo(game) {
  const state = _.deref(game);
  try { $.dispatch(game, { type: "redo" }); } catch { return false; }
  $.dispatch(game, { type: "undo" });
  assert(_.deref(game) === state, "Redo probe must restore the identical world.");
  return true;
}
function rejectUndo(game) {
  const state = _.deref(game);
  let rejected = false;
  try { $.dispatch(game, { type: "undo" }); } catch (error) { rejected = error instanceof RangeError; }
  assert(rejected && _.deref(game) === state, "Checkpoint undo must reject without mutation.");
}

Deno.test("load and selection establish checkpoint boundaries without decorating game events", async () => {
  const game = sokoban(init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 }), load);
  await $.dispatch(game, { type: "load" });
  rejectUndo(game);
  moveOnce(game);
  $.dispatch(game, { type: "next" });
  rejectUndo(game);
  const checkpoint = _.deref(game);
  moveOnce(game);
  $.dispatch(game, { type: "undo" });
  assert(_.deref(game) === checkpoint && canRedo(game), "Undo returns to checkpoint while retaining the current attempt's redo.");
  rejectUndo(game);
  assert(canRedo(game), "Blocked boundary undo does not flush redo.");
  assert(_.deref(game).events.every(event => !("undoable" in event)), "No policy fields in game events.");
});

Deno.test("reload and level selection discard older Journal history but retain prior game records", async () => {
  const game = sokoban(init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 }), load);
  await $.dispatch(game, { type: "load" });
  moveOnce(game);
  const beforeReload = _.deref(game);
  await $.dispatch(game, { type: "load" });
  assert(_.deref(game).events.length === beforeReload.events.length + 1, "Reload preserves prior recorded events.");
  rejectUndo(game);
  $.dispatch(game, { type: "next" });
  moveOnce(game);
  $.dispatch(game, { type: "prev" });
  const checkpoint = _.deref(game);
  rejectUndo(game);
  moveOnce(game);
  $.dispatch(game, { type: "reset" });
  assert(_.deref(game) === checkpoint, "Reset returns to latest level entry, not the original load.");
  assert(!canRedo(game), "Reset leaves only the baseline revision (no redo branch)." );
  rejectUndo(game);
});
