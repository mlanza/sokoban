import { fileURLToPath } from "node:url";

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
  const hasSession = options.session != null && options.session !== "";
  const hasNew = options.new === true;

  if (hasSession === hasNew) {
    throw new CliError("Supply exactly one of --session <id> or --new.");
  }
  if (hasNew && options.apiKey != null) {
    throw new CliError("Do not combine --new with --api-key.");
  }
  const source = Object.fromEntries(["file", "from", "to", "level"]
    .filter(key => options[key] != null)
    .map(key => [key, key === "file" ? String(options[key]) : options[key]]));
  if (!hasNew && Object.keys(source).length > 0) {
    throw new CliError("Source choices (--file, --from, --to, --level) require --new.");
  }

  return hasNew
    ? { mode: "new", ...(Object.keys(source).length > 0 ? { source } : {}) }
    : { mode: "join", sessionId: String(options.session), apiKey: options.apiKey != null ? String(options.apiKey) : null };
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
  const command = new Deno.Command("deno", {
    args: ["run", "--allow-net", "--allow-read", fileURLToPath(daemonScript), "--agent", "--host", host, "--port", String(port)],
    stdout: "null",
    stderr: "null",
  });
  const child = command.spawn();
  child.unref();
  console.error(`Started local daemon pid ${child.pid} at ${daemonUrlOf(host, port)}`);
  return child;
}

export async function ensureDaemonHealth(options = {}, dependencies = {}) {
  const fetcher = dependencies.fetcher ?? fetch;
  const starter = dependencies.starter ?? startLocalDaemon;
  const daemonUrl = options.daemon != null
    ? normalizeDaemonUrl(options.daemon)
    : daemonUrlOf(options.host, options.port);

  try {
    return await fetchDaemonHealth(daemonUrl, fetcher);
  } catch (err) {
    if (options.daemon != null || err instanceof CliError || err instanceof SyntaxError) {
      throw err;
    }

    await starter(options.host, options.port);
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

export function commandOf(options = {}) {
  if (options.close != null && !["soft", "hard"].includes(options.close)) {
    throw new CliError("--close mode must be soft or hard.");
  }
  const operations = [
    ...(options.snapshot ? ["snapshot"] : []),
    ...(options.status ? ["status"] : []),
    ...(options.move != null ? ["move"] : []),
    ...["reset", "next", "prev", "undo", "redo", "disconnect", "ping"].filter(type => options[type]),
    ...(options.close != null ? ["close"] : []),
  ];
  if (operations.length > 1) {
    throw new CliError("Use exactly one operation: --snapshot, --move, --reset, --next, --prev, --undo, --redo, --disconnect, --ping, or --close.");
  }
  if (operations.length === 0) return null;
  if (options.new || options.session == null || options.apiKey == null) {
    throw new CliError("Operations require --session and --api-key.");
  }
  const type = operations[0];
  return type === "snapshot" ? { type }
    : type === "move" ? { type, details: { direction: options.move } }
    : type === "close" ? { type, mode: options.close }
    : { type };
}

export async function operateSession(url, options, fetcher = fetch) {
  const command = commandOf(options);
  const isCommand = command != null && !["snapshot", "status"].includes(command.type);
  const isQuery = command?.type === "status";
  const suffix = isQuery ? "/queries"
    : !isCommand ? ""
    : ["disconnect", "close", "ping"].includes(command.type) ? `/${command.type}`
    : "/commands";
  const route = `/sessions/${encodeURIComponent(options.session)}${suffix}`;
  const response = await fetcher(new URL(route, url), {
    method: isCommand || isQuery ? "POST" : "GET",
    headers: { authorization: `Bearer ${options.apiKey}`, "content-type": "application/json" },
    ...(isQuery ? { body: JSON.stringify({ query: { type: "status" } }) }
      : isCommand ? { body: JSON.stringify(command.type === "close" ? { mode: command.mode }
        : ["disconnect", "ping"].includes(command.type) ? {}
        : { concurrency: options.concurrency, command }) } : {}),
  });
  if (response.status === 204) return { error: null, data: null };
  return await parseEnvelope(response, "The endpoint is not a compatible Sokoban daemon.");
}

export function interactiveIntentOf(options = {}) {
  if (commandOf(options) != null) {
    throw new CliError("Interactive mode (-i) cannot combine with an intermittent operation flag.");
  }
  return launchIntentOf(options);
}

