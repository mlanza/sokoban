import { requestHandler, snapshotOf, statusOf } from "../bin/sokoban-daemon.js";
import { moves, init } from "../libs/sokoban/core.js";
import { sokoban } from "../libs/sokoban/shell.js";

function assert(value, message) {
  if (!value) throw new Error(message);
}

Deno.test("daemon shells mutate independently; authentication and concurrency rejection preserve state", async () => {
  const handler = requestHandler("127.0.0.1", 4317, "test-daemon");
  async function request(path, method = "GET", key = null, body = null) {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, {
      method,
      headers: { "content-type": "application/json", ...(key == null ? {} : { authorization: `Bearer ${key}` }) },
      ...(body == null ? {} : { body: JSON.stringify(body) }),
    }));
    return { status: response.status, ...await response.json() };
  }
  const a = (await request("/sessions", "POST")).data;
  const b = (await request("/sessions", "POST")).data;
  assert(a.sessionId !== b.sessionId, "Each session must have its own identity.");
  const path = `/sessions/${a.sessionId}`;
  const initial = JSON.stringify({ state: a.state, concurrency: a.concurrency });
  for (const key of [null, "bad-key", b.apiKey]) {
    const rejected = await request(`${path}/commands`, "POST", key, { concurrency: "stale" });
    assert(rejected.status === 401 && rejected.error.code === "invalid-api-key", "API-key validation must precede concurrency.");
  }
  const wrongJoin = await request(`${path}/join`, "POST", b.apiKey);
  assert(wrongJoin.status === 401, "A key cannot switch sessions.");
  assert((await request("/sessions/unknown/join", "POST")).status === 404, "Unknown join must fail.");
  assert((await request(`${path}/join`, "POST", "bad-key")).status === 401, "Bad retained key must not create a client.");
  const missing = await request(`${path}/commands`, "POST", a.apiKey, { command: moves(a.state.board)[0] });
  assert(missing.status === 400 && missing.error.code === "concurrency-required", "Moves require concurrency.");
  assert(JSON.stringify((await request(path, "GET", a.apiKey)).data) === initial, "Rejected requests must leave the shell unchanged.");

  let current = a;
  for (let n = 0; n < 2; n++) {
    const command = moves(current.state.board).find(command => command.type === "move");
    assert(command != null, "Fixture must permit a move.");
    const result = await request(`${path}/commands`, "POST", a.apiKey, { concurrency: current.concurrency, command });
    assert(result.status === 200 && result.data.events.length === 1, "Move returns actual shell events.");
    assert(!("state" in result.data), "Ordinary commands return events, not replacement snapshots.");
    const next = (await request(path, "GET", a.apiKey)).data;
    assert(next.concurrency === result.data.concurrency && next.concurrency !== current.concurrency, "Token follows the actual board.");
    assert(next.state.events.length === current.state.events.length + 1, "Snapshot preserves shell history.");
    const stale = await request(`${path}/commands`, "POST", a.apiKey, { concurrency: current.concurrency, command });
    assert(stale.status === 409 && stale.error.code === "concurrency-mismatch", "Stale moves must be rejected.");
    assert(JSON.stringify(stale.data.state) === JSON.stringify(next.state), "Mismatch returns compensating current state.");
    assert(JSON.stringify((await request(path, "GET", a.apiKey)).data) === JSON.stringify(next), "Stale move did not happen.");
    current = next;
  }
  assert(JSON.stringify((await request(`/sessions/${b.sessionId}`, "GET", b.apiKey)).data.state) === JSON.stringify(b.state), "Second session shell remains unchanged.");
  const summary = (await request("/sessions")).data;
  assert(summary.sessionCount === 2 && summary.sessions.every(session => session.clientCount === 1), "Rejected keys must not add sessions or clients.");
  assert(summary.sessions.every(session => !("atom" in session)), "Normal admin inspection stays minimal.");
  const full = (await request("/sessions?atom=true")).data;
  const compact = (await request("/sessions?atom=true&compact=true")).data;
  assert(full.sessions[0].atom.levels.length > 0, "--atom must reveal the dereferenced world.");
  assert(full.sessions[0].atom.events[0].details.levels.length > 0, "Full atom retains loaded event collections.");
  assert(!JSON.stringify(compact).includes('"levels":'), "Compact admin view suppresses nested level collections.");
  assert(compact.sessions[0].compact === true, "Diagnostic compaction must be explicit.");
  assert(JSON.stringify(compact.sessions[0].atom.board) === JSON.stringify(current.state.board), "Compact view keeps the board.");
  const afterInspection = (await request(path, "GET", a.apiKey)).data;
  assert(afterInspection.state.events[0].details.levels.length > 0, "Admin compaction must not mutate game events.");
  assert(JSON.stringify(afterInspection) === JSON.stringify(current), "Admin inspection must not mutate game state.");
  assert((await request("/sessions?compact=true")).status === 400, "--compact requires --atom.");
});

