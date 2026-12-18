// Push-based Sokoban solver. The functional core stays pure: every helper
// reads structured board data and returns fresh values.
//
// Search states are crate configurations plus the worker's reachable region
// (normalized to a canonical representative). Edges are pushes; the walk to
// the pushing side is only expanded when a solution is replayed into moves.

const vectors = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

const vectorEntries = Object.entries(vectors);
const BIG = 1e9;

function key([x, y]) {
  return `${x},${y}`;
}

function same([ax, ay], [bx, by]) {
  return ax === bx && ay === by;
}

function step([x, y], [dx, dy], mult = 1) {
  return [x + (dx * mult), y + (dy * mult)];
}

function ordered(crates) {
  return [...crates].sort(function ([ax, ay], [bx, by]) {
    return ay - by || ax - bx;
  });
}

function stateKey(regionKey, crates) {
  return `${regionKey}|${ordered(crates).map(key).join(";")}`;
}

function locate(fixtures, [x, y]) {
  return fixtures?.[y]?.[x];
}

function open(fixtures, coords) {
  const what = locate(fixtures, coords);
  return what === " " || what === ".";
}

function solvedCrates(crates, dests) {
  if (crates.length !== dests.length) {
    return false;
  }
  const cratesAt = new Set(crates.map(key));
  return dests.every(function (dest) {
    return cratesAt.has(key(dest));
  });
}

// Distances a crate needs to reach one goal, with the worker standing on the
// far side of every push. Computed backwards from the goal; also defines the
// live squares for dead-square pruning.
function pullDistances(fixtures, goal) {
  const distances = new Map([[key(goal), 0]]);
  const queue = [goal];

  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i];
    const distance = distances.get(key(pos));

    for (const [, vector] of vectorEntries) {
      const prev = step(pos, vector, -1);
      const behind = step(pos, vector, -2);
      if (!open(fixtures, prev) || !open(fixtures, behind) || distances.has(key(prev))) {
        continue;
      }
      distances.set(key(prev), distance + 1);
      queue.push(prev);
    }
  }

  return distances;
}

// A 2x2 block of walls/crates freezes every crate inside it. If any frozen
// crate is not home, the state cannot be solved.
function frozen(crates, fixtures, destsAt) {
  const cratesAt = new Set(crates.map(key));

  for (const [x, y] of crates) {
    for (const [ox, oy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const cells = [
        [x + ox, y + oy],
        [x + ox + 1, y + oy],
        [x + ox, y + oy + 1],
        [x + ox + 1, y + oy + 1],
      ];
      const solid = cells.every(function (cell) {
        return !open(fixtures, cell) || cratesAt.has(key(cell));
      });
      if (!solid) {
        continue;
      }
      const inside = cells.filter(function (cell) {
        return cratesAt.has(key(cell));
      });
      if (inside.length > 0 && inside.some(function (cell) {
        return !destsAt.has(key(cell));
      })) {
        return true;
      }
    }
  }

  return false;
}

function dead(crates, fixtures, destsAt, live) {
  if (crates.some(function (crate) {
    return !live.has(key(crate));
  })) {
    return true;
  }
  return frozen(crates, fixtures, destsAt);
}

// Worker region ignoring crate interiors: tiles, BFS parents and the
// canonical representative used for state deduplication.
function region(fixtures, crates, worker) {
  const cratesAt = new Set(crates.map(key));
  const start = key(worker);
  const seen = new Set([start]);
  const parent = new Map();
  const queue = [worker];
  let rep = worker;

  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i];
    if (pos[1] < rep[1] || (pos[1] === rep[1] && pos[0] < rep[0])) {
      rep = pos;
    }

    for (const [direction, vector] of vectorEntries) {
      const next = step(pos, vector);
      const nextKey = key(next);
      if (seen.has(nextKey) || cratesAt.has(nextKey) || !open(fixtures, next)) {
        continue;
      }
      seen.add(nextKey);
      parent.set(nextKey, { from: key(pos), direction });
      queue.push(next);
    }
  }

  return { rep, repKey: key(rep), seen, parent };
}

function directionsTo(parent, fromKey, toKey) {
  if (fromKey === toKey) {
    return [];
  }
  const directions = [];
  let current = toKey;

  while (current !== fromKey) {
    const entry = parent.get(current);
    if (entry == null) {
      return null;
    }
    directions.push(entry.direction);
    current = entry.from;
  }

  return directions.reverse();
}

// Minimum-cost assignment (Hungarian algorithm) for a square cost matrix.
function matching(cost) {
  const n = cost.length;
  if (n === 0) {
    return 0;
  }

  const u = new Array(n + 1).fill(0);
  const v = new Array(n + 1).fill(0);
  const p = new Array(n + 1).fill(0);
  const way = new Array(n + 1).fill(0);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(n + 1).fill(Infinity);
    const used = new Array(n + 1).fill(false);

    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;

      for (let j = 1; j <= n; j++) {
        if (used[j]) {
          continue;
        }
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }

      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }

      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  let total = 0;
  for (let j = 1; j <= n; j++) {
    total += cost[p[j] - 1][j - 1];
  }
  return total;
}

// Admissible-ish lower bound: minimum pushes to match crates to goals,
// ignoring crate-crate interactions.
function heuristic(crates, destMaps) {
  const n = Math.max(crates.length, destMaps.length);
  if (n === 0) {
    return 0;
  }

  const cost = [];
  for (let i = 0; i < n; i++) {
    const row = [];
    for (let j = 0; j < n; j++) {
      if (i >= crates.length || j >= destMaps.length) {
        row.push(0);
        continue;
      }
      const distance = destMaps[j].get(key(crates[i]));
      row.push(distance == null ? BIG : distance);
    }
    cost.push(row);
  }

  return matching(cost);
}

