// Level-transition walk: pure planning plus the DOM effect that plays it.
//
// Choreography is presentation only — it never reads or writes world
// state. The caller supplies the worker's tile on the outgoing board
// and its start tile on the incoming board; this module plans an
// orthogonal (Manhattan) route between them and animates a traveler
// element along it. Walls on either board are irrelevant: the board
// is faded out while he walks, so the route is a plain L — horizontal
// leg first, then vertical — never diagonal.

export const walkTiming = Object.freeze({ stepMs: 150, maxMs: 1800 });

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

// Total walk time: stepMs per tile, capped so a far-apart pair of
// start tiles on large boards does not stall the transition.
export function walkDurationMs(plan, timing = walkTiming) {
  if (plan == null) return 0;
  return Math.min(plan.tiles * timing.stepMs, timing.maxMs);
}

// Split a plan's duration across its legs, proportional to tile count.
export function legDurationsMs(plan, timing = walkTiming) {
  if (plan == null || plan.tiles === 0) return [];
  const total = walkDurationMs(plan, timing);
  return plan.legs.map(leg => Math.round(total * leg.tiles / plan.tiles));
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Play a tile plan on a traveler element, in board-local pixels.
// legsPx: [{axis, direction, deltaPx, ms}] — delta added to the
// element's inline left/top. The element only needs the small surface
// used here (style, classList, setAttribute), so tests can fake it.
// Resolves when the final leg's CSS transition has had time to land.
const TILE_PX = 16;

// Effects for levelTransition (reset.js) that walk the worker from the
// outgoing board to the incoming board's start tile:
//   hide()    fade the old board's tiles/crates out; the worker stays
//   perform() detach the worker node (the traveler), run the level
//             command, then reattach it over the new board at the
//             screen spot it occupied before the swap, with the new
//             board's real worker hidden (CSS: .level-walking)
//   walk()    animate the traveler orthogonally to the destination
//             tile, then settle it onto that tile's CSS position
//   show()    fade the new board in around the standing traveler
//   cleanup() drop the traveler; the real worker it coincides with
//             is revealed in its place
// Pixel positions are computed from bounding rects at perform time,
// so different board sizes/centring between levels do not offset
// the walk. If perform fails before a new worker renders, cleanup
// restores the traveler as #worker rather than losing the character.
export function levelWalkEffects({ board, worker, from, to, perform }) {
  const plan = planWalk(from, to);
  let traveler = null;
  let startCenter = null;
  let legsPx = [];
  return {
    plan,
    hide() {
      const rect = worker.getBoundingClientRect();
      startCenter = [rect.left + rect.width / 2, rect.top + rect.height / 2];
      board.classList.add("level-fading");
    },
    async perform() {
      traveler = worker;
      traveler.removeAttribute("id");
      traveler.classList.add("traveler");
      traveler.remove();
      const result = await perform();
      board.appendChild(traveler);
      board.classList.remove("level-fading");
      board.classList.add("level-walking");
      const rect = board.getBoundingClientRect();
      const cols = parseInt(board.dataset.cols, 10) || 1;
      const scale = rect.width / (cols * TILE_PX) || 1;
      // Inline left/top are board-local px; the worker sprite is
      // offset within its tile by its margins (-1/-5, half of 20px
      // sprite in a 16px tile), hence the 9/5 centre adjustments.
      const startLeft = (startCenter[0] - rect.left) / scale - 9;
      const startTop = (startCenter[1] - rect.top) / scale - 5;
      const destLeft = to[0] * TILE_PX;
      const destTop = to[1] * TILE_PX;
      const dxPx = destLeft - startLeft;
      const dyPx = destTop - startTop;
      // Duration follows the tile plan; a same-tile pair on boards of
      // different sizes can still need a short glide, so fall back to
      // the pixel distance when the plan has no tiles.
      const tiles = Math.max(plan.tiles, Math.round(Math.abs(dxPx) / TILE_PX) + Math.round(Math.abs(dyPx) / TILE_PX));
      const totalMs = walkDurationMs({ tiles });
      const legMs = px => tiles === 0 ? 0 : Math.round(totalMs * Math.abs(px) / TILE_PX / tiles);
      legsPx = [];
      if (dxPx !== 0) legsPx.push({ axis: "x", direction: dxPx > 0 ? "right" : "left", deltaPx: dxPx, ms: legMs(dxPx) });
      if (dyPx !== 0) legsPx.push({ axis: "y", direction: dyPx > 0 ? "down" : "up", deltaPx: dyPx, ms: legMs(dyPx) });
      traveler.style.left = `${startLeft}px`;
      traveler.style.top = `${startTop}px`;
      void board.offsetWidth;
      return result;
    },
    async walk() {
      await animateWalk(traveler, legsPx);
      traveler.setAttribute("data-x", to[0]);
      traveler.setAttribute("data-y", to[1]);
      traveler.style.left = "";
      traveler.style.top = "";
    },
    show() {
      board.classList.remove("level-walking");
      board.classList.add("level-fading-in");
    },
    cleanup() {
      if (traveler != null && !traveler.isConnected && board.querySelector("#worker") == null) {
        traveler.setAttribute("id", "worker");
        traveler.classList.remove("traveler");
        board.appendChild(traveler);
      } else {
        traveler?.remove();
      }
      board.classList.remove("level-fading", "level-walking", "level-fading-in", "resetting");
    },
  };
}

export async function animateWalk(element, legsPx, wait = sleep) {
  if (element == null || legsPx.length === 0) return;
  let x = parseFloat(element.style.left) || 0;
  let y = parseFloat(element.style.top) || 0;
  element.classList.add("walk");
  try {
    for (const leg of legsPx) {
      if (leg.axis === "x") {
        element.setAttribute("data-facing", leg.direction === "left" ? "left" : "right");
        x += leg.deltaPx;
        element.style.transition = `left ${leg.ms}ms linear`;
        element.style.left = `${x}px`;
      } else {
        y += leg.deltaPx;
        element.style.transition = `top ${leg.ms}ms linear`;
        element.style.top = `${y}px`;
      }
      await wait(leg.ms);
    }
  } finally {
    element.classList.remove("walk");
    element.style.transition = "";
  }
}