Deno.test("daemon honors client source selection and rejects invalid ranges without registering sessions", async () => {
  const handler = requestHandler("127.0.0.1", 4317, "test-daemon");
  async function request(path, method = "GET", body = null) {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, {
      method,
      headers: { "content-type": "application/json" },
      ...(body == null ? {} : { body: JSON.stringify(body) }),
    }));
    return { status: response.status, ...await response.json() };
  }
  const created = await request("/sessions", "POST", { source: { file: "./level-data/levels.sok", from: 2, to: 3, level: 3 } });
  assert(created.status === 200, "Valid source selection must create a session.");
  assert(created.data.state.level === 2 && created.data.state.from === 2 && created.data.state.to === 3, "Starting level is the selected 1-based level, stored 0-based.");
  assert(created.data.state.prev === 1 && created.data.state.next === null, "Range bounds limit navigation.");
  const defaulted = await request("/sessions", "POST", { source: { from: 2 } });
  assert(defaulted.status === 200 && defaulted.data.state.level === 1 && defaulted.data.state.to === null, "Omitted level starts at from; omitted to stays unbounded.");
  for (const [body, status, code] of [
    [{ source: { from: 3, to: 2 } }, 400, "invalid-level-selection"],
    [{ source: { from: 2, to: 3, level: 4 } }, 400, "invalid-level-selection"],
    [{ source: { to: 99999 } }, 400, "invalid-level-selection"],
    [{ source: { from: 0 } }, 400, "invalid-level-selection"],
    [{ source: { file: "./level-data/nope.sok" } }, 404, "source-not-found"],
    [{ source: { from: 1.5 } }, 400, "invalid-arguments"],
  ]) {
    const rejected = await request("/sessions", "POST", body);
    assert(rejected.status === status && rejected.error.code === code, `Expected ${code} for ${JSON.stringify(body)}.`);
  }
  assert((await request("/sessions")).data.sessionCount === 2, "Failed creations leave no session or client behind.");
});

