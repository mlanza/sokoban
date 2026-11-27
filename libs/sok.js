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
