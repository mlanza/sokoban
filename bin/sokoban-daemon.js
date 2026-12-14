#!/usr/bin/env -S deno run --allow-net --allow-read

import { Command } from "jsr:@cliffy/command";
import { createHash } from "node:crypto";
import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { init, status as boardStatus } from "../libs/sokoban/core.js";
import { sokoban } from "../libs/sokoban/shell.js";
import load from "../libs/sokoban/load.js";
import { collectionFile, configureLevelData, defaultLevelData, levelDataConfig } from "../libs/sokoban/level-data.js";

export function endpointOf(host, port) {
  return `http://${host}:${port}`;
}

export function makeEnvelope(data, error = null) {
  return { error, data };
}

export function healthData(host, port, daemonId) {
  return {
    endpoint: endpointOf(host, port),
    daemonId,
    status: "listening",
  };
}

export const IDLE_MS = 45000;

export function statusOf(client, at = Date.now()) {
  if (client.disconnected) return "disconnected";
  if (client.lastActivityAt == null) return client.status ?? "connected";
  return at - client.lastActivityAt > IDLE_MS ? "idle" : "connected";
}

function touch(client, at, ping = false) {
  client.lastActivityAt = at;
  if (ping) client.lastPingAt = at;
}

export function sessionSummary(session, now = () => Date.now()) {
  const at = typeof now === "number" ? now : now();
  return {
    sessionId: session.sessionId,
    clientCount: session.clients.length,
    clients: session.clients.map(client => ({
      clientId: client.clientId,
      kind: client.kind,
      mode: client.mode,
      status: statusOf(client, at),
    })),
  };
}

function shortId(prefix) {
  return `${prefix}${crypto.randomUUID().replaceAll("-", "").slice(0, 6)}`;
}

function makeRegistry() {
  return { sessions: new Map() };
}

export function snapshotOf(game) {
  const world = _.deref(game);
  const { levels: _levels, ...state } = world;
  return {
    state,
    concurrency: createHash("sha256").update(JSON.stringify(world.board ?? null)).digest("hex").slice(0, 6),
  };
}

function errorEnvelope(status, code, message, data = null) {
  return makeEnvelope(data, { status, code, message });
}

function sessionData(session, client, daemonId, endpoint) {
  return {
    endpoint,
    daemonId,
    sessionId: session.sessionId,
    clientId: client.clientId,
    apiKey: client.apiKey,
    kind: client.kind,
    mode: client.mode,
    ...snapshotOf(session.game),
  };
}

function declarationOf(body) {
  const kind = body?.kind ?? "cli";
  const mode = body?.mode ?? "intermittent";
  if (!["cli", "browser"].includes(kind) || !["intermittent", "interactive"].includes(mode)) {
    return { error: errorEnvelope(400, "invalid-arguments", "Client kind must be cli or browser; mode must be intermittent or interactive.") };
  }
  return { kind, mode };
}

function newClient(at = Date.now(), declaration = {}) {
  return {
    clientId: shortId("c"),
    apiKey: shortId("ak_"),
    kind: declaration.kind ?? "cli",
    mode: declaration.mode ?? "intermittent",
    disconnected: false,
    lastActivityAt: at,
    lastPingAt: null,
    lastDisconnectAt: null,
  };
}

function sourceOf(body, levelData) {
  const source = body?.source ?? {};
  if (source == null || typeof source !== "object" || Array.isArray(source)) {
    return { error: errorEnvelope(400, "invalid-arguments", "Source must be an object with levelData, from, to, and level fields.") };
  }
  for (const key of ["from", "to", "level"]) {
    if (source[key] != null && !Number.isInteger(source[key])) {
      return { error: errorEnvelope(400, "invalid-arguments", `Source ${key} must be a whole number.`) };
    }
  }
  if (Object.hasOwn(source, "file")) {
    return { error: errorEnvelope(400, "invalid-arguments", "Use source.levelData with a collection name instead of source.file.") };
  }
  let file;
  try {
    file = collectionFile(levelData, source.levelData);
  } catch (error) {
    return { error: errorEnvelope(400, "invalid-arguments", error.message) };
  }
  const from = source.from ?? 1;
  const to = source.to;
  if (from < 1 || (to != null && (to < 1 || to < from)) || (source.level != null && source.level < 1)) {
    return { error: errorEnvelope(400, "invalid-level-selection", "The requested range or starting level is invalid.") };
  }
  return { source: { file, from: source.from ?? null, to: source.to ?? null, level: source.level ?? null } };
}

