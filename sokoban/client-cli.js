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
    args: ["run", "--allow-net", fileURLToPath(daemonScript), "--host", host, "--port", String(port)],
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
    .name("sokoban-client")
    .description("Start the Sokoban client CLI tracer bullet.")
    .option("--daemon <url:string>", "Daemon URL.")
    .option("--host <host:string>", "Local daemon host.", { default: defaultHost })
    .option("--port <port:number>", "Local daemon port.", { default: defaultPort })
    .option("--new", "Open a new session.")
    .option("--session <id:string>", "Join an existing session.")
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
