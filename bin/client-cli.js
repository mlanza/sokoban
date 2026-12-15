#!/usr/bin/env -S deno run --allow-net --allow-run --allow-env

import { Command, ValidationError } from "jsr:@cliffy/command";
import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { CliError, connectSession, daemonUrlOf, defaultHost, defaultPort, ensureDaemonHealth, normalizeDaemonUrl, sessionIntentOf, operateSession } from "../libs/sokoban/client-cli-core.js";
import { showRequestedHelp } from "../libs/sokoban/command-line.js";
import { connect as connectInteractive } from "../libs/sokoban/daemon-client.js";
import { runTui } from "../libs/sokoban/tui.js";
import { interactiveViews } from "../libs/sokoban/tui-views.js";

function exitWithError(err) {
  console.error(JSON.stringify(err.diagnostic ?? {
    status: err instanceof CliError ? 400 : 503,
    code: err instanceof CliError ? "invalid-arguments" : "daemon-unavailable",
    message: err?.message ?? String(err),
  }));
  Deno.exitCode = 1;
}

async function daemonUrlFor(options) {
  const url = options.endpoint != null ? normalizeDaemonUrl(options.endpoint) : daemonUrlOf(options.host, options.port);
  // --host/--port and --endpoint address the same daemon endpoint: reuse
  // the answering daemon there, or station a new one at a loopback
  // endpoint when nothing answers.
  await ensureDaemonHealth(
    options.endpoint != null ? { endpoint: options.endpoint } : { host: options.host, port: options.port },
    { fetcher: function (endpoint) {
      return fetch(endpoint, { signal: AbortSignal.timeout(750) });
    } },
  );
  return url;
}

function printEnvelope(envelope) {
  if (envelope.data != null) console.log(JSON.stringify(envelope.data));
  if (envelope.error != null) {
    console.error(JSON.stringify(envelope.error));
    Deno.exitCode = envelope.error.status >= 400 ? 1 : 0;
  }
}

function rejectIntermittentConflict(options) {
  if (options.kbd && !options.interactive) {
    throw new CliError("--kbd requires -i interactive mode.");
  }
  if (options.interactive) {
    throw new CliError("Interactive mode (-i) belongs on the session command and cannot combine with an intermittent operation.");
  }
}

async function runOperation(options, request) {
  rejectIntermittentConflict(options);
  const url = await daemonUrlFor(options);
  printEnvelope(await operateSession(url, { sessionId: options.sessionId, apiKey: options.apiKey, ...request }));
}

async function runSession(options, mode) {
  if (options.kbd && !options.interactive) {
    throw new CliError("--kbd requires -i interactive mode.");
  }
  if (!Deno.stdin.isTerminal() || !Deno.stdout.isTerminal()) {
    if (options.interactive) {
      throw new CliError("Interactive mode needs a terminal; run without -i for intermittent JSON operations.");
    }
  }
  const intent = sessionIntentOf(options, mode);
  const url = await daemonUrlFor(options);
  if (!options.interactive) {
    console.log(JSON.stringify(await connectSession(url, intent)));
    return;
  }
  let sessionId = intent.sessionId ?? null;
  let apiKey = intent.apiKey ?? null;
  if (intent.mode === "new") {
    const created = await connectSession(url, intent);
    sessionId = created.sessionId;
    apiKey = created.apiKey;
    console.error(JSON.stringify({ sessionId, endpoint: url }));
  } else if (apiKey == null) {
    throw new CliError("Interactive join requires --api-key.");
  }
  const client = await connectInteractive({
    backend: "daemon",
    daemon: { endpoint: url, sessionId, apiKey, kind: "cli", mode: "interactive" },
  });
  try {
    await runTui({ kbd: options.kbd === true, views: interactiveViews(), client: {
      getState: () => _.deref(client),
      onChange: callback => $.sub(client, callback),
      dispatch: command => $.dispatch(client, command),
    } });
  } finally {
    await client.close();
  }
}

function sessionGroup() {
  const group = new Command()
    .description("Session lifecycle, by explicit verb: session new creates and loads a session; session join attaches to an existing one. With -i, the chosen verb attaches the interactive TUI instead of one intermittent operation.");
  group
    .command("new", "Create and load a new session; prints credentials, state, and concurrency.")
    .option("--level-data <name:string>", "Collection name (e.g. boxxle), without a path or .sok extension; omit to use the daemon default.")
    .option("--from <from:number>", "First level of the requested range (1-based, inclusive).")
    .option("--to <to:number>", "Last level of the requested range (1-based, inclusive).")
    .option("--level <level:number>", "Starting level (1-based) within the requested range.")
    .action(guarded(options => runSession(options, "new")))
    .command("join", "Join an existing session bare via --session-id (minting a new identity, or reusing the retained one with --api-key); prints credentials, state, and concurrency.")
    .action(guarded(options => runSession(options, "join")));
  return group;
}

function guarded(action) {
  return async function (...args) {
    try {
      await action(...args);
    } catch (err) {
      exitWithError(err);
    }
  };
}

