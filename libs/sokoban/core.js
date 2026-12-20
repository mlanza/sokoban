import _ from "../atomic_/core.js";
import { solve } from "./solve.js";

export { solve };

const b = "#";
const g = " ";
const w = "%";
const x = ".";
const bb = "back-building";
const gw = "ground-water";
const _nil = null;

function tileAt(fixtures, coords) {
  const [x, y] = coords;
  return fixtures?.[y]?.[x];
}

export function backWall(fixtures, coords) {
  const [cx, cy] = coords;
  return tileAt(fixtures, coords) === b && tileAt(fixtures, [cx, cy + 1]) !== b;
}

export function tile(what, fixturesOrAbove, coordsOrBelow) {
  if (what == null) {
    return what;
  }

  if (Array.isArray(coordsOrBelow)) {
    const fixtures = fixturesOrAbove;
    const [cx, cy] = coordsOrBelow;
    const above = tileAt(fixtures, [cx, cy - 1]);
    return what === b
      ? (backWall(fixtures, [cx, cy]) ? bb : "building")
      : what === w
        ? (_.includes([g, x], above) ? gw : "water")
        : what === g
          ? "ground"
          : what === x
            ? "dest"
            : what === _nil
              ? "void"
              : what;
  }

  const above = fixturesOrAbove;
  const below = coordsOrBelow;
  return what === b
    ? (below === b ? bb : "building")
    : what === w
      ? (_.includes([g, x], above) ? gw : "water")
      : what === g
        ? "ground"
        : what === x
          ? "dest"
          : what === _nil
            ? "void"
            : what;
}

export const empty = _.partial(_.includes, [g, x]);
export const blocked = _.partial(_.includes, [b, w]);
export const isDest = what => what === x;

export function contents(fixtures) {
  return _.filter(function ({ what }) {
    return what != null;
  }, _.flatten(_.mapIndexed(function (y, row) {
    return _.mapIndexed(function (x, what) {
      const coords = [x, y];
      return { what, coords };
    }, row);
  }, fixtures)));
}

const ordered = _.sort(_.asc(_.first), _.asc(_.second), _);
export const dests = _.pipe(_.get(_, "fixtures"), contents, _.filter(function ({ what }) {
  return isDest(what);
}, _), _.mapa(_.get(_, "coords"), _), ordered);

function structureToken(token, state, x, y) {
  switch (token) {
    case '#':
    case '%':
    case '.':
    case ' ':
      return token;
    case '@':
      state.worker = [x, y];
      return ' ';
    case '+':
      state.worker = [x, y];
      return '.';
    case '$':
      state.crates.push([x, y]);
      return ' ';
    case '*':
      state.crates.push([x, y]);
      return '.';
    default:
      return token;
  }
}

function splay(data, state) {
  return Array.isArray(data) ? data.map(function (row, y) {
    return Array.from(String(row), function (token, x) {
      return structureToken(token, state, x, y);
    });
  }) : [];
}

function expand(rows) {
  const rows1 = Array.isArray(rows) ? rows : [];
  const width = rows1.reduce(function (max, row) {
    return Math.max(max, Array.isArray(row) ? row.length : 0);
  }, 0) + 2;
  const pad = Array.from({ length: width }, () => null);

  return [
    pad.slice(),
    ...rows1.map(function (row) {
      const row1 = Array.isArray(row) ? row : [];
      const fill = Array.from({ length: Math.max(0, width - row1.length - 2) }, () => null);
      return [null, ...row1, ...fill, null];
    }),
    pad.slice(),
  ];
}

function inBounds(rows, x, y) {
  return y >= 0 && y < rows.length && x >= 0 && x < rows[y].length;
}

function neighbors([x, y]) {
  return [
    [x, y - 1],
    [x + 1, y],
    [x, y + 1],
    [x - 1, y],
  ];
}

