import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { connect, configFromSearch, daemonApiKeyStorageKey, rememberDaemonApiKey, stripApiKey } from "../libs/sokoban/main/client-selection.js";
import { init, moves } from "../libs/sokoban/core.js";
import { sokoban } from "../libs/sokoban/shell.js";
import load from "../libs/sokoban/load.js";

function assert(value, message) {
  if (!value) throw new Error(message);
}
function equal(a, b, message) {
  assert(JSON.stringify(a) === JSON.stringify(b), message);
}
function withoutEventIds(value) {
  return JSON.stringify(value, (key, entry) => key === "eventId" ? undefined : entry);
}
function equalWorlds(a, b, message) {
  assert(withoutEventIds(a) === withoutEventIds(b), message);
}

Deno.test("web config defaults preserve embedded level/file/range settings and reject ambiguous backends", () => {
  assert(configFromSearch().backend === "embedded", "Embedded remains default.");
  equal(configFromSearch("?level=2&from=1&to=3").embedded,
    { file: "./level-data/boxxle.sok", level: 1, from: 1, to: 3 }, "Existing URL options remain unchanged.");
  equal(configFromSearch("?level-data=box2").embedded.file, "./level-data/box2.sok", "Boxxle shorthand selects the alternate source.");
  equal(configFromSearch("?level-data=levels").embedded.file, "./level-data/levels.sok", "Bare level-data names resolve to the matching sok source.");
  assert(configFromSearch("?level=bad").embedded.level === 0, "Malformed level keeps the historical default.");
  assert(configFromSearch().skin === null, "Unset skin leaves the choice to the .sok file, then hazmat.");
  assert(configFromSearch("?skin=hazmat").skin === "hazmat", "skin=hazmat selects the hazmat tileset/dudeset images.");
  assert(configFromSearch("?skin=cave").skin === "cave", "skin=cave selects the cave tileset/dudeset images.");
  assert(configFromSearch("?skin=auto52").skin === "auto52", "skin=auto52 selects the auto52 tileset/dudeset images.");
  assert(configFromSearch("?skin=bogus").skin === null, "Unknown skin is ignored.");
  assert(stripApiKey("?sessionId=s1&apiKey=k1&skin=cave") === "?sessionId=s1&skin=cave", "Stripping removes only apiKey.");
  assert(stripApiKey("?apiKey=k1") === "", "Stripping the sole parameter yields an empty search.");
  assert(stripApiKey("?level=1") === null, "No apiKey means no URL rewrite.");
  const storage = { values: new Map(), getItem(key) { return this.values.get(key) ?? null; }, setItem(key, value) { this.values.set(key, value); } };
  rememberDaemonApiKey(storage, configFromSearch("?sessionId=s1&apiKey=k1"));
  assert(storage.getItem(daemonApiKeyStorageKey("s1")) === "k1", "Authorizing key is remembered per session.");
  assert(configFromSearch("?sessionId=s1", storage).daemon.apiKey === "k1", "Stripped URL reloads from remembered key.");
  const remote = configFromSearch("?sessionId=s1&apiKey=k1");
  assert(remote.backend === "daemon" && remote.daemon.endpoint === "http://127.0.0.1:4317", "Connection params select daemon backend.");
  for (const search of ["?backend=arbitrary-module", "?sessionId=s1", "?apiKey=k1", "?backend=embedded&sessionId=s1&apiKey=k1"]) {
    let error;
    try { configFromSearch(search); } catch (caught) { error = caught; }
    assert(error != null, "Partial or conflicting backend configuration must fail.");
  }
});

Deno.test("embedded adapter preserves shell state, history, navigation, reset, and ready subscriptions", async () => {
  const config = configFromSearch("?level=1&from=1&to=2");
  const client = await connect(config);
  const game = sokoban(init(config.embedded), load);
  await _.act(game, { type: "load" });
  equalWorlds(_.deref(client), _.deref(game), "connect returns a loaded world identical to the shell apart from per-shell eventIds.");
  const seen = [];
  const unsubscribe = $.sub(client, pair => seen.push(pair));
  assert(seen.length === 1 && seen[0][0].board != null, "Late subscribers must immediately receive the initial loaded world.");
  const command = moves(_.deref(game).board).find(command => command.type === "move");
  for (const operation of [command, { type: "undo" }, { type: "redo" }, { type: "reset" }, { type: "next" }, { type: "prev" }]) {
    const previous = _.deref(client);
    const pending = _.act(client, operation);
    assert(pending instanceof Promise, "Client commands have async completion.");
    await pending;
    await _.act(game, operation);
    equalWorlds(_.deref(client), _.deref(game), `Adapter preserves ${operation.type} apart from per-shell eventIds.`);
    assert(seen.at(-1)[1] === previous, "Subscriptions preserve current/prior identity for animation.");
  }
  unsubscribe();
  const count = seen.length;
  await _.act(client, command);
  assert(seen.length === count, "Unsubscribe stops notifications.");
  await client.close();
  await client.close();
  let error;
  try { await _.act(client, command); } catch (caught) { error = caught; }
  assert(error != null, "Closed clients reject commands.");
});

