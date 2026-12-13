import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { connect, configFromSearch } from "../browser-client.js";
import { init, moves } from "../sokoban/core.js";
import { sokoban } from "../sokoban/shell.js";
import load from "../sokoban/load.js";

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

Deno.test("browser config defaults preserve embedded level/file/range settings and reject ambiguous backends", () => {
  assert(configFromSearch().backend === "embedded", "Embedded remains default.");
  equal(configFromSearch("?level=2&from=1&to=3").embedded,
    { file: "./level-data/levels.sok", level: 1, from: 1, to: 3 }, "Existing URL options remain unchanged.");
  equal(configFromSearch("?level-data=box2").embedded.file, "./level-data/box2.sok", "Boxxle shorthand selects the alternate source.");
  equal(configFromSearch("?level-data=levels").embedded.file, "./level-data/levels.sok", "Bare level-data names resolve to the matching sok source.");
  assert(configFromSearch("?level=bad").embedded.level === 0, "Malformed level keeps the historical default.");
  assert(configFromSearch().skin === null, "Unset skin leaves the choice to the .sok file, then hazmat.");
  assert(configFromSearch("?skin=hazmat").skin === "hazmat", "skin=hazmat selects the hazmat tileset/dudeset images.");
  assert(configFromSearch("?skin=cave").skin === "cave", "skin=cave selects the cave tileset/dudeset images.");
  assert(configFromSearch("?skin=auto52").skin === "auto52", "skin=auto52 selects the auto52 tileset/dudeset images.");
  assert(configFromSearch("?skin=bogus").skin === null, "Unknown skin is ignored.");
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

Deno.test("both dynamically selected browser adapters share a contract; daemon fixture is honestly read-only", async () => {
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
  try { await _.act(daemon, { type: "move", details: { direction: "up" } }); } catch (error) { unsupported = error; }
  assert(unsupported?.message.includes("Unsupported daemon"), "Unsupported commands reject without local execution.");
  await daemon.close();
  await daemon.close();
  assert(closed === 1, "Transport resources close exactly once.");
  await embedded.close();
  let unavailable;
  try { await connect(config); } catch (error) { unavailable = error; }
  assert(unavailable?.message.includes("not implemented yet"), "Real daemon attachment must not silently fall back.");
});
