function normalizeLabel(label) {
  return String(label)
    .trim()
    .replace(/[^A-Za-z0-9]+([A-Za-z0-9])/g, (_, c) => c.toUpperCase())
    .replace(/^[A-Z]/, c => c.toLowerCase())
    .replace(/[^A-Za-z0-9]/g, '');
}

function makeNode(title) {
  return {
    title,
    comments: [],
    attributes: {},
  };
}

function putAttribute(node, label, value) {
  const key = normalizeLabel(label);
  const prev = node.attributes[key];
  const next = prev === undefined ? value : Array.isArray(prev) ? prev.concat(value) : [prev, value];
  node.attributes[key] = next;
}

function parseComment(line) {
  const text = line.replace(/^::\s?/, '');
  const match = text.match(/^([^:]+):\s*(.*)$/);
  return match ? { label: match[1], value: match[2] } : { comment: text };
}

function isFence(line) {
  return line.startsWith('```');
}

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

export function splay(data, state) {
  return Array.isArray(data) ? data.map(function (row, y) {
    return Array.from(String(row), function (token, x) {
      return structureToken(token, state, x, y);
    });
  }) : [];
}

export function expand(rows) {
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

export function flood(rows) {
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

export function trim(rows) {
  const rows1 = Array.isArray(rows) ? rows : [];
  if (rows1.length <= 2) {
    return [];
  }

  return rows1.slice(1, -1).map(function (row) {
    return Array.isArray(row) ? row.slice(1, -1) : [];
  });
}

export function parseSok(text) {
  const collection = makeNode('Sokoban');
  collection.levels = [];

  let current = null;
  let inFence = false;
  let sawCollectionTitle = false;

  for (const line of String(text).split(/\r?\n/)) {
    if (isFence(line)) {
      if (current) {
        inFence = !inFence;
      }
      continue;
    }

    if (inFence) {
      current.data.push(line);
      continue;
    }

    const h1 = line.match(/^#\s+(.+)$/);
    if (h1 && !sawCollectionTitle && !current) {
      collection.title = h1[1].trim();
      sawCollectionTitle = true;
      continue;
    }

    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      current = makeNode(h2[1].trim());
      current.data = [];
      collection.levels.push(current);
      continue;
    }

    const comment = line.match(/^::\s?(.*)$/);
    if (comment) {
      const parsed = parseComment(line);
      if ('label' in parsed) {
        putAttribute(current || collection, parsed.label, parsed.value);
      } else {
        (current || collection).comments.push(parsed.comment);
      }
      continue;
    }
  }

  return collection;
}

export async function readFile(path) {
  return parseSok(await Deno.readTextFile(path));
}

export async function readText(text) {
  return parseSok(await Promise.resolve(text));
}

export function pickLevels(model, indexes) {
  if (!indexes || indexes.length === 0) {
    return model.levels;
  }

  const length = model.levels.length;
  const selected = new Set(indexes.map(function (n) {
    const idx = Number(n);
    return idx < 0 ? length + idx : idx;
  }));
  const levels = model.levels.filter((_, idx) => selected.has(idx));

  for (const idx of selected) {
    if (idx < 0 || idx >= length) {
      throw new Error(`Level index out of range: ${idx}`);
    }
  }

  return levels;
}

export function structureLevelData(data) {
  const state = {
    worker: null,
    crates: [],
    fixtures: [],
  };

  const rows = splay(data, state);
  state.fixtures = trim(flood(expand(rows)));

  return state;
}

export function structureLevel(level) {
  const { data = [], attributes = {}, ...rest } = level;
  const { source, ...attrs } = attributes;
  return {
    ...rest,
    ...(source == null ? {} : { source }),
    attributes: attrs,
    data: structureLevelData(data),
  };
}

export function structureSok(model) {
  return {
    ...model,
    levels: model.levels.map(structureLevel),
  };
}

export async function loadInput(file) {
  if (file) {
    return readFile(file);
  }

  if (Deno.stdin.isTerminal()) {
    throw new Error('Provide --file <path> or pipe a .sok file on stdin.');
  }

  const text = await new Response(Deno.stdin.readable).text();
  return readText(text);
}

export async function loadSok({ file, index, structure = false } = {}) {
  const model = await loadInput(file);
  const levels = pickLevels(model, index);
  const picked = { ...model, levels };
  return structure ? structureSok(picked) : picked;
}