function makeHeap(compare) {
  return { items: [], compare };
}

function heapPush(heap, item) {
  const items = heap.items;
  items.push(item);
  let i = items.length - 1;

  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap.compare(items[parent], item) <= 0) {
      break;
    }
    items[i] = items[parent];
    i = parent;
  }
  items[i] = item;
}

function heapPop(heap) {
  const items = heap.items;
  const top = items[0];
  const last = items.pop();

  if (items.length > 0) {
    let i = 0;
    while (true) {
      const left = (i * 2) + 1;
      const right = left + 1;
      let best = i;
      if (left < items.length && heap.compare(items[left], items[best]) < 0) {
        best = left;
      }
      if (right < items.length && heap.compare(items[right], items[best]) < 0) {
        best = right;
      }
      if (best === i) {
        break;
      }
      [items[i], items[best]] = [items[best], items[i]];
      i = best;
    }
    items[i] = last;
  }

  return top;
}

// Replay the push chain against the real board, expanding each push into the
// shortest walk to the pushing side.
function replay(state, chain) {
  const fixtures = state.fixtures ?? [];
  let crates = (state.crates ?? []).map(function ([x, y]) {
    return [x, y];
  });
  let worker = state.worker;
  const moves = [];

  for (const push of chain) {
    const reach = region(fixtures, crates, worker);
    const stand = step(push.from, vectors[push.direction], -1);
    const walk = directionsTo(reach.parent, key(worker), key(stand));
    if (walk == null) {
      return null;
    }
    moves.push(...walk, push.direction);
    crates = crates.map(function (crate) {
      return same(crate, push.from) ? step(crate, vectors[push.direction]) : crate;
    });
    worker = push.from;
  }

  return moves;
}

function solution(state, chain, explored) {
  const moves = replay(state, chain);
  if (moves == null) {
    return {
      solved: false,
      steps: 0,
      moves: [],
      pushes: 0,
      explored,
      deadlocked: false,
      reason: "Could not replay the solution.",
    };
  }
  return {
    solved: true,
    steps: moves.length,
    moves,
    pushes: chain.length,
    explored,
    deadlocked: false,
    reason: null,
  };
}

export function solveV2(state, { maxNodes = 200000 } = {}) {
  const fixtures = state.fixtures ?? [];
  const dests = state.dests ?? [];
  const crates = state.crates ?? [];
  const destsAt = new Set(dests.map(key));
  const destMaps = dests.map(function (dest) {
    return pullDistances(fixtures, dest);
  });
  const live = new Set();
  for (const distances of destMaps) {
    for (const square of distances.keys()) {
      live.add(square);
    }
  }

  if (solvedCrates(crates, dests)) {
    return {
      solved: true,
      steps: 0,
      moves: [],
      pushes: 0,
      explored: 0,
      deadlocked: false,
      reason: null,
    };
  }

  if (dead(crates, fixtures, destsAt, live)) {
    return {
      solved: false,
      steps: 0,
      moves: [],
      pushes: 0,
      explored: 1,
      deadlocked: true,
      reason: "Deadlocked state.",
    };
  }

  const start = region(fixtures, crates, state.worker);
  const startH = heuristic(crates, destMaps);
  const nodes = [{
    crates,
    worker: state.worker,
    g: 0,
    parent: null,
    push: null,
  }];
  const seen = new Map([[stateKey(start.repKey, crates), 0]]);
  const heap = makeHeap(function (a, b) {
    return a.f - b.f || a.h - b.h || a.seq - b.seq;
  });
  heapPush(heap, { index: 0, f: startH, h: startH, g: 0, seq: 0 });

  let seq = 1;
  let explored = 0;

  while (heap.items.length > 0 && explored < maxNodes) {
    const entry = heapPop(heap);
    const node = nodes[entry.index];
    if (entry.g !== node.g) {
      continue;
    }

    explored += 1;

    if (solvedCrates(node.crates, dests)) {
      const chain = [];
      for (let i = entry.index; nodes[i].push != null; i = nodes[i].parent) {
        chain.push(nodes[i].push);
      }
      chain.reverse();
      return solution(state, chain, explored);
    }

    const reach = region(fixtures, node.crates, node.worker);
    const cratesAt = new Set(node.crates.map(key));

    for (const crate of node.crates) {
      for (const [direction, vector] of vectorEntries) {
        const stand = step(crate, vector, -1);
        const target = step(crate, vector);

        if (!reach.seen.has(key(stand)) || !open(fixtures, target) || cratesAt.has(key(target))) {
          continue;
        }

        const nextCrates = node.crates.map(function (coords) {
          return same(coords, crate) ? target : coords;
        });
        if (dead(nextCrates, fixtures, destsAt, live)) {
          continue;
        }

        const h = heuristic(nextCrates, destMaps);
        if (h >= BIG) {
          continue;
        }

        const nextRegion = region(fixtures, nextCrates, crate);
        const nextKey = stateKey(nextRegion.repKey, nextCrates);
        const g = node.g + 1;
        const previous = seen.get(nextKey);
        if (previous != null && previous <= g) {
          continue;
        }
        seen.set(nextKey, g);

        const index = nodes.length;
        nodes.push({
          crates: nextCrates,
          worker: crate,
          g,
          parent: entry.index,
          push: { from: crate, direction },
        });
        heapPush(heap, { index, f: g + h, h, g, seq: seq++ });
      }
    }
  }

  return {
    solved: false,
    steps: 0,
    moves: [],
    pushes: 0,
    explored,
    deadlocked: false,
    reason: explored >= maxNodes ? "Search limit reached." : "No solution found from this state.",
  };
}
