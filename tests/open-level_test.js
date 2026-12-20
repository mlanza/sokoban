import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { init } from "../libs/sokoban/core.js";
import { fromText } from "../libs/sokoban/load.js";
import { sokoban } from "../libs/sokoban/shell.js";
import { OPEN_LEVEL_KEY, storeOpenLevel, takeOpenLevel } from "../libs/sokoban/main/open-level.js";

function assert(value, message) {
  if (!value) throw new Error(message);
}

function equal(a, b, message) {
  assert(JSON.stringify(a) === JSON.stringify(b), message);
}

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
  };
}

Deno.test("open-level handoff stores once and is taken once", function() {
  const storage = memoryStorage();
  assert(storeOpenLevel(storage, { name: "cave-sokoban.sok", text: "level text" }), "Store succeeds.");
  equal(takeOpenLevel(storage), { name: "cave-sokoban.sok", text: "level text" }, "Payload round-trips.");
  assert(takeOpenLevel(storage) === null, "Second take is empty; the handoff is one-shot.");
});

Deno.test("open-level handoff rejects missing, malformed, and non-text payloads", function() {
  assert(takeOpenLevel(memoryStorage()) === null, "Missing payload.");
  assert(takeOpenLevel(memoryStorage({ [OPEN_LEVEL_KEY]: "{not json" })) === null, "Malformed JSON.");
  assert(takeOpenLevel(memoryStorage({ [OPEN_LEVEL_KEY]: JSON.stringify({ name: "x" }) })) === null, "Missing text.");
  assert(!storeOpenLevel(memoryStorage(), { text: 42 }), "Non-string text is not stored.");
});

Deno.test("open-level handoff tolerates unavailable storage", function() {
  const unavailable = {
    getItem() { throw new Error("unavailable"); },
    setItem() { throw new Error("unavailable"); },
    removeItem() { throw new Error("unavailable"); },
  };
  assert(!storeOpenLevel(unavailable, { text: "x" }), "Store reports failure.");
  assert(takeOpenLevel(unavailable) === null, "Take reports nothing.");
});

Deno.test("fromText parses a selected .sok file without touching the filesystem", async function() {
  const source = "# Boxxle\n\n## Level 1\n\n``` text\n#####\n#@$.#\n#####\n```\n";
  const loaded = await fromText(source).load({ file: "/does/not/exist.sok" });
  equal(loaded.title, "Boxxle", "Collection title is returned with the levels.");
  equal(loaded.levels.length, 1, "One level parsed.");
  equal(loaded.levels[0].worker, [1, 1], "Worker parsed from the text.");
});

Deno.test("shell carries the collection title into world state", async function() {
  const source = "# Boxxle\n\n## Level 1\n\n``` text\n#####\n#@$.#\n#####\n```\n";
  const game = sokoban(init({}), fromText(source));
  await $.dispatch(game, { type: "load" });
  equal(_.deref(game).title, "Boxxle", "Title is part of the loaded world.");
});