Deno.test("both dynamically selected web adapters share a contract; daemon fixture is honestly read-only", async () => {
  const embedded = await connect(configFromSearch());
  const world = _.deref(embedded);
  const config = configFromSearch("?sessionId=s1&apiKey=k1");
  let closed = 0;
  const daemon = await connect(config, { transport: {
    async connect(options) {
      assert(options.sessionId === "s1" && options.apiKey === "k1", "Transport receives daemon config, not source choices.");
      return { state: world, close() { closed++; } };
    },
  } });
  for (const client of [embedded, daemon]) {
    const seen = [];
    const unsubscribe = $.sub(client, pair => seen.push(pair));
    equal(_.deref(client), world, "Both expose the same plain world shape.");
    assert(seen[0][0] === _.deref(client), "Both expose ready-state subscriptions.");
    assert(Array.isArray(client.capabilities) && typeof client.close === "function", "Both expose capabilities and cleanup.");
    unsubscribe();
  }
  assert(daemon.capabilities.length === 0, "Fixture must not pretend to support remote writes.");
  let unsupported;
  try { await _.act(daemon, { type: "move", details: { directions: ["up"] } }); } catch (error) { unsupported = error; }
  assert(unsupported?.message.includes("Unsupported daemon"), "Unsupported commands reject without local execution.");
  await daemon.close();
  await daemon.close();
  assert(closed === 1, "Transport resources close exactly once.");
  await embedded.close();
  let unavailable;
  try { await connect(config); } catch (error) { unavailable = error; }
  assert(unavailable != null, "Real daemon attachment without a reachable daemon must fail visibly, never silently fall back.");
});