Deno.test("daemon meta commands undo/redo/reset return snapshots; navigation returns selected events", async () => {
  const handler = requestHandler("127.0.0.1", 4317, "test-daemon");
  async function request(path, method = "GET", key = null, body = null) {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, {
      method,
      headers: { "content-type": "application/json", ...(key == null ? {} : { authorization: `Bearer ${key}` }) },
      ...(body == null ? {} : { body: JSON.stringify(body) }),
    }));
    return { status: response.status, ...await response.json() };
  }
  const a = (await request("/sessions", "POST")).data;
  const path = `/sessions/${a.sessionId}/commands`;
  async function send(command, concurrency) {
    return await request(path, "POST", a.apiKey, { concurrency, command });
  }
  const move = moves(a.state.board).find(command => command.type === "move");
  const moved = await send(move, a.concurrency);
  assert(moved.status === 200 && moved.data.events.length === 1, "Setup move must succeed.");
  const staleUndo = await send({ type: "undo" }, a.concurrency);
  assert(staleUndo.status === 409 && staleUndo.error.code === "concurrency-mismatch" && staleUndo.data.state.board.worker !== a.state.board.worker, "Stale undo is rejected with compensating state.");
  const undone = await send({ type: "undo" }, moved.data.concurrency);
  assert(undone.status === 200 && !("events" in undone.data), "Undo returns a snapshot, not events.");
  assert(JSON.stringify(undone.data.state.board) === JSON.stringify(a.state.board), "Undo restores the initial board.");
  assert(undone.data.concurrency === a.concurrency, "Undo restores the initial token.");
  const redone = await send({ type: "redo" }, undone.data.concurrency);
  assert(redone.status === 200 && !("events" in redone.data), "Redo returns a snapshot, not events.");
  assert(redone.data.concurrency === moved.data.concurrency, "Redo restores the moved token.");
  const reset = await send({ type: "reset" }, redone.data.concurrency);
  assert(reset.status === 200 && !("events" in reset.data), "Reset returns a snapshot, not events.");
  assert(JSON.stringify(reset.data.state.board) === JSON.stringify(a.state.board), "Reset restores the level-entry board.");
  assert(reset.data.state.events.length === 1, "Reset restores the checkpoint event record.");
  const redoAfterReset = await send({ type: "redo" }, reset.data.concurrency);
  assert(redoAfterReset.status === 200 && redoAfterReset.error.code === "no-change" && redoAfterReset.data === null, "Reset flushes redo history.");
  const undoAtBoundary = await send({ type: "undo" }, reset.data.concurrency);
  assert(undoAtBoundary.status === 200 && undoAtBoundary.error.code === "no-change", "Undo at the loaded boundary is an accepted no-op.");
  const next = await send({ type: "next" }, reset.data.concurrency);
  assert(next.status === 200 && next.data.events.length === 1 && next.data.events[0].type === "selected", "Next returns the selected event.");
  const selected = (await request(`/sessions/${a.sessionId}`, "GET", a.apiKey)).data;
  assert(selected.state.level === 1, "Next selects level 2 (stored 1-based level minus one).");
  const prev = await send({ type: "prev" }, selected.concurrency);
  assert(prev.status === 200 && prev.data.events[0].type === "selected", "Prev returns the selected event.");
  const prevAtStart = await send({ type: "prev" }, prev.data.concurrency);
  assert(prevAtStart.status === 200 && prevAtStart.error.code === "no-change" && prevAtStart.data === null, "Prev at the first level is an accepted no-op.");
  const bad = await send({ type: "explode" }, prev.data.concurrency);
  assert(bad.status === 400 && bad.error.code === "invalid-arguments", "Unknown commands are rejected.");
});

