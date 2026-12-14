#!/usr/bin/env -S deno run --allow-net

import { Command } from "jsr:@cliffy/command";
import { fetchDaemonHealth } from "../libs/sokoban/client-cli-core.js";

async function fetchAdmin(url, fetcher = fetch, options = {}) {
  try {
    return await fetcher(url, { ...options, signal: AbortSignal.timeout(750) });
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      throw new Error(`No response from ${new URL(url).origin} within 750ms. The daemon may be stopped, unreachable, or unresponsive. Verify the endpoint and that the daemon is running.`);
    }
    throw error;
  }
}

async function parseEnvelope(response, message) {
  try {
    return await response.json();
  } catch {
    throw new Error(message);
  }
}

export async function inspectDaemon(endpoint, fetcher = fetch, options = {}) {
  if (options.compact && !options.atom) throw new Error("--compact requires --atom.");
  const url = new URL("/sessions", endpoint);
  if (options.atom) url.searchParams.set("atom", "true");
  if (options.compact) url.searchParams.set("compact", "true");
  const response = await fetchAdmin(url, fetcher);
  if (!response.ok) {
    throw new Error(`Daemon inspection failed with status ${response.status}.`);
  }
  const envelope = await parseEnvelope(response, "Daemon inspection returned invalid JSON.");
  if (envelope.error != null || envelope.data?.status !== "listening" || !Array.isArray(envelope.data.sessions)) {
    throw new Error("The endpoint is not a compatible Sokoban daemon.");
  }
  return envelope.data;
}

export async function stopDaemon(endpoint) {
  await fetchDaemonHealth(endpoint, function (url) {
    return fetchAdmin(url);
  });
  const response = await fetchAdmin(new URL("/shutdown", endpoint), fetch, {
    method: "POST",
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
HTTP requests time out after 750ms. Use client-cli session new to start a local daemon.

Inspect can reveal each shell's atom with --atom, and suppress level collections
with --atom --compact. These are diagnostic views, not game commands.
No local daemon listing or network scanning is done.`)
      .example("Inspect the default daemon", "daemon-admin inspect")
      .example("Inspect another endpoint", "daemon-admin inspect --endpoint http://127.0.0.1:4318")
      .example("Stop a daemon", "daemon-admin stop --endpoint http://127.0.0.1:4318")
      .throwErrors()
      .globalOption("--agent", "Agent invocation; JSON data/diagnostics, never interactive.")
      .globalOption("--endpoint <url:string>", "Daemon HTTP endpoint.", { default: "http://127.0.0.1:4317" })
      .command("inspect", `Print daemon metadata and retained session summaries as JSON, then exit.

Never starts a daemon or creates a client identity. An unreachable or
incompatible endpoint is an error: empty stdout, JSON stderr, exit 1.`)
      .example("Inspect", "daemon-admin inspect --endpoint http://127.0.0.1:4317")
      .example("Inspect shell worlds", "daemon-admin inspect --atom --compact")
      .option("--atom", "Include each shell's dereferenced world (not its private Journal).")
      .option("--compact", "With --atom, omit level collections from the diagnostic view; no mutation.")
      .action(async function (options) {
        console.log(JSON.stringify(await inspectDaemon(options.endpoint, fetch, options)));
      })
      .command("stop", `Gracefully shut down the entire daemon, not just one game session.

First verifies daemon identity, then requests shutdown. HTTP 204 means success:
no stdout, exit 0. Failure emits JSON to stderr and exits 1. All in-memory state
is lost. This POC administrative endpoint has no authentication.`)
      .example("Stop", "daemon-admin stop --endpoint http://127.0.0.1:4317")
      .action(async function (options) {
        await stopDaemon(options.endpoint);
      })
      .parse(Deno.args);
  } catch (error) {
    console.error(JSON.stringify({ status: 400, code: "inspection-failed", message: error.message }));
    Deno.exitCode = 1;
  }
}
