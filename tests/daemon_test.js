import { endpointOf, healthData, makeEnvelope, requestHandler, sessionSummary } from "../bin/sokoban-daemon.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

Deno.test("daemon tracer bullet builds the expected endpoint and health payload", function () {
  const data = healthData("127.0.0.1", 4317, "d3k9p2");
  assert(endpointOf("127.0.0.1", 4317) === "http://127.0.0.1:4317", "Expected endpoint formatting to be stable.");
  assert(JSON.stringify(data) === JSON.stringify({
    endpoint: "http://127.0.0.1:4317",
    daemonId: "d3k9p2",
    status: "listening",
  }), "Expected health payload to advertise the daemon.");
  assert(JSON.stringify(makeEnvelope(data)) === JSON.stringify({ error: null, data }), "Expected success envelope shape.");
});

Deno.test("daemon creates sessions, joins existing sessions, and summarizes retained clients", async function () {
  const handler = requestHandler("127.0.0.1", 4317, "d3k9p2");
  const created = await handler(new Request("http://127.0.0.1:4317/sessions", { method: "POST" }));
  assert(created.status === 200, "Expected new sessions to open successfully.");
  const first = await created.json();
  assert(first.error == null, "Expected the session response to be unwrapped data.");
  assert(first.data.endpoint === "http://127.0.0.1:4317", "Expected the daemon endpoint in the session response.");
  assert(typeof first.data.sessionId === "string" && first.data.sessionId.length > 0, "Expected a session id.");
  assert(typeof first.data.clientId === "string" && typeof first.data.apiKey === "string", "Expected client identity tokens.");
  assert(first.data.kind === "cli" && first.data.mode === "intermittent", "Expected the CLI client model.");
  assert(first.data.state.board != null && first.data.state.events[0].type === "loaded", "Expected an actual loaded shell world.");
  assert(!("levels" in first.data.state), "Snapshots must remove only top-level levels.");
  assert(typeof first.data.concurrency === "string" && first.data.concurrency.length === 6, "Expected a short concurrency token.");

  const joined = await handler(new Request(`http://127.0.0.1:4317/sessions/${first.data.sessionId}/join`, {
    method: "POST",
    headers: { authorization: `Bearer ${first.data.apiKey}` },
    body: "{}",
  }));
  assert(joined.status === 200, "Expected joins to existing sessions to succeed.");
  const second = await joined.json();
  assert(second.error == null, "Expected the join response to be unwrapped data.");
  assert(second.data.sessionId === first.data.sessionId, "Expected the same session to be retained.");
  assert(second.data.clientId === first.data.clientId, "Expected the retained client identity to be reused.");
  assert(second.data.apiKey === first.data.apiKey, "Expected the retained apiKey to be reused.");
  assert(second.data.kind === "cli" && second.data.mode === "intermittent", "Expected the join response to keep the CLI client model.");

  const list = await handler(new Request("http://127.0.0.1:4317/sessions"));
  assert(list.status === 200, "Expected session inspection to succeed.");
  const summary = await list.json();
  assert(summary.error == null, "Expected the inspection response to be unwrapped data.");
  assert(summary.data.sessionCount === 1, "Expected one retained session.");
  assert(JSON.stringify(summary.data.sessions[0]) === JSON.stringify(sessionSummary({
    sessionId: first.data.sessionId,
    clients: [
      { clientId: first.data.clientId, kind: "cli", mode: "intermittent", status: "connected" },
    ],
  })), "Expected the retained session summary to preserve one client identity.");
});

Deno.test("daemon tracer bullet answers health requests and rejects unknown paths", async function () {
  const handler = requestHandler("127.0.0.1", 4317, "d3k9p2");
  const ok = await handler(new Request("http://127.0.0.1:4317/health"));
  assert(ok.status === 200, "Expected /health to succeed.");
  assert(JSON.stringify(await ok.json()) === JSON.stringify({
    error: null,
    data: {
      endpoint: "http://127.0.0.1:4317",
      daemonId: "d3k9p2",
      status: "listening",
    },
  }), "Expected /health to report the daemon.");

  const missing = await handler(new Request("http://127.0.0.1:4317/nope"));
  assert(missing.status === 404, "Expected unknown routes to fail cleanly.");
  assert(JSON.stringify(await missing.json()) === JSON.stringify({
    error: {
      status: 404,
      code: "not-found",
      message: "Not found.",
    },
    data: null,
  }), "Expected unknown routes to preserve the envelope.");
});

