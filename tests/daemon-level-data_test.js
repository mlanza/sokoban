import { requestHandler } from "../bin/sokoban-daemon.js";
import { configureLevelData } from "../libs/sokoban/level-data.js";
import { resolve } from "node:path";

function assert(value, message) {
  if (!value) throw new Error(message);
}

Deno.test("daemon file default permits clients to select sibling collections independently", async function () {
  const config = await configureLevelData("./level-data/handmade.sok");
  const handler = requestHandler("127.0.0.1", 4317, "test", null, null, undefined, config);
  async function request(path, body, method = "POST") {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, {
      method,
      ...(method === "POST" ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
    }));
    return { status: response.status, ...await response.json() };
  }
  const available = await request("/level-data", null, "GET");
  assert(available.status === 200 && available.data.includes("boxxle") && available.data.includes("handmade"), "Discovery includes siblings");
  assert(available.data.every(name => !name.includes(".") && !name.includes("/")), "Discovery returns names only");
  assert(JSON.stringify(available.data) === JSON.stringify([...available.data].sort()), "Discovery is sorted");
  assert((await request("/sessions", null, "GET")).data.sessionCount === 0, "Discovery creates no sessions");
  for (const [source, collection] of [[{}, "handmade"], [{ levelData: "boxxle" }, "boxxle"], [{ levelData: "auto52" }, "auto52"]]) {
    const created = await request("/sessions", { source });
    assert(created.status === 200, JSON.stringify(created.error));
    assert(created.data.state.file === resolve(`level-data/${collection}.sok`), `Expected ${collection}`);
  }
  for (const [source, status, code] of [
    [{ levelData: "missing-collection" }, 404, "source-not-found"],
    [{ levelData: "../boxxle" }, 400, "invalid-arguments"],
    [{ levelData: "boxxle.sok" }, 400, "invalid-arguments"],
    [{ file: "./level-data/boxxle.sok" }, 400, "invalid-arguments"],
  ]) {
    const rejected = await request("/sessions", { source });
    assert(rejected.status === status && rejected.error.code === code, JSON.stringify(rejected));
  }
  const inspection = await request("/sessions", null, "GET");
  assert(inspection.data.sessionCount === 3, "Rejected collections must leave no sessions behind");
  const id = inspection.data.sessions[0].sessionId;
  const join = await request(`/sessions/${id}/join`, { source: { levelData: "boxxle" } });
  assert(join.status === 400, "Join cannot change collection");
  assert((await request("/sessions", null, "GET")).data.sessions[0].clientCount === 1, "Rejected join must not create a client");
});
