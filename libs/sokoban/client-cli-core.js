import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

export const defaultHost = "127.0.0.1";
export const defaultPort = 4317;
const defaultDaemonUrl = `http://${defaultHost}:${defaultPort}`;

export class CliError extends Error {
  constructor(message, code = 64) {
    super(message);
    this.name = "CliError";
    this.code = code;
  }
}

export function normalizeDaemonUrl(url = defaultDaemonUrl) {
  const parsed = new URL(url);
  if (!/^https?:$/.test(parsed.protocol)) {
    throw new CliError("Use an http or https daemon URL.");
  }

  return parsed.toString().replace(/\/$/, "");
}

export function daemonUrlOf(host = defaultHost, port = defaultPort) {
  return normalizeDaemonUrl(`http://${host}:${port}`);
}

export function healthUrl(url = defaultDaemonUrl) {
  return new URL("/health", normalizeDaemonUrl(url)).toString();
}

export function launchIntentOf(options = {}) {
  if (options.kbd && !options.interactive) {
    throw new CliError("--kbd requires -i interactive mode.");
  }
  const sessionId = options.sessionId != null && options.sessionId !== "" ? String(options.sessionId) : null;
  const source = Object.fromEntries(["levelData", "from", "to", "level"]
    .filter(key => options[key] != null)
    .map(key => [key, key === "levelData" ? String(options[key]) : options[key]]));

  if (sessionId == null) {
    if (options.apiKey != null) {
      throw new CliError("Do not combine creating a session with --api-key.");
    }
    return { mode: "new", ...(Object.keys(source).length > 0 ? { source } : {}) };
  }
  if (Object.keys(source).length > 0) {
    throw new CliError("Source choices (--level-data, --from, --to, --level) require creating a session.");
  }
  return { mode: "join", sessionId, apiKey: options.apiKey != null ? String(options.apiKey) : null };
}

// The session subcommand verb supplies the mode explicitly: `session new`
// creates (source choices allowed, no --session-id/--api-key), `session
// join` attaches to an existing session (--session-id required; --api-key
// reuses a retained identity, its absence mints a new one). Flag presence
// no longer decides create-vs-join.
export function sessionIntentOf(options = {}, mode) {
  if (mode === "new") {
    if (options.sessionId != null) {
      throw new CliError("session new does not take --session-id; use session join.");
    }
    return launchIntentOf({ ...options, sessionId: null });
  }
  if (mode === "join") {
    if (options.sessionId == null || options.sessionId === "") {
      throw new CliError("session join requires --session-id.");
    }
    return launchIntentOf(options);
  }
  throw new CliError(`Unknown session mode: ${mode}`);
}

async function parseEnvelope(response, errorMessage) {
  try {
    return await response.json();
  } catch {
    throw new CliError(errorMessage, response.status >= 500 ? 70 : 69);
  }
}

export async function fetchDaemonHealth(url = defaultDaemonUrl, fetcher = fetch) {
  const response = await fetcher(healthUrl(url));
  if (!response.ok) {
    throw new CliError(`Daemon health request failed with ${response.status}.`, response.status >= 500 ? 70 : 69);
  }

  const envelope = await response.json();
  if (envelope.error != null || envelope.data?.status !== "listening"
      || typeof envelope.data.daemonId !== "string") {
    throw new CliError("The endpoint is not a compatible Sokoban daemon.", 69);
  }
  return envelope.data;
}

export async function waitForDaemonHealth(url = defaultDaemonUrl, fetcher = fetch, attempts = 50, delay = 100) {
  let error = null;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fetchDaemonHealth(url, fetcher);
    } catch (caught) {
      error = caught;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  throw error ?? new CliError("Daemon did not become ready.");
}

export async function startLocalDaemon(host = defaultHost, port = defaultPort) {
  const daemonScript = new URL("../../bin/sokoban-daemon.js", import.meta.url);
  const child = spawn(Deno.execPath(),
    ["run", "--allow-net", "--allow-read", fileURLToPath(daemonScript), "--agent", "--host", host, "--port", String(port)],
    { detached: true, stdio: "ignore" });
  child.unref();
  console.error(`Started local daemon pid ${child.pid} at ${daemonUrlOf(host, port)}`);
  return child;
}

const stationableHosts = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0"]);

