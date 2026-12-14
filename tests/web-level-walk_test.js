import { planWalk, walkPxSteps, walkStepMs, entryPx, levelWalkEffects } from "../libs/sokoban/main/level-walk.js";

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
  equal(walkPxSteps([32, 80], [7, 1]), [[48, 80], [64, 80], [80, 80], [96, 80], [112, 80], [112, 64], [112, 48], [112, 32], [112, 16]],
    "Pixel steps advance one tile at a time, x leg before y leg, landing on the destination tile px.");
  equal(walkPxSteps([51, 45], [6, 6]).at(-1), [96, 96], "A fractional start still lands exactly on the destination tile.");
  equal(planWalk([4, 4], [4, 4]).legs, [], "Same tile needs no legs.");
  assert(planWalk(null, [0, 0]) === null && planWalk([0, 0], null) === null, "Missing endpoints cannot be planned.");
});

Deno.test("step pause is 250ms, shortened on long walks toward the total cap", () => {
  assert(walkStepMs(planWalk([0, 0], [2, 2])) === 250, "Short walks step at the resting pace.");
  const far = walkStepMs(planWalk([0, 0], [30, 30]));
  assert(far >= 50 && far < 250, "Long walks shorten the step pause toward the cap, floored at minStepMs.");
  assert(walkStepMs(planWalk([1, 1], [1, 1])) === 0, "No walk needs no pause.");
});

Deno.test("entryPx converts a screen centre to exact board-local px", () => {
  const rect = { left: 100, top: 50, width: 160, height: 160 }; // 10 cols of 16px at scale 1
  equal(entryPx(rect, 10, [185, 95]), [76, 40], "Centre maps to sprite left/top with the -9/-5 centre offsets.");
  equal(entryPx(rect, 10, [185.5, 95.25]), [76.5, 40.25], "Fractional centres stay fractional (no tile snapping)." );
});

function fakeEl() {
  const classes = new Set();
  return {
    dataset: {},
    style: {},
    classList: { add: (...cs) => cs.forEach(c => classes.add(c)), remove: (...cs) => cs.forEach(c => classes.delete(c)), contains: c => classes.has(c) },
    getBoundingClientRect: () => ({ left: 250, top: 140, width: 20, height: 20 }),
    classes,
  };
}

Deno.test("effects hide the worker before loading, reposition him hidden, then step him to the start tile", async () => {
  const boardClasses = new Set();
  const worker = fakeEl();
  worker.dataset.x = "6";
  worker.dataset.y = "6"; // born at the incoming start tile
  const board = {
    dataset: { cols: "9", rows: "9" },
    classList: { add: (...cs) => cs.forEach(c => boardClasses.add(c)), remove: (...cs) => cs.forEach(c => boardClasses.delete(c)), contains: c => boardClasses.has(c) },
    getBoundingClientRect: () => ({ left: 200, top: 100, width: 144, height: 144 }),
    querySelector: () => worker,
  };
  const seenAtLoad = [];
  const waited = [];
  const effects = levelWalkEffects({
    board,
    worker: fakeEl(),
    from: [1, 1],
    to: [6, 6],
    wait: async ms => { waited.push(ms); },
    async perform() {
      seenAtLoad.push([...boardClasses].sort().join(" "));
      return "performed";
    },
  });
  effects.hide();
  assert(boardClasses.has("fade") && boardClasses.has("level-walk") && !boardClasses.has("no-dude"),
    "Hide fades the board around the standing worker and snaps board zoom/transform transitions for the swap.");
  const result = await effects.perform();
  assert(result === "performed", "Perform returns the command result.");
  assert(seenAtLoad[0].includes("fade") && seenAtLoad[0].includes("no-dude"),
    "Worker is hidden before the new board loads, so he never flashes at the destination.");
  // Old worker centre was (260,150); on the new board (scale 1) that is
  // left/top (260-200-9, 150-100-5) — the exact spot he faded out from.
  assert(worker.style.left === "51px" && worker.style.top === "45px", "Hidden worker is repositioned to the exact entry spot.");
  assert(worker.style.transition === "", "Reposition suppresses the glide transition and clears it.");
  assert(!boardClasses.has("no-dude"), "Worker is revealed at the entry tile on the still-faded board.");
  await effects.walk();
  assert(worker.dataset.x === "6" && worker.dataset.y === "6", "Walk steps him onto the destination tile.");
  assert(worker.dataset.facing === "right", "Horizontal travel sets facing.");
  assert(!worker.classList.contains("walk"), "Walk sprite class is removed on arrival.");
  assert(waited[0] === 500, "He stands still for 500ms after the fade-out before anything loads or moves.");
  assert(waited.at(-1) === 500, "He stands still for 500ms after arriving before fade-in.");
  assert(waited.length === 10, "Hold, one pause per step, glide settle, and arrival hold.");
  assert(worker.style.left === "" && worker.style.top === "", "Inline stepping positions are handed back to the destination tile.");
  effects.show();
  assert(!boardClasses.has("fade") && boardClasses.has("fade-in"), "Show plucks fade so the board fades in around him.");
  effects.cleanup();
  assert(boardClasses.size === 0, "Cleanup clears every phase class.");
});