async function createSession(registry, daemonId, endpoint, body = {}, now = () => Date.now(), levelData = levelDataConfig(defaultLevelData, true)) {
  const { source, error } = sourceOf(body, levelData);
  if (error != null) return error;
  const declaration = declarationOf(body);
  if (declaration.error != null) return declaration.error;
  // Load before registration: a failed load leaves no session or client behind.
  const game = sokoban(init({
    file: source.file,
    from: source.from,
    to: source.to,
    level: (source.level ?? source.from ?? 1) - 1,
  }), load);
  try {
    await $.dispatch(game, { type: "load" });
  } catch (err) {
    return errorEnvelope(err instanceof Deno.errors.NotFound ? 404 : 400,
      err instanceof Deno.errors.NotFound ? "source-not-found" : "invalid-level-selection", err.message);
  }
  const count = _.deref(game).levels?.length ?? 0;
  const from = source.from ?? 1;
  const to = source.to ?? count;
  const level = source.level ?? from;
  if (from > count || to > count || level < from || level > to) {
    return errorEnvelope(400, "invalid-level-selection", "The requested range or starting level is invalid.");
  }
  const client = newClient(now(), declaration);
  const session = { sessionId: shortId("s"), game, clients: [client] };
  registry.sessions.set(session.sessionId, session);
  return makeEnvelope(sessionData(session, client, daemonId, endpoint));
}

function joinSession(registry, sessionId, daemonId, endpoint, apiKey = null, now = () => Date.now(), body = {}) {
  if (body?.source != null) {
    return errorEnvelope(400, "invalid-arguments", "Level-data selection belongs to session creation, not joining.");
  }
  const declaration = declarationOf(body);
  if (declaration.error != null) return declaration.error;
  const session = registry.sessions.get(sessionId);
  if (apiKey != null) {
    const client = session?.clients.find(entry => entry.apiKey != null && entry.apiKey === apiKey);
    if (client == null) {
      return errorEnvelope(401, "invalid-api-key", "A valid API key is required.");
    }
    touch(client, now());
    // A declared join authorized by a valid session key mints a new distinct identity;
    // a key with no declaration retains the existing permanently bound identity.
    if (body?.kind == null && body?.mode == null) {
      return makeEnvelope(sessionData(session, client, daemonId, endpoint));
    }
    const fresh = newClient(now(), declaration);
    session.clients.push(fresh);
    return makeEnvelope(sessionData(session, fresh, daemonId, endpoint));
  }
  if (session == null) {
    return errorEnvelope(404, "session-not-found", "The session was not found.");
  }
  const client = newClient(now(), declaration);
  session.clients.push(client);
  return makeEnvelope(sessionData(session, client, daemonId, endpoint));
}

function clientOf(registry, sessionId, request) {
  const session = registry.sessions.get(sessionId);
  const authorization = request.headers.get("authorization");
  const client = session?.clients.find(entry => entry.apiKey != null && authorization === `Bearer ${entry.apiKey}`);
  return client == null ? {} : { session, client };
}

function disconnectSession(registry, sessionId, request, now = () => Date.now()) {
  const { client } = clientOf(registry, sessionId, request);
  if (client == null) {
    return errorEnvelope(401, "invalid-api-key", "A valid API key is required.");
  }
  client.apiKey = null;
  client.disconnected = true;
  client.lastDisconnectAt = now();
  return null;
}

function pingSession(registry, sessionId, request, now = () => Date.now()) {
  const { client } = clientOf(registry, sessionId, request);
  if (client == null) {
    return errorEnvelope(401, "invalid-api-key", "A valid API key is required.");
  }
  touch(client, now(), true);
  return null;
}

function closeSession(registry, sessionId, request, body, now = () => Date.now()) {
  const { session, client } = clientOf(registry, sessionId, request);
  if (client == null) {
    return errorEnvelope(401, "invalid-api-key", "A valid API key is required.");
  }
  const mode = body.mode ?? "soft";
  if (!["soft", "hard"].includes(mode)) {
    return errorEnvelope(400, "invalid-arguments", "Close mode must be soft or hard.");
  }
  if (mode === "soft") {
    const blockers = session.clients.filter(entry => entry !== client && !entry.disconnected);
    if (blockers.length > 0) {
      const at = now();
      return errorEnvelope(409, "session-in-use", "Other clients are still attached.", {
        clients: blockers.map(entry => ({ clientId: entry.clientId, status: statusOf(entry, at) })),
      });
    }
  }
  registry.sessions.delete(sessionId);
  return null;
}

const directions = ["up", "down", "left", "right"];