Deno.test("daemon disconnect invalidates keys and soft/hard close ends sessions", async () => {
  const handler = requestHandler("127.0.0.1", 4317, "test-daemon");
  async function request(path, method = "GET", key = null, body = null) {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, {
      method,
      headers: { "content-type": "application/json", ...(key == null ? {} : { authorization: `Bearer ${key}` }) },
      ...(body == null ? {} : { body: JSON.stringify(body) }),
    }));
    return { status: response.status, ...(response.status === 204 ? {} : await response.json()) };
  }
  const a = (await request("/sessions", "POST")).data;
  const b = (await request(`/sessions/${a.sessionId}/join`, "POST")).data;
  assert(b.clientId !== a.clientId, "Join without a key creates a second client.");
  const blocked = await request(`/sessions/${a.sessionId}/close`, "POST", a.apiKey, {});
  assert(blocked.status === 409 && blocked.error.code === "session-in-use", "Soft close is blocked by the other attached client.");
  assert(blocked.data.clients.length === 1 && blocked.data.clients[0].clientId === b.clientId, "Blockers list excludes the requester.");
  assert((await request(`/sessions/${a.sessionId}`, "GET", a.apiKey)).status === 200, "Blocked soft close leaves the session alive.");
  assert((await request(`/sessions/${a.sessionId}/disconnect`, "POST", "bad-key")).status === 401, "Disconnect requires a valid key.");
  const disconnected = await request(`/sessions/${a.sessionId}/disconnect`, "POST", b.apiKey);
  assert(disconnected.status === 204, "Disconnect succeeds silently.");
  assert((await request(`/sessions/${a.sessionId}`, "GET", b.apiKey)).status === 401, "Disconnected key no longer authenticates.");
  assert((await request(`/sessions/${a.sessionId}/join`, "POST", b.apiKey)).status === 401, "Disconnected key cannot rejoin as the old identity.");
  assert((await request(`/sessions/${a.sessionId}/disconnect`, "POST", b.apiKey)).status === 401, "Second disconnect with the dead key fails.");
  const summary = (await request("/sessions")).data;
  assert(summary.sessions[0].clients.some(client => client.clientId === b.clientId && client.status === "disconnected"), "Disconnected record remains visible to admin.");
  const badMode = await request(`/sessions/${a.sessionId}/close`, "POST", a.apiKey, { mode: "explode" });
  assert(badMode.status === 400 && badMode.error.code === "invalid-arguments", "Unknown close modes are rejected.");
  assert((await request(`/sessions/${a.sessionId}/close`, "POST", a.apiKey, {})).status === 204, "Soft close succeeds once blockers disconnect.");
  assert((await request(`/sessions/${a.sessionId}`, "GET", a.apiKey)).status === 401, "Closed session keys are invalid.");
  assert((await request(`/sessions/${a.sessionId}/join`, "POST")).status === 404, "Closed session cannot be joined.");
  const c = (await request("/sessions", "POST")).data;
  const d = (await request(`/sessions/${c.sessionId}/join`, "POST")).data;
  assert(d.clientId !== c.clientId, "Second setup has two clients.");
  assert((await request(`/sessions/${c.sessionId}/close`, "POST", c.apiKey, { mode: "hard" })).status === 204, "Hard close ignores other attached clients.");
  assert((await request(`/sessions/${c.sessionId}`, "GET", d.apiKey)).status === 401, "Hard close invalidates every key.");
});

Deno.test("daemon presence derives idle status from daemon-stamped activity and ping", async () => {
  assert(statusOf({ lastActivityAt: 0 }, 45000) === "connected", "Exactly 45s is not yet idle.");
  assert(statusOf({ lastActivityAt: 0 }, 45001) === "idle", "Over 45s of silence is idle.");
  assert(statusOf({ lastActivityAt: 0, disconnected: true }, 1) === "disconnected", "Disconnected wins over presence.");
  let at = 1000000;
  const handler = requestHandler("127.0.0.1", 4317, "test-daemon", null, null, () => at);
  async function request(path, method = "GET", key = null) {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, {
      method,
      headers: { "content-type": "application/json", ...(key == null ? {} : { authorization: `Bearer ${key}` }) },
    }));
    return { status: response.status, ...(response.status === 204 ? {} : await response.json()) };
  }
  async function status() {
    return (await request("/sessions")).data.sessions[0].clients[0].status;
  }
  const a = (await request("/sessions", "POST")).data;
  assert(await status() === "connected", "Fresh client is connected.");
  at += 46000;
  assert(await status() === "idle", "Silent client becomes idle without disconnecting.");
  assert((await request(`/sessions/${a.sessionId}`, "GET", a.apiKey)).status === 200, "Idle client can still act.");
  assert(await status() === "connected", "Activity reactivates an idle client.");
  at += 46000;
  assert(await status() === "idle", "Client goes idle again.");
  assert((await request(`/sessions/${a.sessionId}/ping`, "POST", "bad-key")).status === 401, "Ping requires a valid key.");
  assert((await request(`/sessions/${a.sessionId}/ping`, "POST", a.apiKey)).status === 204, "Ping succeeds silently.");
  assert(await status() === "connected", "Ping refreshes presence.");
  assert((await request(`/sessions/${a.sessionId}/disconnect`, "POST", a.apiKey)).status === 204, "Disconnect succeeds.");
  at += 46000;
  assert(await status() === "disconnected", "Disconnected clients stay disconnected, never idle.");
});

