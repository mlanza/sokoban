#!/usr/bin/env -S deno run --allow-net --allow-run

import { Command } from "jsr:@cliffy/command";
import { fileURLToPath } from "node:url";
import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { connect as connectInteractive } from "../libs/sokoban/daemon-client.js";
import { runTui } from "../libs/sokoban/tui.js";
import { interactiveViews } from "../libs/sokoban/tui-views.js";

const defaultHost = "127.0.0.1";
const defaultPort = 4317;
const defaultDaemonUrl = `http://${defaultHost}:${defaultPort}`;

class CliError extends Error {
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
  const daemonScript = new URL("./daemon.js", import.meta.url);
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

function exitWithError(err) {
  console.error(JSON.stringify(err.diagnostic ?? {
    status: err instanceof CliError ? 400 : 503,
    code: err instanceof CliError ? "invalid-arguments" : "daemon-unavailable",
    message: err?.message ?? String(err),
  }));
  Deno.exitCode = 1;
}

if (import.meta.main) {
  await new Command()
    .helpOption("-h, --help", "Show usage, examples, and current limitations.", { standalone: false })
    .name("sokoban-client")
    .description(`Intermittent Sokoban client: emit one JSON result and exit.

TRACER BULLET: now opens or joins a session and prints the unwrapped JSON data.
--new opens a fresh session; --session <id> joins an existing one. The daemonId,
sessionId, clientId, apiKey, state, and concurrency travel in the success payload.
Each session owns an independent shell loaded from ./level-data/levels.sok on the daemon unless --new supplies --file, --from, --to, or --level (1-based). Source choices require --new.
Use exactly one operation with --session and --api-key: --snapshot, or a command
(--move, --next, --prev, --reset, --undo, --redo) with the previous --concurrency token,
or --disconnect / --close <soft|hard> (silent on success).
Moves/navigation return events and a token; snapshots, undo/redo, and reset return state and a token.
The CLI is intermittent and uses no SSE unless -i is given: -i runs the interactive TUI
(attach with --new or --session plus --api-key, needs a terminal) over the same daemon
session model as the browser client, driven by typed commands (add --kbd for arrow-key moves).

Without --daemon, reuse the local host/port or start a daemon there if absent.
An explicitly supplied --daemon currently requires an already running daemon.
The daemon survives client exit. Run again with the same endpoint to reuse it.

Success: session data JSON on stdout, exit 0. Failure: stderr, nonzero exit.
Local startup may retry readiness for up to five seconds.`)
    .example("Start or reuse locally", "client-cli --new")
    .example("Join an existing session", "client-cli --session s7h1q8")
    .example("Choose a local port", "client-cli --new --port 4318")
    .example("Connect to an existing endpoint", "client-cli --new --daemon http://127.0.0.1:4317")
    .example("Start at level 3 of a range", "client-cli --new --from 2 --to 5 --level 3")
    .example("Interactive TUI", "client-cli -i --session s7h1q8 --api-key <key>")
    .globalOption("--agent", "Agent invocation; one JSON result, no prompts or automatic game retries.")
    .option("--daemon <url:string>", "Existing daemon URL; suppress local self-start.")
    .option("--host <host:string>", "Local daemon host.", { default: defaultHost })
    .option("--port <port:number>", "Local daemon port.", { default: defaultPort })
    .option("-i, --interactive", "Run the interactive TUI against a session instead of one intermittent operation.")
    .option("--kbd", "With -i, also move with arrow keys as they are pressed (default: type commands).")
    .option("--new", "Declare new-session intent.")
    .option("--session <id:string>", "Declare join intent; mutually exclusive with --new.")
    .option("--api-key <key:string>", "Retained client identity token for a joined session.")
    .option("--snapshot", "Return the authenticated session state and concurrency token.")
    .option("--status", "Return board status facts (solved, worker, crate/destination counts); no concurrency token.")
    .option("--move <direction:string>", "Move up, down, left, or right; returns shell events and token.")
    .option("--concurrency <sha:string>", "Last board token; required for commands (--move/--reset/--next/--prev/--undo/--redo).")
    .option("--reset", "Restart the current attempt; returns state and token.")
    .option("--next", "Select the next level; returns shell events and token.")
    .option("--prev", "Select the previous level; returns shell events and token.")
    .option("--undo", "Undo within the current attempt; returns state and token.")
    .option("--redo", "Redo within the current attempt; returns state and token.")
    .option("--disconnect", "Explicitly disconnect this client and invalidate its API key; silent on success.")
    .option("--ping", "Refresh this client's presence; silent on success. The daemon stamps receipt.")
    .option("--close <mode:string>", "Close the session (soft|hard); silent on success. Soft fails while other clients remain attached.")
    .option("--file <path:string>", "With --new, source file path resolved by the daemon.")
    .option("--from <from:number>", "With --new, first level of the requested range (1-based, inclusive).")
    .option("--to <to:number>", "With --new, last level of the requested range (1-based, inclusive).")
    .option("--level <level:number>", "With --new, starting level (1-based) within the requested range.")
    .action(async options => {
      try {
        if (options.interactive && (!Deno.stdin.isTerminal() || !Deno.stdout.isTerminal())) {
          throw new CliError("Interactive mode needs a terminal; run without -i for intermittent JSON operations.");
        }
        const intent = launchIntentOf(options);
        const operation = commandOf(options) != null;
        const daemonUrl = options.daemon != null ? normalizeDaemonUrl(options.daemon) : daemonUrlOf(options.host, options.port);
        if (options.daemon == null) {
          await ensureDaemonHealth({ host: options.host, port: options.port, daemon: null }, { fetcher: fetch });
        }
        if (options.interactive) {
          const interactiveIntent = interactiveIntentOf(options);
          let sessionId = interactiveIntent.sessionId ?? null;
          let apiKey = interactiveIntent.apiKey ?? null;
          if (interactiveIntent.mode === "new") {
            const created = await connectSession(daemonUrl, interactiveIntent);
            sessionId = created.sessionId;
            apiKey = created.apiKey;
            console.error(JSON.stringify({ sessionId, endpoint: daemonUrl }));
          } else if (apiKey == null) {
            throw new CliError("Interactive join requires --api-key.");
          }
          const client = await connectInteractive({
            backend: "daemon",
            daemon: { endpoint: daemonUrl, sessionId, apiKey, kind: "cli", mode: "interactive" },
          });
          try {
            await runTui({ kbd: options.kbd === true, views: interactiveViews(), client: {
              getState: () => _.deref(client),
              onChange: callback => $.sub(client, callback),
              act: command => _.act(client, command),
            } });
          } finally {
            await client.close();
          }
        } else if (operation) {
          const envelope = await operateSession(daemonUrl, options);
          if (envelope.data != null) console.log(JSON.stringify(envelope.data));
          if (envelope.error != null) {
            console.error(JSON.stringify(envelope.error));
            Deno.exitCode = envelope.error.status >= 400 ? 1 : 0;
          }
        } else {
          console.log(JSON.stringify(await connectSession(daemonUrl, intent)));
        }
      } catch (err) {
        exitWithError(err);
      }
    })
    .parse(Deno.args);
}