function flood(rows) {
  const board = Array.isArray(rows) ? rows.map(function (row) {
    return Array.isArray(row) ? row.slice() : [];
  }) : [];
  const queue = [];
  const seen = new Set();

  function key(x, y) {
    return `${x},${y}`;
  }

  function enqueue(x, y) {
    if (!inBounds(board, x, y)) {
      return;
    }
    const k = key(x, y);
    if (seen.has(k)) {
      return;
    }
    seen.add(k);
    queue.push([x, y]);
  }

  if (board.length === 0) {
    return board;
  }

  const lastRow = board.length - 1;
  for (let x = 0; x < board[0].length; x++) {
    enqueue(x, 0);
    enqueue(x, lastRow);
  }

  for (let y = 1; y < lastRow; y++) {
    enqueue(0, y);
    enqueue(board[y].length - 1, y);
  }

  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i];
    const [x, y] = pos;

    if (board[y][x] !== null) {
      continue;
    }

    for (const [nx, ny] of neighbors(pos)) {
      if (inBounds(board, nx, ny) && board[ny][nx] === ' ') {
        board[ny][nx] = null;
        enqueue(nx, ny);
      }
    }
  }

  return board;
}

function trim(rows) {
  const rows1 = Array.isArray(rows) ? rows : [];
  if (rows1.length <= 2) {
    return [];
  }

  return rows1.slice(1, -1).map(function (row) {
    return Array.isArray(row) ? row.slice(1, -1) : [];
  });
}

const structureFixtures = _.comp(trim, flood, expand);

function structureLevelData(data) {
  const state = {
    worker: null,
    crates: [],
    fixtures: [],
  };

  state.fixtures = structureFixtures(splay(data, state));
  return state;
}

function stripLevel(level) {
  const { attributes = {}, ...rest } = level;
  const { source, skin, ...attrs } = attributes;
  return {
    ...rest,
    ...(source == null ? {} : { source }),
    ...(skin == null ? {} : { skin }),
    attributes: attrs,
  };
}

function withStructuredData(level) {
  const { data = [], ...rest } = level;
  return {
    ...rest,
    ...structureLevelData(data),
  };
}

export const structureLevel = _.comp(withStructuredData, stripLevel);

export function structureSok(model) {
  const fallback = model.attributes?.source;
  const skinFallback = model.attributes?.skin;
  return {
    ...model,
    levels: _.toArray(model.levels).map(level => structureLevel({
      ...level,
      attributes: {
        ...(fallback === undefined ? {} : { source: fallback }),
        ...(skinFallback === undefined ? {} : { skin: skinFallback }),
        ...(level.attributes ?? {}),
      },
    })),
  };
}

function pick(levels, index) {
  return _.get(levels, index, null);
}

export function levelAt(levels, index) {
  return _.maybe(pick(levels, index), add({dests}), verify);
}

export function surrounding(levels, index) {
  return {
    prev: pick(levels, index - 1) == null ? null : index - 1,
    next: pick(levels, index + 1) == null ? null : index + 1,
  };
}

export function init({ file = null, level = 0, from = null, to = null, prev = null, next = null } = {}) {
  return {
    file,
    title: null,
    level,
    from,
    to,
    prev,
    next,
    source: null,
    levels: null,
    board: null,
    moves: 0,
    events: [],
  };
}

function solvable({ crates, dests }) {
  return _.count(crates) === _.count(dests);
}

export function solved({ crates, dests }) {
  return _.eq(ordered(crates), dests);
}

export function status(state) {
  const dests1 = state.dests ?? dests(state);
  return {
    solved: solved(state),
    worker: state.worker,
    crates: state.crates.length,
    dests: dests1.length,
    match: state.crates.length === dests1.length,
  };
}

// Query Support
const vectors = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

const vectorEntries = Object.entries(vectors);
const vectorOrder = Object.keys(vectors);

function key([x, y]) {
  return `${x},${y}`;
}

function stateKey(state) {
  return `${key(state.worker)}|${ordered(state.crates).map(key).join(";")}`;
}

function step([x, y], [dx, dy], mult = 1) {
  return [x + (dx * mult), y + (dy * mult)];
}

function whatAt(state, coords) {
  return _.detect(_.eq(_, coords), state.crates) ? "crate" : locate(state.fixtures, coords);
}

function walkable(what) {
  return empty(what);
}

function solid(what) {
  return what == null || blocked(what);
}

function applyMove(state, direction) {
  const vector = _.get(vectors, direction, null);
  if (vector == null) {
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

    const idx = _.detectIndex(function (coords) {
      return _.eq(coords, target);
    }, state.crates);

    if (idx == null) {
      return state;
    }

    return _.chain(state,
      _.assoc(_, "worker", target),
      _.update(_, "crates", function (crates) {
        return _.assoc(crates, idx, beyond);
      }));
  }

  return empty(targetWhat) ? _.assoc(state, "worker", target) : state;
}