// --host/--port and --endpoint name the same endpoint (an explicit
// --endpoint takes precedence). The station is where a daemon can be
// started locally: an http loopback (or unspecified-bind) host. Remote or
// https endpoints are never stationed — starting a daemon on this
// machine would not make the endpoint answer.
function stationOf(options = {}) {
  if (options.endpoint != null) {
    const url = new URL(normalizeDaemonUrl(options.endpoint));
    if (url.protocol !== "http:") {
      return null;
    }
    const host = url.hostname.replace(/^\[(.*)\]$/, "$1");
    if (!stationableHosts.has(host)) {
      return null;
    }
    return { host, port: url.port === "" ? 80 : Number(url.port) };
  }
  const host = options.host ?? defaultHost;
  return stationableHosts.has(host) ? { host, port: options.port ?? defaultPort } : null;
}

export async function ensureDaemonHealth(options = {}, dependencies = {}) {
  const fetcher = dependencies.fetcher ?? fetch;
  const starter = dependencies.starter ?? startLocalDaemon;
  const daemonUrl = options.endpoint != null
    ? normalizeDaemonUrl(options.endpoint)
    : daemonUrlOf(options.host, options.port);

  try {
    return await fetchDaemonHealth(daemonUrl, fetcher);
  } catch (err) {
    // A reachable-but-incompatible endpoint (CliError from the health
    // shape/status checks) is never displaced by stationing our daemon.
    if (err instanceof CliError || err instanceof SyntaxError) {
      throw err;
    }
    const station = stationOf(options);
    if (station == null) {
      throw err;
    }
    await starter(station.host, station.port);
    return await waitForDaemonHealth(daemonUrl, fetcher);
  }
}

export async function connectSession(url, intent, fetcher = fetch) {
  const endpoint = normalizeDaemonUrl(url);
  const route = intent.mode === "new"
    ? new URL("/sessions", endpoint)
    : new URL(`/sessions/${encodeURIComponent(intent.sessionId)}/join`, endpoint);
  const response = await fetcher(route, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(intent.apiKey == null ? {} : { authorization: `Bearer ${intent.apiKey}` }),
    },
    body: JSON.stringify(intent.mode === "new" && intent.source != null ? { source: intent.source } : {}),
  });
  const envelope = await parseEnvelope(response, "The endpoint is not a compatible Sokoban daemon.");
  if (!response.ok || envelope.error != null) {
    const message = envelope.error?.message ?? `Session request failed with ${response.status}.`;
    const error = new CliError(message);
    error.diagnostic = envelope.error;
    throw error;
  }
  return envelope.data;
}

const lifecycleTypes = ["state", "disconnect", "ping", "close"];

function requireSession(request) {
  if (request.sessionId == null || request.sessionId === "" || request.apiKey == null || request.apiKey === "") {
    throw new CliError("Operations require --session-id and --api-key.");
  }
}

// The client validates only its own surface (addressing and credentials). Domain strings travel raw; the daemon parses and validates them.
export async function operateSession(url, request, fetcher = fetch) {
  if (request.kind === "query" && typeof request.query === "string" && request.query.trim() === "level-data") {
    const response = await fetcher(new URL("/level-data", url));
    return await parseEnvelope(response, "The endpoint is not a compatible Sokoban daemon.");
  }
  requireSession(request);
  const { kind } = request;
  if (kind !== "command" && kind !== "query" && !lifecycleTypes.includes(kind)) {
    throw new CliError(`Unknown operation kind: ${kind}`);
  }
  const suffix = kind === "command" ? "/commands"
    : kind === "query" ? "/queries"
    : kind === "state" ? ""
    : `/${kind}`;
  const route = `/sessions/${encodeURIComponent(request.sessionId)}${suffix}`;
  const method = kind === "state" ? "GET" : "POST";
  const body = kind === "command" ? { concurrency: request.concurrency, command: request.command }
    : kind === "query" ? { query: request.query }
    : kind === "close" ? { mode: request.mode ?? "soft" }
    : kind === "state" ? null
    : {};
  const response = await fetcher(new URL(route, url), {
    method,
    headers: { authorization: `Bearer ${request.apiKey}`, "content-type": "application/json" },
    ...(body == null ? {} : { body: JSON.stringify(body) }),
  });
  if (response.status === 204) return { error: null, data: null };
  return await parseEnvelope(response, "The endpoint is not a compatible Sokoban daemon.");
}

