import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { actuate, aggregate, init } from "../libs/sokoban/core.js";
import { sokoban } from "../libs/sokoban/shell.js";
import load from "../libs/sokoban/load.js";

function assert(value, message) { if (!value) throw new Error(message); }

Deno.test("world move counter increments successful movement and follows Journal state", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 2 });
  assert(seed.moves === 0, "Initial world has a zero counter.");
  const game = sokoban(seed, load);
  await $.dispatch(game, { type: "load" });
  const checkpoint = _.deref(game);
  $.dispatch(game, { type: "move", details: { directions: ["up"] } });
  const moved = _.deref(game);
  assert(moved.moves === 1, "Registered move increments the counter.");
  $.dispatch(game, { type: "move", details: { directions: ["left"] } });
  assert(_.deref(game) === moved && _.deref(game).moves === 1, "Blocked movement must not increment.");
  $.dispatch(game, { type: "undo" });
  assert(_.deref(game).moves === 0, "Undo restores the prior counter.");
  $.dispatch(game, { type: "redo" });
  assert(_.deref(game).moves === 1, "Redo restores the later counter.");
  $.dispatch(game, { type: "compact" });
  assert(_.deref(game).moves === 1, "Compaction preserves the counter.");
  $.dispatch(game, { type: "reset" });
  assert(_.deref(game) === checkpoint && _.deref(game).moves === 0, "Checkpoint reset restores zero.");
  $.dispatch(game, { type: "move", details: { directions: ["up"] } });
  $.dispatch(game, { type: "next" });
  assert(_.deref(game).moves === 0, "A new level starts a zero counter.");
  assert(JSON.stringify(_.deref(moved.events.reduce(actuate, aggregate(seed)))) === JSON.stringify(moved), "Folding the records reproduces the stored counter with the rest of the world.");
});

Deno.test("plural move increments the counter by the sum of its steps", async () => {
  const seed = init({ file: "./tests/fixtures/journal.sok", from: 1, to: 1 });
  const game = sokoban(seed, load);
  await $.dispatch(game, { type: "load" });
  const loaded = _.deref(game);
  $.dispatch(game, { type: "move", details: { directions: ["up", "right"] } });
  const moved = _.deref(game);
  assert(moved.moves === 2, "One realized plural event counts each direction once.");
  assert(JSON.stringify(_.deref(moved.events.reduce(actuate, aggregate(seed)))) === JSON.stringify(moved), "Folding reproduces the summed counter from the one plural event.");
  $.dispatch(game, { type: "undo" });
  assert(_.deref(game).moves === 0, "Undoing the one plural event restores the prior counter.");
  const next = _.deref(actuate(aggregate({ ...loaded, moves: 37, events: [] }), { type: "moved", details: { directions: ["up", "right"] } }));
  assert(next.moves === 39, "Direct plural actuation sums its steps from the stored value.");
});

Deno.test("counter is incremented from its stored value, never recomputed from history", async () => {
  const game = sokoban(init({ file: "./tests/fixtures/journal.sok" }), load);
  await $.dispatch(game, { type: "load" });
  const world = { ..._.deref(game), moves: 37, events: [] };
  const next = _.deref(actuate(aggregate(world), { type: "moved", details: { directions: ["up"] } }));
  assert(next.moves === 38 && world.moves === 37, "Increment the existing counter without reading event history or mutating input.");
});