Deno.test("daemon validates client kind/mode declarations and binds retained identities", async () => {
  const handler = requestHandler("127.0.0.1", 4317, "test-daemon");
  async function request(path, method = "GET", key = null, body = null) {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, {
      method,
      headers: { "content-type": "application/json", ...(key == null ? {} : { authorization: `Bearer ${key}` }) },
      ...(body == null ? {} : { body: JSON.stringify(body) }),
    }));
    return { status: response.status, ...await response.json() };
  }
  const browser = await request("/sessions", "POST", null, { kind: "browser", mode: "intermittent" });
  assert(browser.status === 200 && browser.data.kind === "browser" && browser.data.mode === "intermittent", "Declared kind/mode are recorded.");
  const badCreate = await request("/sessions", "POST", null, { kind: "robot" });
  assert(badCreate.status === 400 && badCreate.error.code === "invalid-arguments", "Unknown kinds are rejected.");
  const interactive = await request(`/sessions/${browser.data.sessionId}/join`, "POST", null, { kind: "browser", mode: "interactive" });
  assert(interactive.status === 200 && interactive.data.mode === "interactive", "Join declarations label the new client.");
  const badJoin = await request(`/sessions/${browser.data.sessionId}/join`, "POST", null, { mode: "telepathic" });
  assert(badJoin.status === 400 && badJoin.error.code === "invalid-arguments", "Unknown modes are rejected without creating a client.");
  const summary = (await request("/sessions")).data;
  assert(summary.sessionCount === 1 && summary.sessions[0].clientCount === 2, "Rejected declarations leave no client behind.");
  const retained = await request(`/sessions/${browser.data.sessionId}/join`, "POST", browser.data.apiKey);
  assert(retained.status === 200 && retained.data.clientId === browser.data.clientId && retained.data.kind === "browser", "Key-only retained join keeps its original binding.");
});

Deno.test("daemon status query returns board facts without a concurrency token", async () => {
  const handler = requestHandler("127.0.0.1", 4317, "test-daemon");
  async function request(path, method = "GET", key = null, body = null) {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, {
      method,
      headers: { "content-type": "application/json", ...(key == null ? {} : { authorization: `Bearer ${key}` }) },
      ...(body == null ? {} : { body: JSON.stringify(body) }),
    }));
    return { status: response.status, ...await response.json() };
  }
  const a = (await request("/sessions", "POST")).data;
  const queries = `/sessions/${a.sessionId}/queries`;
  assert((await request(queries, "POST", "bad-key", { query: { type: "status" } })).status === 401, "Queries require a valid key.");
  const unknown = await request(queries, "POST", a.apiKey, { query: { type: "teleport" } });
  assert(unknown.status === 400 && unknown.error.code === "invalid-arguments", "Unknown queries are rejected.");
  const status = await request(queries, "POST", a.apiKey, { query: { type: "status" } });
  assert(status.status === 200, "Status query succeeds without concurrency.");
  assert(status.data.solved === false && status.data.match === true, "Status reports solved/match facts.");
  assert(JSON.stringify(status.data.worker) === JSON.stringify(a.state.board.worker), "Status worker matches the board.");
  assert(status.data.crates === a.state.board.crates.length && status.data.dests === a.state.board.dests.length, "Status counts match the board.");
  assert(!("concurrency" in status.data) && !("state" in status.data), "Non-snapshot queries omit concurrency and state.");
});