// Intermittent callers supply domain actions as one raw command-line string; the daemon owns translating and validating it. Structured commands from interactive clients are normalized to the same shape.
function wordsOf(text) {
  return typeof text === "string" && text.trim() !== "" ? text.trim().split(/\s+/) : null;
}

function commandFromString(text) {
  const words = wordsOf(text);
  if (words == null) return null;
  const [head, ...rest] = words;
  if (head === "move") {
    return rest.length > 0 && rest.every(direction => directions.includes(direction))
      ? { type: "move", details: { directions: [...rest] } }
      : null;
  }
  return ["next", "prev", "reset", "undo", "redo"].includes(head) && rest.length === 0 ? { type: head } : null;
}

function queryFromString(text) {
  const words = wordsOf(text);
  return words != null && words.length === 1 && words[0] === "status" ? { type: "status" } : null;
}

function normalizeCommand(command) {
  if (typeof command === "string") return commandFromString(command);
  if (command?.type !== "move") return command;
  const list = Array.isArray(command.details?.directions) ? command.details.directions
    : command.details?.direction != null ? [command.details.direction]
    : null;
  return list != null && list.length > 0 && list.every(direction => directions.includes(direction))
    ? { type: "move", details: { directions: [...list] } }
    : null;
}

function querySession(registry, sessionId, request, body, now = () => Date.now()) {
  const { session, client } = clientOf(registry, sessionId, request);
  if (client == null) {
    return errorEnvelope(401, "invalid-api-key", "A valid API key is required.");
  }
  touch(client, now());
  const query = typeof body.query === "string" ? queryFromString(body.query) : body.query;
  if (query?.type !== "status") {
    return errorEnvelope(400, "invalid-arguments", "Queries are status.");
  }
  const board = _.deref(session.game).board;
  if (board == null) {
    return errorEnvelope(400, "invalid-arguments", "No board is loaded.");
  }
  return makeEnvelope(boardStatus(board));
}

function operateSession(registry, sessionId, request, body, action, now = () => Date.now()) {
  const { session, client } = clientOf(registry, sessionId, request);
  if (client == null) {
    return errorEnvelope(401, "invalid-api-key", "A valid API key is required.");
  }
  touch(client, now());
  const snapshot = snapshotOf(session.game);
  if (action === "snapshot") {
    return makeEnvelope(snapshot);
  }
  if (body.concurrency == null) {
    return errorEnvelope(400, "concurrency-required", "A concurrency token is required.");
  }
  if (body.concurrency !== snapshot.concurrency) {
    return errorEnvelope(409, "concurrency-mismatch", "The board has changed.", { events: null, ...snapshot });
  }
  const command = normalizeCommand(body.command);
  const known = ["move", "next", "prev", "reset", "undo", "redo"];
  if (!known.includes(command?.type)) {
    return errorEnvelope(400, "invalid-arguments", "Commands are move <direction...>, next, prev, reset, undo, or redo.");
  }
  // Synchronous compare and dispatch: no request can intervene between them.
  const before = _.deref(session.game).events.length;
  try {
    $.dispatch(session.game, command);
  } catch (err) {
    if (err instanceof RangeError) {
      return errorEnvelope(200, "no-change", "The operation made no change.");
    }
    return errorEnvelope(400, "invalid-arguments", err.message);
  }
  // Meta commands (undo/redo/reset) move the Journal cursor or flush it; they return a snapshot, not events.
  if (["undo", "redo", "reset"].includes(command.type)) {
    return makeEnvelope(snapshotOf(session.game));
  }
  const events = _.deref(session.game).events.slice(before);
  if (events.length === 0) {
    return errorEnvelope(200, "no-change", "The operation made no change.");
  }
  return makeEnvelope({ events, concurrency: snapshotOf(session.game).concurrency });
}

function compactAtom(value) {
  if (Array.isArray(value)) return value.map(compactAtom);
  if (value == null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => key !== "levels")
    .map(([key, child]) => [key, compactAtom(child)]));
}

function inspectData(host, port, daemonId, registry, options, now = () => Date.now()) {
  return {
    ...healthData(host, port, daemonId),
    sessionCount: registry.sessions.size,
    sessions: Array.from(registry.sessions.values(), session => ({
      ...sessionSummary(session, now),
      ...(options.atom ? {
        atom: options.compact ? compactAtom(_.deref(session.game)) : _.deref(session.game),
        compact: options.compact,
        concurrency: snapshotOf(session.game).concurrency,
      } : {}),
    })),
  };
}

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type",
};

