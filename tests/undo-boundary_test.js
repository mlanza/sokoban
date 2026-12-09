import _ from "../libs/atomic_/core.js";
import { init, moves } from "../sokoban/core.js";
import load from "../sokoban/load.js";
import { sokoban } from "../sokoban/shell.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function moveOnce(game) {
  _.act(game, moves(_.deref(game).board).find(command => command.type === "move"));
}

function rejectUndo(game) {
  const state = _.deref(game);
  let rejected = false;
  try {
    _.act(game, { type: "undo" });
  } catch (error) {
    rejected = error instanceof RangeError;
  }
  assert(rejected && _.deref(game) === state, "Undoing loaded must reject without changing anything.");
}

Deno.test("IActor undone dynamically marks only loaded as an undo boundary", async function () {
  const game = sokoban(init({ file: "./levels.sok" }), load);
  for (const type of ["loaded", "moved", "selected", "resetted", "compacted"]) {
    const event = { type };
    assert(_.undone(game, event) === (type !== "loaded"), "Only loaded must block undo.");
    assert(Object.keys(event).length === 1, "Policy lookup must not decorate an event.");
  }
  await _.act(game, { type: "load" });
  const loaded = _.deref(game);
  assert(!_.undoable(game), "A loaded world must not be undoable.");
  rejectUndo(game);
  moveOnce(game);
  const moved = _.deref(game);
  assert(_.undoable(game), "A move after load is undoable.");
  _.act(game, { type: "undo" });
  assert(_.deref(game) === loaded && _.redoable(game), "Undo restores loaded and preserves redo.");
  rejectUndo(game);
  assert(_.redoable(game), "Blocked boundary undo must preserve redo.");
  _.act(game, { type: "redo" });
  assert(_.deref(game) === moved, "Redo must still restore the move.");
  assert(moved.events.every(event => !("undoable" in event)), "No undo flags in recorded events.");
});

Deno.test("each new loaded record blocks traversal into earlier Journal revisions", async function () {
  const game = sokoban(init({ file: "./levels.sok" }), load);
  await _.act(game, { type: "load" });
  moveOnce(game);
  const beforeReload = _.deref(game);
  await _.act(game, { type: "load" });
  const reloaded = _.deref(game);
  assert(reloaded.events.length === beforeReload.events.length + 1, "Reload preserves the perfect record.");
  rejectUndo(game);
  moveOnce(game);
  _.act(game, { type: "undo" });
  assert(_.deref(game) === reloaded, "Undo can reach, but not cross, the latest load.");
  rejectUndo(game);
});