Deno.test("daemon mints browser identities, answers CORS preflight, and streams SSE snapshots and events", async () => {
  const handler = requestHandler("127.0.0.1", 4317, "test-daemon");
  async function request(path, method = "GET", key = null, body = null) {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, {
      method,
      headers: { "content-type": "application/json", ...(key == null ? {} : { authorization: `Bearer ${key}` }) },
      ...(body == null ? {} : { body: JSON.stringify(body) }),
    }));
    return { response, status: response.status, ...(response.status === 204 ? {} : await response.json()) };
  }
  const created = await request("/sessions", "POST");
  assert(created.response.headers.get("access-control-allow-origin") === "*", "Actual responses carry CORS headers.");
  const a = created.data;
  const preflight = await handler(new Request(`http://127.0.0.1:4317/sessions/${a.sessionId}/stream`, {
    method: "OPTIONS",
    headers: { origin: "http://localhost:8080", "access-control-request-method": "GET", "access-control-request-headers": "authorization" },
  }));
  assert(preflight.status === 204 && preflight.headers.get("access-control-allow-origin") === "*", "Preflight succeeds for cross-origin browser streaming.");
  assert(preflight.headers.get("access-control-allow-headers")?.includes("authorization"), "Preflight allows the Authorization header.");
  const minted = await request(`/sessions/${a.sessionId}/join`, "POST", a.apiKey, { kind: "browser", mode: "interactive" });
  assert(minted.status === 200 && minted.data.clientId !== a.clientId, "Declared join with a valid key mints a distinct identity.");
  assert(minted.data.kind === "browser" && minted.data.mode === "interactive", "Minted identity records the browser declaration.");
  const retained = await request(`/sessions/${a.sessionId}/join`, "POST", minted.data.apiKey);
  assert(retained.data.clientId === minted.data.clientId, "Minted key without a declaration retains its identity.");
  assert((await request(`/sessions/${a.sessionId}/join`, "POST", "bad-key", { kind: "browser", mode: "interactive" })).status === 401, "Minting requires a valid session key.");
  const summary = (await request("/sessions")).data;
  assert(summary.sessions[0].clientCount === 2, "Failed minting created no client.");

  const streamPath = `/sessions/${a.sessionId}/stream`;
  assert((await request(streamPath, "GET", "bad-key")).status === 401, "Streaming requires a valid key.");
  const opening = await handler(new Request(`http://127.0.0.1:4317${streamPath}`, {
    headers: { authorization: `Bearer ${minted.data.apiKey}` },
  }));
  assert(opening.status === 200 && opening.headers.get("content-type")?.includes("text/event-stream"), "Stream opens as SSE.");
  const reader = opening.body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  async function nextFrame(kind) {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const split = buffered.indexOf("\n\n");
      if (split >= 0) {
        const text = buffered.slice(0, split);
        buffered = buffered.slice(split + 2);
        const data = text.split("\n").find(line => line.startsWith("data:"))?.slice(5).trim();
        const frame = JSON.parse(data);
        if (frame.kind === kind) return frame;
        continue;
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffered += decoder.decode(value, { stream: true });
    }
    throw new Error(`Timed out waiting for ${kind} frame; buffered=${JSON.stringify(buffered)}`);
  }
  const initial = await nextFrame("snapshot");
  assert(initial.sessionId === a.sessionId && initial.concurrency === a.concurrency, "First frame is the current snapshot.");
  assert(JSON.stringify(initial.state.board) === JSON.stringify(a.state.board), "Stream snapshot matches the session snapshot.");
  const move = moves(a.state.board).find(command => command.type === "move");
  const moved = await request(`/sessions/${a.sessionId}/commands`, "POST", a.apiKey, { concurrency: a.concurrency, command: move });
  assert(moved.status === 200 && moved.data.events.length === 1, "Setup move succeeds.");
  const eventFrame = await nextFrame("event");
  assert(eventFrame.event.type === "moved" && eventFrame.event.eventId === moved.data.events[0].eventId, "Stream broadcasts the recorded event with its eventId.");
  assert(eventFrame.concurrency === moved.data.concurrency, "Event frames carry the post-event concurrency token.");
  const undone = await request(`/sessions/${a.sessionId}/commands`, "POST", a.apiKey, { concurrency: moved.data.concurrency, command: { type: "undo" } });
  assert(undone.status === 200, "Undo succeeds.");
  const fallback = await nextFrame("snapshot");
  assert(fallback.concurrency === a.concurrency, "Undo uses a snapshot fallback frame with the restored token.");
  await reader.cancel();
});

