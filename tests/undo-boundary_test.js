import _ from "../libs/atomic_/core.js";
import { init, moves } from "../libs/sokoban/core.js";
import load from "../libs/sokoban/load.js";
import { sokoban } from "../libs/sokoban/shell.js";

function assert(value, message) { if (!value) throw new Error(message); }
function moveOnce(game) {
  _.act(game, moves(_.deref(game).board).find(command => command.type === "move"));
}
function rejectUndo(game) {
  const state = _.deref(game);
  let rejected = false;
  try { _.undo(game); } catch (error) { rejected = error instanceof RangeError; }
  assert(rejected && _.deref(game) === state, "Checkpoint undo must reject without mutation.");
}

Deno.test("load and selection establish checkpoint boundaries without decorating game events", async () => {
  const game = sokoban(init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 }), load);
  for (const type of ["loaded", "selected", "moved", "compacted"]) {
    const event = { type };
    assert(_.undone(game, event) === !["loaded", "selected"].includes(type), "Level entry blocks undo.");
    assert(Object.keys(event).length === 1, "No policy fields in game events.");
  }
  await _.act(game, { type: "load" });
  rejectUndo(game);
  moveOnce(game);
  _.act(game, { type: "next" });
  rejectUndo(game);
  const checkpoint = _.deref(game);
  moveOnce(game);
  _.undo(game);
  assert(_.deref(game) === checkpoint && _.redoable(game), "Undo returns to checkpoint while retaining the current attempt's redo.");
  rejectUndo(game);
  assert(_.redoable(game), "Blocked boundary undo does not flush redo.");
});

Deno.test("reload and level selection discard older Journal history but retain prior game records", async () => {
  const game = sokoban(init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 }), load);
  await _.act(game, { type: "load" });
  moveOnce(game);
  const beforeReload = _.deref(game);
  await _.act(game, { type: "load" });
  assert(_.deref(game).events.length === beforeReload.events.length + 1, "Reload preserves prior recorded events.");
  rejectUndo(game);
  _.act(game, { type: "next" });
  moveOnce(game);
  _.act(game, { type: "prev" });
  const checkpoint = _.deref(game);
  rejectUndo(game);
  moveOnce(game);
  _.act(game, { type: "reset" });
  assert(_.deref(game) === checkpoint, "Reset returns to latest level entry, not the original load.");
  assert(!_.undoable(game) && !_.redoable(game), "Reset leaves only the baseline revision.");
});
