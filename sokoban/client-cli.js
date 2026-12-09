#!/usr/bin/env -S deno run --allow-net

import { Command } from "jsr:@cliffy/command";

const defaultDaemonUrl = "http://127.0.0.1:4317";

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
  return envelope.data;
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
    .option("--daemon <url:string>", "Daemon URL.", { default: defaultDaemonUrl })
    .option("--new", "Open a new session.")
    .option("--session <id:string>", "Join an existing session.")
    .action(async options => {
      try {
        launchIntentOf(options);
        const data = await fetchDaemonHealth(options.daemon);
        console.log(JSON.stringify(data));
      } catch (err) {
        exitWithError(err);
      }
    })
    .parse(Deno.args);
}
