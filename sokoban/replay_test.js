import _ from "../libs/atomic_/core.js";
import { init, replayWorld } from "./core.js";
import boot from "./boot.js";
import { sokoban } from "./shell.js";
import sourceCatalog from "./catalog.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function equal(actual, expected, message) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), message);
}

Deno.test("boot records parsed levels and replay reproduces the seeded world without I/O", async function () {
  const seed = init({ file: "./levels.sok", level: 0, from: 1, to: 1 });
  const original = JSON.stringify(seed);
  const game = sokoban(seed, boot, sourceCatalog());
  await _.act(game, { type: "boot" });
  const state = _.deref(game);
  assert(state.events.length === 1, "Boot must record exactly one event.");
  const event = state.events[0];
  assert(event.type === "booted", "Expected a booted record.");
  assert(event.details.levels.length > 0, "Booted must contain parsed levels.");
  assert(event.details.levels[0].fixtures != null, "Levels must be structured board data.");
  assert(state.source === null, "Raw source text must not be needed in world state.");
  assert(state.board === null, "Boot must remain separate from load.");
  equal(JSON.stringify(seed), original, "Boot must not mutate its seed.");

  // Simulate transporting the record. Replay has no adapter or file reader.
  const records = JSON.parse(JSON.stringify(state.events));
  equal(replayWorld(seed, records), state, "Recorded boot must reproduce the entire atom state.");
  const restored = sokoban(seed);
  _.actuate(restored, records[0]);
  equal(_.deref(restored), state, "Component actuation must use the same reduction.");

  // A later captured seed can retain prior history and accept only subsequent records.
  equal(replayWorld(state, []), state, "Replay from a captured state must preserve its history.");
  await _.act(game, { type: "boot" });
  const later = _.deref(game);
  equal(replayWorld(state, later.events.slice(state.events.length)), later,
    "A captured seed plus subsequent records must reproduce the later world.");
});

Deno.test("load still resolves the selected range from booted levels", async function () {
  const game = sokoban(init({ file: "./levels.sok", level: 1, from: 2, to: 2 }), boot, sourceCatalog());
  await _.act(game, { type: "boot" });
  _.act(game, { type: "load" });
  const state = _.deref(game);
  assert(state.board != null, "Load must produce a playable board.");
  assert(state.prev === null && state.next === null, "The selected single-level window must hold.");
  assert(state.events[0].type === "booted", "Load must preserve the boot record.");
});
