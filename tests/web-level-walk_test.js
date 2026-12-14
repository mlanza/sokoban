import { planWalk, walkDurationMs, legDurationsMs, animateWalk, walkTiming } from "../libs/sokoban/main/level-walk.js";

function assert(value, message) {
  if (!value) throw new Error(message);
}
function equal(actual, expected, message) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${message} (got ${JSON.stringify(actual)})`);
}

Deno.test("walk plan is an orthogonal L: horizontal leg first, then vertical", () => {
  const plan = planWalk([2, 5], [7, 1]);
  equal(plan.legs, [
    { axis: "x", direction: "right", tiles: 5 },
    { axis: "y", direction: "up", tiles: 4 },
  ], "Plan must move along x before y with signed directions.");
  assert(plan.tiles === 9, "Tile count is the Manhattan distance.");
  equal(planWalk([4, 4], [4, 4]).legs, [], "Same tile needs no legs.");
  equal(planWalk([4, 4], [1, 4]).legs, [{ axis: "x", direction: "left", tiles: 3 }], "Pure horizontal walk has one leg.");
  assert(planWalk(null, [0, 0]) === null && planWalk([0, 0], null) === null, "Missing endpoints cannot be planned.");
});

Deno.test("walk duration scales per tile and is capped", () => {
  assert(walkDurationMs(planWalk([0, 0], [3, 1])) === 4 * walkTiming.stepMs, "Duration is stepMs times Manhattan tiles.");
  assert(walkDurationMs(planWalk([0, 0], [30, 30])) === walkTiming.maxMs, "Far-apart starts cap at maxMs instead of stalling.");
  assert(walkDurationMs(planWalk([1, 1], [1, 1])) === 0, "No walk takes no time.");
  assert(walkDurationMs(null) === 0, "No plan takes no time.");
  const durations = legDurationsMs(planWalk([0, 0], [3, 1]));
  assert(durations.length === 2 && Math.abs(durations[0] + durations[1] - walkDurationMs(planWalk([0, 0], [3, 1]))) <= 1,
    "Leg durations partition the total duration.");
});

Deno.test("animateWalk plays legs in order, faces travel, and cleans up its transition", async () => {
  const waited = [];
  const classes = new Set();
  const attrs = {};
  const el = {
    style: { left: "32px", top: "80px" },
    classList: { add: c => classes.add(c), remove: c => classes.delete(c) },
    setAttribute: (k, v) => { attrs[k] = v; },
  };
  await animateWalk(el, [
    { axis: "x", direction: "left", deltaPx: -48, ms: 450 },
    { axis: "y", direction: "up", deltaPx: -64, ms: 600 },
  ], async ms => { waited.push(ms); });
  equal(waited, [450, 600], "Each leg is awaited before the next begins.");
  assert(el.style.left === "-16px" && el.style.top === "16px", "Legs accumulate onto inline positions.");
  assert(attrs["data-facing"] === "left", "Horizontal travel sets facing.");
  assert(!classes.has("walk") && el.style.transition === "", "Walk class and inline transition are removed afterwards.");
  await animateWalk(null, [{ axis: "x", direction: "right", deltaPx: 16, ms: 1 }], async () => {});
});