Deno.test("daemon adapter mints a browser identity and mirrors snapshot, event, dedupe, and replacement frames", async () => {
  const embedded = await connect(configFromSearch());
  const world = _.deref(embedded);
  await embedded.close();
  const encoder = new TextEncoder();
  const calls = [];
  let streamController = null;
  let streamCancelled = false;
  const fetcher = async function (url, init = {}) {
    calls.push({ url: String(url), init });
    if (String(url).endsWith("/join")) {
      assert(init.headers.authorization === "Bearer k1", "Supplied URL key authorizes minting.");
      const body = JSON.parse(init.body);
      assert(body.kind === "browser" && body.mode === "interactive", "Join declares the distinct browser identity.");
      return { ok: true, status: 200, json: async function () { return { error: null, data: { endpoint: "http://127.0.0.1:4317", daemonId: "d1", sessionId: "s1", clientId: "cb1", apiKey: "ak_browser", kind: "browser", mode: "interactive", state: world, concurrency: "tok0" } }; } };
    }
    if (String(url).endsWith("/disconnect")) {
      disconnectedWith = init.headers.authorization;
      return { ok: true, status: 204, json: async function () { return {}; } };
    }
    if (String(url).endsWith("/stream")) {
      assert(init.headers.authorization === "Bearer ak_browser", "Stream uses the minted browser key.");
      const body = new ReadableStream({
        start(controller) {
          streamController = controller;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ kind: "snapshot", sessionId: "s1", state: world, concurrency: "tok0" })}\n\n`));
        },
        cancel() { streamCancelled = true; },
      });
      return { ok: true, status: 200, body };
    }
    throw new Error(`Unexpected fetch ${url}`);
  };
  const client = await connect(configFromSearch("?sessionId=s1&apiKey=k1"), { fetcher });
  assert(calls.length === 2, "Adapter mints then streams.");
  let disconnectedWith = null;
  equalWorlds(_.deref(client), world, "Adapter attaches at the session snapshot without loading a local game.");
  assert(client.capabilities.includes("move"), "Real transport advertises remote writes.");
  const command = moves(world.board).find(command => command.type === "move");
  const event = { eventId: "ev001", type: "moved", details: { directions: command.details.directions } };
  streamController.enqueue(encoder.encode(`data: ${JSON.stringify({ kind: "event", sessionId: "s1", event })}\n\n`));
  for (let i = 0; i < 100 && _.deref(client).events.at(-1)?.eventId !== "ev001"; i++) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert(_.deref(client).events.at(-1)?.eventId === "ev001", "Live event frame applies to the mirror through world actuation.");
  const afterEvent = _.deref(client);
  streamController.enqueue(encoder.encode(`data: ${JSON.stringify({ kind: "event", sessionId: "s1", event })}\n\n`));
  await new Promise(resolve => setTimeout(resolve, 25));
  assert(_.deref(client) === afterEvent, "Echoed duplicate eventId is deduplicated without changing the mirror.");
  const replacement = { ...world, moves: 99 };
  streamController.enqueue(encoder.encode(`data: ${JSON.stringify({ kind: "snapshot", sessionId: "s1", state: replacement, concurrency: "tok9" })}\n\n`));
  for (let i = 0; i < 100 && _.deref(client).moves !== 99; i++) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert(_.deref(client).moves === 99, "Snapshot frame replaces the mirror.");
  await client.close();
  await client.close();
  assert(streamCancelled, "Close cancels the stream exactly through transport cleanup.");
  assert(disconnectedWith === "Bearer ak_browser", "Close explicitly disconnects the minted browser identity.");
  let closedError;
  try { await _.act(client, command); } catch (error) { closedError = error; }
  assert(closedError != null, "Closed daemon adapter rejects commands.");
});

Deno.test("daemon adapter writes through HTTP with tracked concurrency and adopts compensating snapshots without retry", async () => {
  const embedded = await connect(configFromSearch());
  const world = _.deref(embedded);
  await embedded.close();
  const encoder = new TextEncoder();
  const commands = [];
  let mode = "ok";
  let streamController = null;
  const move = moves(world.board).find(command => command.type === "move");
  const writeEvent = { eventId: "evw01", type: "moved", details: { directions: move.details.directions } };
  function frame(object) { return encoder.encode(`data: ${JSON.stringify(object)}\n\n`); }
  const fetcher = async function (url, init = {}) {
    const path = String(url);
    if (path.endsWith("/join")) {
      return { ok: true, status: 200, json: async function () { return { error: null, data: { sessionId: "s1", clientId: "cb1", apiKey: "ak_browser", kind: "browser", mode: "interactive", state: world, concurrency: "tok0" } }; } };
    }
    if (path.endsWith("/stream")) {
      const body = new ReadableStream({
        start(controller) {
          streamController = controller;
          controller.enqueue(frame({ kind: "snapshot", sessionId: "s1", state: world, concurrency: "tok0" }));
        },
      });
      return { ok: true, status: 200, body };
    }
    if (path.endsWith("/commands")) {
      commands.push(JSON.parse(init.body));
      if (mode === "ok") return { ok: true, status: 200, json: async function () { return { error: null, data: { events: [writeEvent], concurrency: "tok1" } }; } };
      if (mode === "meta") return { ok: true, status: 200, json: async function () { return { error: null, data: { state: { ...world, moves: 42 }, concurrency: "tok2" } }; } };
      if (mode === "noop") return { ok: true, status: 200, json: async function () { return { error: { status: 200, code: "no-change", message: "The operation made no change." }, data: null }; } };
      return { ok: false, status: 409, json: async function () { return { error: { status: 409, code: "concurrency-mismatch", message: "The board has changed." }, data: { events: null, state: { ...world, moves: 43 }, concurrency: "tok3" } }; } };
    }
    if (path.endsWith("/ping")) return { ok: true, status: 204, json: async function () { return {}; } };
    throw new Error(`Unexpected fetch ${url}`);
  };
  const client = await connect(configFromSearch("?sessionId=s1&apiKey=k1"), { fetcher });
  assert(client.capabilities.includes("move") && client.capabilities.includes("undo"), "Writes advertise daemon-supported operations.");
  await _.act(client, move);
  assert(commands[0].concurrency === "tok0" && commands[0].command.type === "move", "First write sends the tracked concurrency token.");
  assert(_.deref(client).events.at(-1).eventId === "evw01", "Write response events apply to the mirror.");
  const echoed = _.deref(client);
  streamController.enqueue(frame({ kind: "event", sessionId: "s1", event: writeEvent, concurrency: "tok1" }));
  await new Promise(resolve => setTimeout(resolve, 25));
  assert(_.deref(client) === echoed, "SSE echo of the client's own event is deduplicated.");
  mode = "meta";
  await _.act(client, { type: "undo" });
  assert(commands[1].concurrency === "tok1", "Meta write carries the post-event token.");
  assert(_.deref(client).moves === 42, "Meta response snapshot replaces the mirror.");
  mode = "noop";
  const beforeNoop = _.deref(client);
  await _.act(client, { type: "redo" });
  assert(commands[2].concurrency === "tok2", "No-change write carries the snapshot token.");
  assert(_.deref(client) === beforeNoop, "Informational no-change leaves the mirror untouched.");
  mode = "stale";
  let staleError;
  try { await _.act(client, move); } catch (error) { staleError = error; }
  assert(staleError?.message === "The board has changed.", "Stale write rejects visibly.");
  assert(_.deref(client).moves === 43, "Stale write adopts the compensating snapshot.");
  assert(commands.length === 4, "Stale write is never automatically retried.");
  await client.close();
});
