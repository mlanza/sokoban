#!/usr/bin/env -S deno run --allow-net --allow-run

import { Command } from "jsr:@cliffy/command";
import { fileURLToPath } from "node:url";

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
  const hasSession = options.session != null && options.session !== "";
  const hasNew = options.new === true;

  if (hasSession === hasNew) {
    throw new CliError("Supply exactly one of --session <id> or --new.");
  }

  return hasNew
    ? { mode: "new" }
    : { mode: "join", sessionId: String(options.session) };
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
    args: ["run", "--allow-net", fileURLToPath(daemonScript), "--agent", "--host", host, "--port", String(port)],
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

function exitWithError(err) {
  const message = err?.message ?? String(err);
  console.error(message);
  Deno.exit(err?.code ?? 70);
}

if (import.meta.main) {
  await new Command()
    .helpOption("-h, --help", "Show usage, examples, and current limitations.", { standalone: false })
    .name("sokoban-client")
    .description(`Intermittent Sokoban client: emit one JSON result and exit.

TRACER BULLET: currently confirms daemon readiness only. --new and --session
validate launch intent; they do not create or join game sessions yet.

Without --daemon, reuse the local host/port or start a daemon there if absent.
An explicitly supplied --daemon currently requires an already running daemon.
The daemon survives client exit. Run again with the same endpoint to reuse it.

Success: daemon metadata JSON on stdout, exit 0. Failure: stderr, nonzero exit.
Local startup may retry readiness for up to five seconds.`)
    .example("Start or reuse locally", "client-cli --new")
    .example("Choose a local port", "client-cli --new --port 4318")
    .example("Connect to an existing endpoint", "client-cli --new --daemon http://127.0.0.1:4317")
    .globalOption("--agent", "Agent invocation; one JSON result, no prompts or automatic game retries.")
    .option("--daemon <url:string>", "Existing daemon URL; suppress local self-start.")
    .option("--host <host:string>", "Local daemon host.", { default: defaultHost })
    .option("--port <port:number>", "Local daemon port.", { default: defaultPort })
    .option("--new", "Declare new-session intent (not implemented beyond readiness yet).")
    .option("--session <id:string>", "Declare join intent; mutually exclusive with --new.")
    .action(async options => {
      try {
        launchIntentOf(options);
        const data = await ensureDaemonHealth(options);
        console.log(JSON.stringify(data));
      } catch (err) {
        exitWithError(err);
      }
    })
    .parse(Deno.args);
}
