#!/usr/bin/env -S deno run --allow-net

import { Command } from "jsr:@cliffy/command";
import { fetchDaemonHealth } from "./client-cli.js";

export async function inspectDaemon(endpoint, fetcher = fetch) {
  return await fetchDaemonHealth(endpoint, function (url) {
    return fetcher(url, { signal: AbortSignal.timeout(750) });
  });
}

export async function stopDaemon(endpoint) {
  await inspectDaemon(endpoint);
  const response = await fetch(new URL("/shutdown", endpoint), {
    method: "POST",
    signal: AbortSignal.timeout(750),
  });
  if (response.status !== 204) {
    throw new Error(`Daemon shutdown failed with status ${response.status}.`);
  }
}

if (import.meta.main) {
  try {
    await new Command()
      .helpOption("-h, --help", "Show usage, examples, and current limitations.", { standalone: false })
      .name("daemon-admin")
      .description(`Fire-and-exit administration for Sokoban daemons.

Inspect reports JSON; stop is silent on success. Neither operation starts a
daemon or joins a game session. Failures emit JSON to stderr and exit 1.
HTTP requests time out after 750ms. Use client-cli --new to start a local daemon.

TRACER BULLET: metadata and shutdown only. Session monitoring and listing all
locally registered daemons are the next slices; no network scanning is done.`)
      .example("Inspect the default daemon", "daemon-admin inspect")
      .example("Inspect another endpoint", "daemon-admin inspect --daemon http://127.0.0.1:4318")
      .example("Stop a daemon", "daemon-admin stop --daemon http://127.0.0.1:4318")
      .throwErrors()
      .globalOption("--agent", "Agent invocation; JSON data/diagnostics, never interactive.")
      .globalOption("--daemon <url:string>", "Daemon endpoint.", { default: "http://127.0.0.1:4317" })
      .command("inspect", `Print endpoint, daemonId, and listening status as JSON, then exit.

Never starts a daemon or creates a client identity. An unreachable or
incompatible endpoint is an error: empty stdout, JSON stderr, exit 1.`)
      .example("Inspect", "daemon-admin inspect --daemon http://127.0.0.1:4317")
      .action(async function (options) {
        console.log(JSON.stringify(await inspectDaemon(options.daemon)));
      })
      .command("stop", `Gracefully shut down the entire daemon, not just one game session.

First verifies daemon identity, then requests shutdown. HTTP 204 means success:
no stdout, exit 0. Failure emits JSON to stderr and exits 1. All in-memory state
is lost. This POC administrative endpoint has no authentication.`)
      .example("Stop", "daemon-admin stop --daemon http://127.0.0.1:4317")
      .action(async function (options) {
        await stopDaemon(options.daemon);
      })
      .parse(Deno.args);
  } catch (error) {
    console.error(JSON.stringify({ status: 400, code: "inspection-failed", message: error.message }));
    Deno.exitCode = 1;
  }
}
