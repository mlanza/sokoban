// Level-transition walk: pure planning plus the effect that plays it.
//
// Choreography is presentation only — it never reads or writes world
// state, and it drives the character with the same mechanics a
// keypress does: the real #worker element steps one tile at a time
// along left/top (the existing CSS transitions), with the walk
// sprite and data-facing. The difference is that the board is faded
// the whole time, so every object is ghosted: no collision is ever
// checked, the route is a plain orthogonal L (horizontal leg first,
// then vertical) in tile-sized pixel steps from the exact spot he
// faded out, and the character is simply on the new board walking
// to his start tile before the board fades in.

// holdMs: standstill after the board finishes fading out, before
// he moves; and again after he arrives, before the board fades in.
export const walkTiming = Object.freeze({ stepMs: 250, minStepMs: 50, maxMs: 1800, holdMs: 500 });

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const directions = {
  x: delta => delta > 0 ? "right" : "left",
  y: delta => delta > 0 ? "down" : "up",
};

// Plan an orthogonal walk from one tile to another.
// Returns null when either endpoint is missing; legs omit zero-length axes.
export function planWalk(from, to) {
  if (from == null || to == null) return null;
  const [fx, fy] = from;
  const [tx, ty] = to;
  const legs = [];
  if (tx !== fx) legs.push({ axis: "x", direction: directions.x(tx - fx), tiles: Math.abs(tx - fx) });
  if (ty !== fy) legs.push({ axis: "y", direction: directions.y(ty - fy), tiles: Math.abs(ty - fy) });
  return {
    from: [fx, fy],
    to: [tx, ty],
    legs,
    tiles: legs.reduce((sum, leg) => sum + leg.tiles, 0),
  };
}

export const TILE_PX = 16;

// Board-local pixel positions for a walk from an exact (possibly
// fractional) start to a destination tile: tile-sized steps along x
// first, then y, each step a board-local left/top in px. Stepping in
// px rather than whole tiles matters at the reveal: the entry spot
// is where he actually stood on screen, which a different-sized
// board's tile grid generally does not align to — snapping him to
// the nearest tile would displace him by up to half a tile.
export function walkPxSteps(startPx, toTile) {
  const dest = [toTile[0] * TILE_PX, toTile[1] * TILE_PX];
  const steps = [];
  let [x, y] = startPx;
  for (const axis of [0, 1]) {
    while ((axis === 0 ? x : y) !== dest[axis]) {
      const cur = axis === 0 ? x : y;
      const next = cur + Math.max(-TILE_PX, Math.min(TILE_PX, dest[axis] - cur));
      if (axis === 0) x = next; else y = next;
      steps.push([x, y]);
    }
  }
  return steps;
}

// Per-step pause while walking: stepMs, shortened on long walks so
// the total stays near maxMs (steps retarget the 300ms CSS glide
// mid-flight, so a shorter pause still reads as one smooth walk).
export function walkStepMs(plan, timing = walkTiming) {
  if (plan == null || plan.tiles === 0) return 0;
  return Math.max(timing.minStepMs, Math.min(timing.stepMs, Math.round(timing.maxMs / plan.tiles)));
}

// Board-local left/top (px) that puts the worker's centre on a
// screen point of the new board. Used once, while he is hidden, so
// revealing him lands exactly where he faded out, whatever the new
// board's size/origin. The -9/-5 offsets centre the 20px sprite
// (margins -1/-5) within its 16px tile.
export function entryPx(boardRect, cols, center) {
  const scale = boardRect.width / (cols * TILE_PX) || 1;
  return [
    (center[0] - boardRect.left) / scale - 9,
    (center[1] - boardRect.top) / scale - 5,
  ];
}

// Effects for levelTransition (reset.js) that walk the worker from
// the outgoing board to the incoming board's start tile:
//   hide()    fade the old board's tiles/crates out (.fade); the
//             worker stays, standing where he finished/solved
//   perform() hold — he stands on the faded board for holdMs —
//             then add .no-dude (worker hidden) BEFORE loading, so the
//             old worker vanishes and the new board's worker is born
//             hidden at his start tile — no flash at the destination.
//             Then, still hidden, move him to the exact screen spot
//             he faded out from (entryPx, transitions suppressed)
//             and reveal him there (.no-dude removed) on the still
//             faded board
//   walk()    step him tile by tile to the destination: walk sprite,
//             facing, and one-tile left/top steps settling onto the
//             destination tile at the end
//   show()    pluck .fade (board fades in around him) for .fade-in
//   cleanup() clear the phase classes; if perform failed before a
//             new worker rendered, the board classes still come off
//             and whatever worker exists simply becomes visible
export function levelWalkEffects({ board, worker, from, to, perform, wait = sleep }) {
  let steps = [];
  let center = null;
  let current = null;
  return {
    get plan() { return planWalk(from, to); },
    hide() {
      const rect = worker.getBoundingClientRect();
      center = [rect.left + rect.width / 2, rect.top + rect.height / 2];
      // .level-walk snaps the board's own zoom/transform transitions
      // (main.css): the incoming board may render at a different size
      // tier, and a still-animating zoom would shift/rescale the
      // board under the walking worker (and make fitBoard re-measure
      // a transient rect). The snap happens at load, while faded and
      // no-dude, so it is never seen.
      board.classList.add("level-walk", "fade");
    },
    async perform() {
      await wait(walkTiming.holdMs);
      board.classList.add("no-dude");
      const result = await perform();
      current = board.querySelector("#worker");
      if (current != null && center != null) {
        const cols = parseInt(board.dataset.cols, 10) || 1;
        const [leftPx, topPx] = entryPx(board.getBoundingClientRect(), cols, center);
        current.style.transition = "none";
        current.style.left = `${leftPx}px`;
        current.style.top = `${topPx}px`;
        void current.offsetWidth;
        current.style.transition = "";
        steps = walkPxSteps([leftPx, topPx], to);
      } else {
        steps = walkPxSteps([from[0] * TILE_PX, from[1] * TILE_PX], to);
      }
      board.classList.remove("no-dude");
      return result;
    },
    async walk() {
      if (current == null) return;
      const stepMs = walkStepMs({ tiles: steps.length });
      if (steps.length > 0) current.classList.add("walk");
      let [x, y] = steps.length > 0 ? [current.style.left === "" ? to[0] * TILE_PX : parseFloat(current.style.left), current.style.top === "" ? to[1] * TILE_PX : parseFloat(current.style.top)] : [to[0] * TILE_PX, to[1] * TILE_PX];
      for (const [nx, ny] of steps) {
        if (nx !== x) {
          current.dataset.facing = nx > x ? "right" : "left";
          current.style.left = `${nx}px`;
        }
        if (ny !== y) current.style.top = `${ny}px`;
        x = nx;
        y = ny;
        await wait(stepMs);
      }
      // Settle onto the destination tile (same px the last step
      // landed on, so handing back to data-x/data-y does not move),
      // let the final glide land, stand a holdMs beat, and only then
      // let the caller fade the board in around him.
      current.dataset.x = String(to[0]);
      current.dataset.y = String(to[1]);
      current.style.left = "";
      current.style.top = "";
      await wait(Math.max(0, 300 - stepMs));
      current.classList.remove("walk");
      await wait(walkTiming.holdMs);
    },
    show() {
      board.classList.remove("fade");
      board.classList.add("fade-in");
    },
    cleanup() {
      board.classList.remove("fade", "fade-in", "no-dude", "resetting", "level-walk");
      current?.classList.remove("walk");
    },
  };
}