// Compacted snapshots retain the perfect event record, including loaded levels.
export function levelsOf(state) {
  return state.levels ?? state.events?.findLast(event => event.type === "loaded")?.details.levels ?? null;
}

export function selection(state, level = state.level) {
  const levels = levelsOf(state);
  if (levels == null) {
    throw new Error("No levels available.");
  }
  const first = state.from == null ? 0 : state.from - 1;
  const last = state.to == null ? levels.length - 1 : state.to - 1;
  if (!Number.isInteger(level) || level < first || level > last) {
    return null;
  }
  const board = levelAt(levels, level);
  if (board == null) {
    return null;
  }
  return {
    level,
    board,
    prev: level > first && levels[level - 1] != null ? level - 1 : null,
    next: level < last && levels[level + 1] != null ? level + 1 : null,
  };
}

function selectWorld(state, level) {
  const selected = selection(state, level);
  if (selected == null) {
    throw new Error(`Invalid level: ${level}`);
  }
  return { ...state, ...selected, moves: 0 };
}

// Actuate over the Journal (the IActor actuate): the single fold pulling
// every event realization together — loaded/selected establish a level's
// board, moved advances the active board, compacted drops top-level
// collections (board stepping stays private, applyMove). Folds the event
// into the current world, appends it to the world's record, fmaps the
// result in as the new Journal revision, and flushes on level changes.
export function actuate(journal, event) {
  const state = _.deref(journal);
  let next;
  switch (event.type) {
    case "loaded":
      next = selectWorld({ ...state, levels: event.details.levels, title: event.details.title ?? state.title ?? null }, state.level);
      break;
    case "selected":
      next = selectWorld(state, event.details.level);
      break;
    case "resetted":
      next = selectWorld(state, state.level);
      break;
    case "moved":
      if (state.board == null) {
        throw new Error("No board loaded.");
      }
      {
        // Each step actuates (or not) on its own; the counter sums the steps that actually moved, tallied as the worker location is recorded.
        const steps = Array.isArray(event.details?.directions) ? event.details.directions : [];
        let board = state.board;
        let increments = 0;
        for (const stepDirection of steps) {
          const stepped = applyMove(board, stepDirection);
          if (stepped !== board) increments += 1;
          board = stepped;
        }
        next = { ...state, board, moves: (state.moves ?? 0) + increments };
      }
      break;
    case "compacted":
      next = _.dissoc(state, "source", "levels", "prev", "next");
      break;
    default:
      throw new Error(`Unsupported world event: ${event.type}`);
  }
  next = { ...next, events: (state.events ?? []).concat([event]) };
  const revised = _.fmap(journal, () => next);
  return _.includes(levelChanges, event.type) ? _.flush(revised) : revised;
}

// Level-change events seal history: actuating one flushes the Journal to
// the new world, and undo refuses to reverse past one. Policy lives here,
// beside the rules — the fold composition is fmap, then flush on seal.
const levelChanges = ["loaded", "selected"];

// The aggregate is the Journal itself — the one extra layer, holding the
// current world plus its meta-history. No wrapper container: commands —
// undo/redo/reset included — are sent into act over the Journal, and the
// shell only swaps Journals through it.
export function aggregate(seed) {
  return _.journal(seed);
}

function undoable(journal) {
  const type = _.deref(journal).events?.at(-1)?.type;
  return _.undoable(journal) && !_.includes(levelChanges, type);
}

