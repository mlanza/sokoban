import _ from "../libs/atomic_/core.js";
import { actuate, init } from "../libs/sokoban/core.js";
import { sokoban } from "../libs/sokoban/shell.js";
import load from "../libs/sokoban/load.js";

function assert(value, message) { if (!value) throw new Error(message); }

Deno.test("world move counter increments successful movement and follows Journal state", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 });
  assert(seed.moves === 0, "Initial world has a zero counter.");
  const game = sokoban(seed, load);
  await _.act(game, { type: "load" });
  const checkpoint = _.deref(game);
  _.act(game, { type: "move", details: { directions: ["up"] } });
  const moved = _.deref(game);
  assert(moved.moves === 1, "Registered move increments the counter.");
  _.act(game, { type: "move", details: { directions: ["left"] } });
  assert(_.deref(game) === moved && _.deref(game).moves === 1, "Blocked movement must not increment.");
  _.undo(game);
  assert(_.deref(game).moves === 0, "Undo restores the prior counter.");
  _.redo(game);
  assert(_.deref(game).moves === 1, "Redo restores the later counter.");
  _.compact(game);
  assert(_.deref(game).moves === 1, "Compaction preserves the counter.");
  _.act(game, { type: "reset" });
  assert(_.deref(game) === checkpoint && _.deref(game).moves === 0, "Checkpoint reset restores zero.");
  _.act(game, { type: "move", details: { directions: ["up"] } });
  _.act(game, { type: "next" });
  assert(_.deref(game).moves === 0, "A new level starts a zero counter.");
  assert(JSON.stringify(moved.events.reduce(actuate, seed)) === JSON.stringify(moved), "Folding the records reproduces the stored counter with the rest of the world.");
});

Deno.test("plural move increments the counter by the sum of its steps", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 1 });
  const game = sokoban(seed, load);
  await _.act(game, { type: "load" });
  const loaded = _.deref(game);
  _.act(game, { type: "move", details: { directions: ["up", "right"] } });
  const moved = _.deref(game);
  assert(moved.moves === 2, "One realized plural event counts each direction once.");
  assert(JSON.stringify(moved.events.reduce(actuate, seed)) === JSON.stringify(moved), "Folding reproduces the summed counter from the one plural event.");
  _.undo(game);
  assert(_.deref(game).moves === 0, "Undoing the one plural event restores the prior counter.");
  const next = actuate({ ...loaded, moves: 37, events: [] }, { type: "moved", details: { directions: ["up", "right"] } });
  assert(next.moves === 39, "Direct plural actuation sums its steps from the stored value.");
});

Deno.test("counter is incremented from its stored value, never recomputed from history", async () => {
  const game = sokoban(init({ file: "./tests/fixtures/journal.sok" }), load);
  await _.act(game, { type: "load" });
  const world = { ..._.deref(game), moves: 37, events: [] };
  const next = actuate(world, { type: "moved", details: { directions: ["up"] } });
  assert(next.moves === 38 && world.moves === 37, "Increment the existing counter without reading event history or mutating input.");
});