if (import.meta.main) {
  const cli = new Command()
    .throwErrors()
    .helpOption("-h, --help", "Show usage, examples, and current limitations.", { standalone: false })
    .name("sokoban-client")
    .description(`Intermittent Sokoban client: one subcommand, one JSON result, then exit.

The verb leads the invocation and its immediate parameters follow it; flags only modify. Domain actions are data: command and query take one quoted command-line string, exactly as typed interactively, and the daemon parses and validates it. Commands mutate (move <direction...>, next, prev, reset, undo, redo); queries report facts configured by their own flags/arguments (status, moves [--info] [--illegal], reachable, path <x> <y>, pushes [x y], deadlocks, solve [--cache-bust]). Reading state is the meta-level state subcommand, not a query. Operational subcommands (session, disconnect, ping, close) live apart from the domain. query level-data lists daemon collection names without session credentials.

session new creates and loads a new session; session join --session-id <id> joins an existing session bare (with --api-key it reuses the retained identity). Operations and lifecycle subcommands require explicit --session-id and --api-key; commands also take --concurrency <tok> from the previous response. Moves return events and the new token; undo/redo/reset/state return state and token.

The intermittent path uses no SSE. -i is a global modifier on session for the interactive TUI over the same grammar (add --kbd for keypress driving). --host/--port and --endpoint name the same endpoint: reuse the daemon answering there, or station a new daemon at a loopback endpoint when none answers; the daemon survives client exit.

Success: session data JSON on stdout, exit 0. Failure: stderr, nonzero exit.`)
    .example("Create a session", "client-cli session new")
    .example("Choose a collection", "client-cli session new --level-data boxxle")
    .example("List collections", "client-cli query level-data")
    .example("Join a session bare", "client-cli session join --session-id s7h1q8")
    .example("Move", "client-cli command \"move up\" --session-id s7h1q8 --api-key <key> --concurrency <tok>")
    .example("Status", "client-cli query \"status\" --session-id s7h1q8 --api-key <key>")
    .example("Start at level 3 of a range", "client-cli session new --from 2 --to 5 --level 3")
    .example("Interactive TUI", "client-cli session join -i --session-id s7h1q8 --api-key <key>")
    .globalOption("--agent", "Agent invocation; one JSON result, no prompts or automatic game retries.")
    .globalOption("--endpoint <url:string>", "Daemon URL; takes precedence over --host/--port. A loopback endpoint stations a daemon when none answers.")
    .globalOption("--host <host:string>", "Daemon host (same endpoint as --endpoint when no endpoint is given).", { default: defaultHost })
    .globalOption("--port <port:number>", "Daemon port (same endpoint as --endpoint when no endpoint is given).", { default: defaultPort })
    .globalOption("-i, --interactive", "With session, run the interactive TUI instead of one intermittent operation.")
    .globalOption("--kbd", "With -i, also drive by keypress: arrow-key moves and Ctrl-Z/Ctrl-Y history as pressed (default: type commands).")
    .globalOption("--session-id <id:string>", "Session this command addresses; required by operations and lifecycle subcommands.")
    .globalOption("--api-key <key:string>", "Retained client identity token for the addressed session.");

  cli
    .command("session", sessionGroup())
    .command("command <operation:string>", "Dispatch one raw domain command string (e.g. \"move up right\"), validated by the daemon; returns events or state plus the new concurrency token.")
    .alias("c")
    .option("--concurrency <sha:string>", "Last board token; required for commands.")
    .action(guarded((options, operation) => runOperation(options, { kind: "command", command: operation, concurrency: options.concurrency })))
    .command("query <operation:string>", "Run one raw domain query string (e.g. \"status\", \"path 3 4\", \"solve --cache-bust\") against the session; query level-data lists daemon collection names without a session.")
    .alias("q")
    .action(guarded((options, operation) => runOperation(options, { kind: "query", query: operation })))
    .command("state", "Meta-level state read: returns the authenticated session state and concurrency token.")
    .action(guarded(options => runOperation(options, { kind: "state" })))
    .command("disconnect", "Explicitly disconnect this client and invalidate its API key; silent on success.")
    .action(guarded(options => runOperation(options, { kind: "disconnect" })))
    .command("ping", "Refresh this client's presence; silent on success. The daemon stamps receipt.")
    .action(guarded(options => runOperation(options, { kind: "ping" })))
    .command("close", "Close the session; silent on success. Defaults to --soft, which fails while other clients remain attached.")
    .option("--soft", "Soft close (the default): fail while other clients remain attached.")
    .option("--hard", "Hard close regardless of other attached clients.")
    .action(guarded(options => {
      if (options.soft && options.hard) throw new CliError("Use only one of --soft or --hard.");
      return runOperation(options, { kind: "close", mode: options.hard ? "hard" : "soft" });
    }));

  try {
    await cli.parse(Deno.args);
  } catch (err) {
    // Parser failures are ordinary failures for agents: same JSON diagnostic
    // as every other failure (stderr, exit 1), never a usage wall. Explicit
    // --help is Cliffy's human-text path and is unaffected.
    if (err instanceof ValidationError) {
      if (await showRequestedHelp(cli, Deno.args)) {
        Deno.exitCode = 0;
      } else {
        const error = new CliError(err.message);
        error.diagnostic = { status: 400, code: "invalid-arguments", message: err.message };
        exitWithError(error);
      }
    } else {
      throw err;
    }
  }
}