Deno.test("daemon answers the full query grammar, configured per query string", async function () {
  const handler = requestHandler("127.0.0.1", 4317, "d3k9p2");
  const created = await handler(new Request("http://127.0.0.1:4317/sessions", { method: "POST" }));
  const { data: session } = await created.json();
  async function query(text) {
    const response = await handler(new Request(`http://127.0.0.1:4317/sessions/${session.sessionId}/queries`, {
      method: "POST",
      headers: { authorization: `Bearer ${session.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ query: text }),
    }));
    return { status: response.status, body: await response.json() };
  }
  const statusResult = await query("status");
  assert(statusResult.status === 200 && statusResult.body.data.match === true, "Expected status facts.");
  const moves = await query("moves --info --illegal");
  assert(moves.status === 200 && Array.isArray(moves.body.data) && moves.body.data.some(entry => entry.info != null), "Expected moves facts with partially applied flags.");
  const reach = await query("reachable");
  assert(reach.status === 200 && reach.body.data.count > 0 && Array.isArray(reach.body.data.tiles), "Expected reachable facts.");
  const pathResult = await query("path 1 1");
  assert(pathResult.status === 200 && pathResult.body.data.reachable === true && pathResult.body.data.distance === 0, "Expected path facts to the worker tile.");
  const pushes = await query("pushes");
  assert(pushes.status === 200 && Array.isArray(pushes.body.data), "Expected pushes facts.");
  const locks = await query("deadlocks");
  assert(locks.status === 200 && locks.body.data.deadlocked === false, "Expected deadlock facts at the opened level.");
  const solved = await query("solve");
  assert(solved.status === 200 && solved.body.data.solved === true && solved.body.data.cached === true, "Expected cached solve facts.");
  const searched = await query("solve --cache-bust");
  assert(searched.status === 200 && searched.body.data.solved === true && searched.body.data.cached !== true, "Expected --cache-bust to configure the solve query.");
  const rejected = await query("teleport");
  assert(rejected.status === 400 && rejected.body.error.code === "invalid-arguments", "Expected unknown queries to be rejected by the holder.");
  const commandAsQuery = await query("MOVE UP");
  assert(commandAsQuery.status === 400, "Expected case-insensitive commands still not to parse as queries.");
});

Deno.test("daemon resolves session source files against levelDataDir when given", async function () {
  const handler = requestHandler("127.0.0.1", 4317, "d3k9p2");
  const created = await handler(new Request("http://127.0.0.1:4317/sessions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source: { levelDataDir: "./level-data", file: "boxxle.sok" } }),
  }));
  assert(created.status === 200, "Expected levelDataDir session creation to succeed.");
  const body = await created.json();
  assert(body.data.state.board != null, "Expected the level-data-dir source to load its board.");

  const invalid = await handler(new Request("http://127.0.0.1:4317/sessions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source: { levelDataDir: "" } }),
  }));
  assert(invalid.status === 400, "Expected an empty levelDataDir to be rejected.");
});

Deno.test("daemon shutdown acknowledges before invoking process cleanup", async function () {
  let stopped = false;
  function shutdown() {
    stopped = true;
  }
  const handler = requestHandler("127.0.0.1", 4317, "d3k9p2", shutdown);
  const response = await handler(new Request("http://127.0.0.1:4317/shutdown", { method: "POST" }));
  assert(response.status === 204 && response.body === null, "Shutdown must return an empty 204.");
  assert(!stopped, "Shutdown must not close transport before returning the acknowledgement.");
  await new Promise(resolve => setTimeout(resolve, 10));
  assert(stopped, "Shutdown callback must run after acknowledgement.");
});