Deno.test("raw string commands and queries are parsed and validated at the daemon", async () => {
  const handler = requestHandler("127.0.0.1", 4317, "test-daemon");
  async function request(path, method = "GET", key = null, body = null) {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, {
      method,
      headers: { "content-type": "application/json", ...(key == null ? {} : { authorization: `Bearer ${key}` }) },
      ...(body == null ? {} : { body: JSON.stringify(body) }),
    }));
    return { status: response.status, ...await response.json() };
  }
  const created = (await request("/sessions", "POST", null, { source: { file: "./level-data/levels.sok" } })).data;
  const path = `/sessions/${created.sessionId}`;
  // levels.sok level 1 opens with the solution's first steps: up, then right.
  const moved = await request(`${path}/commands`, "POST", created.apiKey, { concurrency: created.concurrency, command: "move up right" });
  assert(moved.status === 200 && moved.error == null, "Raw plural move succeeds.");
  assert(moved.data.events.length === 1, "Raw plural move realizes exactly one event.");
  assert(JSON.stringify(moved.data.events[0].details) === JSON.stringify({ directions: ["up", "right"] }), "The event mirrors the raw command directions.");
  const afterMove = (await request(path, "GET", created.apiKey)).data;
  assert(afterMove.state.events.length === created.state.events.length + 1, "One event was recorded for the whole command.");
  const snapshot = (await request(path, "GET", created.apiKey)).data;
  const blocked = await request(`${path}/commands`, "POST", created.apiKey, { concurrency: snapshot.concurrency, command: "move left left left left left" });
  assert(blocked.status === 200 && blocked.error?.code === "no-change", "A blocked step rejects the raw move as no-change.");
  assert(JSON.stringify((await request(path, "GET", created.apiKey)).data.state) === JSON.stringify(afterMove.state), "A rejected raw move applies nothing.");
  const invalid = await request(`${path}/commands`, "POST", created.apiKey, { concurrency: snapshot.concurrency, command: "move sideways" });
  assert(invalid.status === 400 && invalid.error.code === "invalid-arguments", "An invalid raw direction is rejected by the daemon.");
  const extra = await request(`${path}/commands`, "POST", created.apiKey, { concurrency: snapshot.concurrency, command: "next please" });
  assert(extra.status === 400 && extra.error.code === "invalid-arguments", "Extra tokens on a bare verb are rejected.");
  assert(JSON.stringify((await request(path, "GET", created.apiKey)).data.state) === JSON.stringify(afterMove.state), "Rejected raw commands apply nothing.");
  const undone = await request(`${path}/commands`, "POST", created.apiKey, { concurrency: snapshot.concurrency, command: "undo" });
  assert(undone.status === 200 && JSON.stringify(undone.data.state) === JSON.stringify(created.state), "One undo steps back the whole raw plural command.");
  const status = await request(`${path}/queries`, "POST", created.apiKey, { query: "status" });
  assert(status.status === 200 && status.data.solved === false && status.data.worker != null, "Raw status query succeeds.");
  const badQuery = await request(`${path}/queries`, "POST", created.apiKey, { query: "status please" });
  assert(badQuery.status === 400 && badQuery.error.code === "invalid-arguments", "Malformed raw query is rejected.");
});

Deno.test("snapshot SHA depends only on board and does not leak or modify top-level levels", () => {
  const seed = init();
  seed.levels = [{ internal: true }];
  const first = snapshotOf(sokoban(seed));
  const second = snapshotOf(sokoban({ ...seed, level: 5, events: [{ type: "example", details: { levels: seed.levels } }] }));
  assert(first.concurrency.length === 6 && first.concurrency === second.concurrency, "Metadata and event history must not affect SHA.");
  assert(!("levels" in first.state) && seed.levels.length === 1, "Projection must not mutate the world.");
  assert(second.state.events[0].details.levels.length === 1, "Event payloads must remain intact.");
});
