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

  const selected = new Set(indexes.map(n => Number(n)));
  const levels = model.levels.filter((_, idx) => selected.has(idx));

  for (const n of selected) {
    if (n < 0 || n >= model.levels.length) {
      throw new Error(`Level index out of range: ${n}`);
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

  const rows = Array.isArray(data) ? data : [];
  state.fixtures = rows.map(function (row, y) {
    return Array.from(String(row), function (token, x) {
      return structureToken(token, state, x, y);
    });
  });

  return state;
}

export function structureLevel(level) {
  const { data = [], attributes = {}, ...rest } = level;
  const { source, ...attrs } = attributes;
  return {
    ...rest,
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
