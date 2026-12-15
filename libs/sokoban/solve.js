const vectors = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

const vectorEntries = Object.entries(vectors);

function key([x, y]) {
  return `${x},${y}`;
}

function ordered(crates) {
  return [...crates].sort(function ([ax, ay], [bx, by]) {
    return ay - by || ax - bx;
  });
}

function stateKey(state) {
  return `${key(state.worker)}|${ordered(state.crates).map(key).join(";")}`;
}

function step([x, y], [dx, dy], mult = 1) {
  return [x + (dx * mult), y + (dy * mult)];
}

function hasCrate(state, coords) {
  return state.crates.some(function (crate) {
    return crate[0] === coords[0] && crate[1] === coords[1];
  });
}

function locate(fixtures, [x, y]) {
  return fixtures?.[y]?.[x];
}

function whatAt(state, coords) {
  return hasCrate(state, coords) ? "crate" : locate(state.fixtures, coords);
}

function empty(what) {
  return what === " " || what === ".";
}

function blocked(what) {
  return what === "#" || what === "%";
}

function solid(what) {
  return what == null || blocked(what);
}

function solved(state) {
  return JSON.stringify(ordered(state.crates)) === JSON.stringify(ordered(state.dests ?? []));
}

function move(state, direction) {
  const vector = vectors[direction];
  if (!vector) {
    return state;
  }

  const target = step(state.worker, vector);
  const beyond = step(state.worker, vector, 2);
  const targetWhat = whatAt(state, target);
  const beyondWhat = whatAt(state, beyond);

  if (blocked(targetWhat)) {
    return state;
  }

  if (targetWhat === "crate") {
    if (!empty(beyondWhat)) {
      return state;
    }

    const idx = state.crates.findIndex(function (coords) {
      return coords[0] === target[0] && coords[1] === target[1];
    });

    if (idx < 0) {
      return state;
    }

    const crates = state.crates.slice();
    crates[idx] = beyond;
    return { ...state, worker: target, crates };
  }

  return empty(targetWhat) ? { ...state, worker: target } : state;
}

function deadlocked(state) {
  for (const crate of state.crates) {
    if ((state.dests ?? []).some(function (dest) {
      return dest[0] === crate[0] && dest[1] === crate[1];
    })) {
      continue;
    }

    const up = solid(whatAt(state, step(crate, vectors.up)));
    const down = solid(whatAt(state, step(crate, vectors.down)));
    const left = solid(whatAt(state, step(crate, vectors.left)));
    const right = solid(whatAt(state, step(crate, vectors.right)));

    if ((up || down) && (left || right)) {
      return true;
    }
  }

  return false;
}

// A level may carry a cached solution discovered earlier (attributes
// solution/solved in the .sok source, arriving on the board as
// attributes, or directly as state.solution/state.solved). Replay it
// cheaply instead of searching: trust it only when every move changes
// the board and the replay ends solved — a cache from the initial
// position is simply ignored once play has moved past it, and the
// search below takes over from the current state.
function cachedMoves(state) {
  const raw = state?.solution ?? state?.solved ?? state?.attributes?.solution ?? state?.attributes?.solved;
  if (raw == null) {
    return null;
  }
  const list = typeof raw === "string" ? raw.split(/\s+/) : raw;
  const moves = [];
  let current = state;
  for (const entry of list) {
    const dirs = typeof entry === "string" ? [entry]
      : Array.isArray(entry?.details?.directions) ? entry.details.directions
      : Array.isArray(entry?.directions) ? entry.directions
      : [];
    for (const direction of dirs) {
      if (!Object.hasOwn(vectors, direction)) {
        return null;
      }
      const next = move(current, direction);
      if (next === current) {
        return null;
      }
      moves.push(direction);
      current = next;
    }
  }
  return moves.length > 0 && solved(current) ? moves : null;
}

export function solve(state) {
  const cached = cachedMoves(state);
  if (cached) {
    return {
      solved: true,
      steps: cached.length,
      moves: cached,
      explored: 0,
      deadlocked: false,
      reason: null,
      cached: true,
    };
  }

  if (deadlocked(state)) {
    return {
      solved: false,
      steps: 0,
      moves: [],
      explored: 1,
      deadlocked: true,
      reason: "Deadlocked state.",
    };
  }

  const queue = [{ state, moves: [] }];
  const seen = new Set([stateKey(state)]);
  let explored = 0;

  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    explored += 1;

    if (solved(current.state)) {
      return {
        solved: true,
        steps: current.moves.length,
        moves: current.moves,
        explored,
        deadlocked: false,
        reason: null,
      };
    }

    for (const [direction] of vectorEntries) {
      const next = move(current.state, direction);
      if (next === current.state) {
        continue;
      }

      const nextKey = stateKey(next);
      if (seen.has(nextKey)) {
        continue;
      }

      if (deadlocked(next)) {
        continue;
      }

      seen.add(nextKey);
      queue.push({
        state: next,
        moves: current.moves.concat(direction),
      });
    }
  }

  return {
    solved: false,
    steps: 0,
    moves: [],
    explored,
    deadlocked: false,
    reason: "No solution found from this state.",
  };
}