// The act half of the actor pair over the Journal, pure apart from
// throwing on rejection, like backgammon's act: validate a command
// against the current world, translate it into its past-tense event, and
// fold it (each domain case ends by calling actuate); undo/redo/reset are
// ordinary commands here, guarded by the Journal predicates and folded
// as cursor moves/flush. An accepted no-op returns the Journal unchanged.
// Effects arrive as facts in the command (load carries adapter-supplied
// levels), so the core performs no I/O.
export function act(journal, command) {
  const { type, details } = command ?? {};
  const state = _.deref(journal);
  switch (type) {
    case "undo":
      if (!undoable(journal)) {
        throw new RangeError("Nothing to undo.");
      }
      return _.undo(journal);
    case "redo":
      if (!_.redoable(journal)) {
        throw new RangeError("Nothing to redo.");
      }
      return _.redo(journal);
    case "reset":
      return _.comp(_.flush, _.revert)(journal);
    case "load": {
      const levels = details?.levels;
      if (levels == null) {
        throw new Error("Load requires levels.");
      }
      return actuate(journal, { type: "loaded", details: { levels, title: details?.title ?? null } });
    }
    case "move": {
      // Moves always carry directions, an array even for a single step.
      const directions = details?.directions;
      if (!Array.isArray(directions) || directions.length === 0) {
        throw new Error("Move requires at least one direction.");
      }
      for (const direction of directions) {
        if (vectors[direction] == null) {
          throw new Error(`Invalid move direction: ${direction}`);
        }
      }
      if (state.board == null) {
        throw new Error("No board loaded.");
      }
      // Compose the whole command against the board first: any blocked step rejects a multi-step move whole, before anything is recorded. A single blocked step is an accepted no-op.
      let board = state.board;
      for (const direction of directions) {
        const next = applyMove(board, direction);
        if (next === board) {
          if (directions.length > 1) throw new RangeError("Move made no change.");
          return journal;
        }
        board = next;
      }
      return actuate(journal, { type: "moved", details: { directions: [...directions] } });
    }
    case "next":
    case "prev": {
      const level = state.level + (type === "next" ? 1 : -1);
      if (selection(state, level) == null) {
        return journal;
      }
      return actuate(journal, { type: "selected", details: { level } });
    }
    case "compact":
      if (!["source", "levels", "prev", "next"].some(key => key in state)) {
        return journal;
      }
      return actuate(journal, { type: "compacted" });
    default:
      throw new Error(`Invalid command: ${type}`);
  }
}

function walkTiles(state) {
  const origin = state.worker;
  const queue = [origin];
  const seen = new Set([key(origin)]);
  const tiles = [];

  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i];
    tiles.push(pos);

    for (const [, vector] of vectorEntries) {
      const next = step(pos, vector);
      const nextKey = key(next);
      if (seen.has(nextKey) || !walkable(whatAt(state, next))) {
        continue;
      }
      seen.add(nextKey);
      queue.push(next);
    }
  }

  return tiles.sort(function ([ax, ay], [bx, by]) {
    return ay - by || ax - bx;
  });
}

export function reachable(state) {
  const tiles = walkTiles(state);
  return {
    origin: state.worker,
    count: tiles.length,
    tiles,
  };
}

export function path(state, target) {
  const origin = state.worker;
  const originKey = key(origin);
  const targetKey = key(target);

  if (targetKey !== originKey && !walkable(whatAt(state, target))) {
    return {
      from: origin,
      to: target,
      reachable: false,
      distance: null,
      directions: [],
      path: [],
    };
  }

  const queue = [origin];
  const seen = new Set([originKey]);
  const parent = new Map();

  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i];
    const posKey = key(pos);

    if (posKey === targetKey) {
      const tiles = [];
      const directions = [];
      let current = posKey;

      while (current !== originKey) {
        const step1 = parent.get(current);
        if (step1 == null) {
          break;
        }
        tiles.push(step1.to);
        directions.push(step1.direction);
        current = step1.from;
      }

      return {
        from: origin,
        to: target,
        reachable: true,
        distance: directions.length,
        directions: directions.reverse(),
        path: [origin, ...tiles.reverse()],
      };
    }

    for (const [direction, vector] of vectorEntries) {
      const next = step(pos, vector);
      const nextKey = key(next);
      if (seen.has(nextKey) || !walkable(whatAt(state, next))) {
        continue;
      }
      seen.add(nextKey);
      parent.set(nextKey, {from: posKey, to: next, direction});
      queue.push(next);
    }
  }

  return {
    from: origin,
    to: target,
    reachable: false,
    distance: null,
    directions: [],
    path: [],
  };
}

