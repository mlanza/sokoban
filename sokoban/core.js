import _ from "../libs/atomic_/core.js";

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
  const { source, ...attrs } = attributes;
  return {
    ...rest,
    ...(source == null ? {} : { source }),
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
  return {
    ...model,
    levels: _.toArray(model.levels).map(structureLevel),
  };
}

export function init(levels, index) {
  return _.get(levels, index, null);
}

export function surrounding(levels, index) {
  const current = init(levels, index);

  return {
    current: current == null ? null : _.chain(current, add({dests}), verify),
    next: current == null ? null : init(levels, index + 2),
    prev: current == null ? null : init(levels, index - 1),
  };
}

function solvable({ crates, dests }) {
  return _.count(crates) === _.count(dests);
}

export function solved({ crates, dests }) {
  return _.eq(ordered(crates), dests);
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