function withCors(response) {
  for (const [name, value] of Object.entries(corsHeaders)) {
    response.headers.set(name, value);
  }
  return response;
}

function streamSession(registry, sessionId, request, now = () => Date.now()) {
  const { session, client } = clientOf(registry, sessionId, request);
  if (client == null) {
    return errorEnvelope(401, "invalid-api-key", "A valid API key is required.");
  }
  touch(client, now());
  const encoder = new TextEncoder();
  let unsubscribe = null;
  let closed = false;
  function send(controller, data) {
    if (closed) return;
    try {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
    } catch {
      closed = true;
    }
  }
  const stream = new ReadableStream({
    start(controller) {
      // Snapshot and subscribe with no await between them, so no dispatch can slip between the two.
      const initial = snapshotOf(session.game);
      unsubscribe = $.sub(session.game, ([curr, prior]) => {
        if (prior == null || closed) return;
        const before = prior.events ?? [];
        const after = curr.events ?? [];
        const appended = after.length > before.length
          && before.every((event, index) => after[index] === event || (event.eventId != null && after[index].eventId === event.eventId));
        if (appended) {
          const token = snapshotOf(session.game).concurrency;
          for (const event of after.slice(before.length)) {
            send(controller, { kind: "event", sessionId, event, concurrency: token });
          }
        } else {
          send(controller, { kind: "snapshot", sessionId, ...snapshotOf(session.game) });
        }
      });
      send(controller, { kind: "snapshot", sessionId, ...initial });
    },
    cancel() {
      closed = true;
      unsubscribe?.();
      unsubscribe = null;
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
      ...corsHeaders,
    },
  });
}

function routePath(pathname) {
  return pathname.split("/").filter(Boolean);
}

export function requestHandler(host, port, daemonId, registryOrShutdown = null, shutdown = null, now = () => Date.now(), levelData = levelDataConfig(defaultLevelData, true)) {
  let registry = registryOrShutdown;
  if (typeof registryOrShutdown === "function") {
    shutdown = registryOrShutdown;
    registry = null;
  }
  registry ??= makeRegistry();

  async function handle(request) {
    const { pathname, searchParams } = new URL(request.url);
    const endpoint = endpointOf(host, port);
    const [root, sessionId, action] = routePath(pathname);

    if (request.method === "GET" && (pathname === "/" || pathname === "/health")) {
      return Response.json(makeEnvelope(healthData(host, port, daemonId)));
    }

    if (request.method === "GET" && pathname === "/sessions") {
      const options = { atom: searchParams.get("atom") === "true", compact: searchParams.get("compact") === "true" };
      if (options.compact && !options.atom) {
        return Response.json(errorEnvelope(400, "invalid-arguments", "--compact requires --atom."), { status: 400 });
      }
      return Response.json(makeEnvelope(inspectData(host, port, daemonId, registry, options, now)));
    }

    if (request.method === "POST" && pathname === "/sessions") {
      let body = {};
      const text = await request.text();
      if (text !== "") {
        try {
          body = JSON.parse(text);
        } catch {
          return Response.json(errorEnvelope(400, "invalid-arguments", "Supply a JSON object."), { status: 400 });
        }
      }
      const envelope = await createSession(registry, daemonId, endpoint, body, now, levelData);
      return Response.json(envelope, { status: envelope.error?.status ?? 200 });
    }

    if (request.method === "POST" && root === "sessions" && sessionId != null && action === "join") {
      const authorization = request.headers.get("authorization");
      let body = {};
      const text = await request.text();
      if (text !== "") {
        try {
          body = JSON.parse(text) ?? {};
        } catch {
          return Response.json(errorEnvelope(400, "invalid-arguments", "Supply a JSON object."), { status: 400 });
        }
      }
      const envelope = joinSession(registry, sessionId, daemonId, endpoint,
        authorization == null ? null : authorization.replace(/^Bearer /, ""), now, body);
      return Response.json(envelope, { status: envelope.error?.status ?? 200 });
    }

    if (request.method === "POST" && root === "sessions" && sessionId != null && action === "ping") {
      const envelope = pingSession(registry, sessionId, request, now);
      if (envelope == null) return new Response(null, { status: 204 });
      return Response.json(envelope, { status: envelope.error.status });
    }

    if (request.method === "POST" && root === "sessions" && sessionId != null && ["disconnect", "close"].includes(action)) {
      let body = {};
      const text = await request.text();
      if (text !== "") {
        try {
          body = JSON.parse(text);
        } catch {
          return Response.json(errorEnvelope(400, "invalid-arguments", "Supply a JSON object."), { status: 400 });
        }
      }
      const envelope = action === "disconnect"
        ? disconnectSession(registry, sessionId, request, now)
        : closeSession(registry, sessionId, request, body ?? {}, now);
      if (envelope == null) return new Response(null, { status: 204 });
      return Response.json(envelope, { status: envelope.error.status });
    }

    if (request.method === "GET" && root === "sessions" && sessionId != null && action === "stream") {
      const result = streamSession(registry, sessionId, request, now);
      return result instanceof Response
        ? result
        : Response.json(result, { status: result.error.status });
    }

    if (root === "sessions" && sessionId != null
        && ((request.method === "GET" && action == null) || (request.method === "POST" && ["commands", "queries"].includes(action)))) {
      let body = {};
      if (request.method === "POST") {
        try {
          body = await request.json();
          if (body == null || typeof body !== "object" || Array.isArray(body)) throw new Error();
        } catch {
          return Response.json(errorEnvelope(400, "invalid-arguments", "Supply a JSON command object."), { status: 400 });
        }
      }
      const envelope = action === "queries"
        ? querySession(registry, sessionId, request, body, now)
        : operateSession(registry, sessionId, request, body, action ?? "snapshot", now);
      return Response.json(envelope, { status: envelope.error?.status ?? 200 });
    }

    if (request.method === "POST" && pathname === "/shutdown" && shutdown != null) {
      setTimeout(shutdown, 0);
      return new Response(null, { status: 204 });
    }

    return Response.json(errorEnvelope(404, "not-found", "Not found."), { status: 404 });
  }

  return async function (request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    return withCors(await handle(request));
  };
}