export function moves(state, info = false, illegal = false) {
  const options = vectorEntries.map(function ([direction, vector]) {
    const target = step(state.worker, vector);
    const beyond = step(state.worker, vector, 2);
    const targetWhat = whatAt(state, target);
    const beyondWhat = whatAt(state, beyond);
    const blockedTarget = blocked(targetWhat);
    const clearTarget = empty(targetWhat);
    const clearBeyond = empty(beyondWhat);
    const legal = (clearTarget || clearBeyond) && !blockedTarget;
    const push = legal && targetWhat === "crate";
    const reason = blockedTarget
      ? `blocked:${targetWhat ?? "void"}`
      : push
        ? "push"
        : clearTarget
          ? "walk"
          : clearBeyond
            ? "walk-through-gap"
            : `blocked:${targetWhat ?? "void"}`;
    const move = {
      type: "move",
      details: { directions: [direction] },
    };

    if (info) {
      move.info = {
        legal,
        push,
        target,
        beyond,
        targetWhat: targetWhat ?? "void",
        beyondWhat: beyondWhat ?? "void",
        reason,
      };
    }

    return { move, legal };
  });

  return [
    { type: "reset" },
    ...options
      .filter(function ({ legal }) {
        return illegal || legal;
      })
      .map(function ({ move }) {
        return move;
      }),
  ];
}

export function pushes(state, target) {
  const reach = new Set(walkTiles(state).map(key));
  const options = [];
  const crates = target == null
    ? ordered(state.crates)
    : state.crates.filter(function (crate) {
      return crate[0] === target[0] && crate[1] === target[1];
    });

  for (const crate of crates) {
    for (const [direction, vector] of vectorEntries) {
      const worker = step(crate, vector, -1);
      const to = step(crate, vector);
      const workerPath = path(state, worker);

      if (!reach.has(key(worker)) || !workerPath.reachable || !walkable(whatAt(state, to))) {
        continue;
      }

      options.push({
        direction,
        crate,
        worker,
        to,
        distance: workerPath.distance,
        walk: workerPath.directions,
      });
    }
  }

  return options.sort(function (a, b) {
    return vectorOrder.indexOf(a.direction) - vectorOrder.indexOf(b.direction)
      || a.crate[1] - b.crate[1]
      || a.crate[0] - b.crate[0];
  });
}

export function deadlocks(state) {
  const crates = [];

  for (const crate of state.crates) {
    if (_.detect(_.eq(_, crate), state.dests)) {
      continue;
    }

    const up = solid(whatAt(state, step(crate, vectors.up)));
    const down = solid(whatAt(state, step(crate, vectors.down)));
    const left = solid(whatAt(state, step(crate, vectors.left)));
    const right = solid(whatAt(state, step(crate, vectors.right)));
    const corner = (up || down) && (left || right) && ((up && left) || (up && right) || (down && left) || (down && right));

    if (corner) {
      crates.push({crate, reason: "corner"});
    }
  }

  return {
    deadlocked: crates.length > 0,
    count: crates.length,
    crates,
  };
}

export function verify(state) {
  if (!solvable(state)) {
    throw new Error("This map has a destinations to crates mismatch.");
  }
  return state;
}

export function add(stuff) {
  return _.reducekv(function (state, key, f) {
    return _.assoc(state, key, f(state));
  }, _, stuff);
}

export function locate(fixtures, coords) {
  const [col, row] = coords;
  return _.getIn(fixtures, [row, col]);
}

function at(f) {
  return function (offset, pos, { fixtures, crates }) {
    const coords = f(pos, offset);
    const what = _.detect(_.eq(_, coords), crates) ? "crate" : locate(fixtures, coords);
    return { what, coords };
  };
}

const upward = at(function ([x, y], offset) {
  return [x, y - offset];
});

const downward = at(function ([x, y], offset) {
  return [x, y + offset];
});

const leftward = at(function ([x, y], offset) {
  return [x - offset, y];
});

const rightward = at(function ([x, y], offset) {
  return [x + offset, y];
});

const clear = _.pipe(_.get(_, "what"), empty);

function move(beyond) {
  return function (state) {
    const { worker } = state;
    const beyond1 = beyond(1, worker, state);
    const beyond2 = beyond(2, worker, state);
    const may = (clear(beyond1) || clear(beyond2)) && !blocked(beyond1.what);
    const pushed = may && beyond1.what === "crate";
    return _.chain(state,
      may ? _.assoc(_, "worker", beyond1.coords) : _.identity,
      pushed ? _.update(_, "crates", function (crates) {
        const idx = _.detectIndex(function (coords) {
          return _.eq(coords, beyond1.coords);
        }, crates);
        return idx !== null ? _.assoc(crates, idx, beyond2.coords) : crates;
      }) : _.identity);
  };
}

export const up = move(upward);
export const down = move(downward);
export const left = move(leftward);
export const right = move(rightward);