export function listenOptions({ listen, host, port } = {}) {
  if (listen == null) return { host, port };
  if (host != null || port != null) throw new Error("Use --listen or --host/--port, not both.");
  const address = new URL(`http://${listen}`);
  if (address.username || address.password || address.pathname !== "/" || address.search || address.hash
      || !/^(\[[^\]]+\]|[^:/]+):\d+$/.test(listen)) {
    throw new Error("--listen requires host:port (for IPv6, [host]:port), without a URL scheme.");
  }
  const listenPort = Number(listen.slice(listen.lastIndexOf(":") + 1));
  if (!Number.isInteger(listenPort) || listenPort < 1 || listenPort > 65535) {
    throw new Error("--listen port must be between 1 and 65535.");
  }
  return { host: address.hostname.replace(/^\[|\]$/g, ""), port: listenPort };
}

export async function startDaemon({ host = "127.0.0.1", port = 4317, levelData: path = defaultLevelData } = {}) {
  const levelData = await configureLevelData(path);
  const daemonId = shortId("d");
  const endpoint = endpointOf(host, port);
  const registry = makeRegistry();
  console.error(`Sokoban daemon listening at ${endpoint}`);
  function shutdown() {
    return server.shutdown();
  }
  const server = Deno.serve({ hostname: host, port }, requestHandler(host, port, daemonId, registry, shutdown, undefined, levelData));
  return { daemonId, endpoint, server };
}

if (import.meta.main) {
  await new Command()
    .helpOption("-h, --help", "Show usage, examples, and current limitations.", { standalone: false })
    .name("sokoban-daemon")
    .description(`Long-running Sokoban HTTP daemon; client and admin CLIs exit after requests.

TRACER BULLET: starts with zero sessions and exposes health metadata, session inspection, interactive SSE session streams, and administrative shutdown. Game session management is still intentionally small.

Defaults to loopback port 4317. Use different ports for multiple daemons.
Startup diagnostics go to stderr. Stop with daemon-admin stop --endpoint <url>.
This POC is not a security boundary; do not expose it to untrusted networks.`)
    .globalOption("--agent", "Agent invocation; same protocol, no interactive prompts.")
    .example("Start locally", "sokoban-daemon --listen 127.0.0.1:4317")
    .example("Separate bind options", "sokoban-daemon --host 127.0.0.1 --port 4317")
    .example("Another daemon", "sokoban-daemon --port 4318")
    .option("--level-data <path:string>", "Collection directory (default: ./level-data) or .sok file overriding the default collection; siblings remain selectable.")
    .option("--listen <address:string>", "HTTP bind address as host:port; cannot combine with --host or --port.")
    .option("--host <host:string>", "Bind host (default: 127.0.0.1).")
    .option("--port <port:number>", "Bind port (1-65535; default: 4317).")
    .action(async options => {
      const { server } = await startDaemon({ ...listenOptions(options), levelData: options.levelData });
      await server.finished;
    })
    .parse(Deno.args);
}
