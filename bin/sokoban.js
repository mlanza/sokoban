#!/usr/bin/env -S deno run --allow-read --allow-net

import { Command, ValidationError } from "jsr:@cliffy/command";
import { isAbsolute, join } from "node:path";
import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import * as core from "../libs/sokoban/core.js";
import load from "../libs/sokoban/load.js";
import { parse } from "../sok/parse.js";
import { configuredQuery, showRequestedHelp } from "../libs/sokoban/command-line.js";
import * as shell from "../libs/sokoban/shell.js";

async function readText(file) {
  if (file) {
    if (/^https?:\/\//.test(file)) {
      return await (await fetch(file)).text();
    }

    return Deno.readTextFile(file);
  }

  if (!Deno.stdin.isTerminal()) {
    const text = await new Response(Deno.stdin.readable).text();
    if (text.trim().length > 0) {
      return text;
    }
  }

  throw new CliError("Provide level text with --file or on stdin.");
}

class CliError extends Error {
  constructor(message, code = 64) {
    super(message);
    this.name = "CliError";
    this.code = code;
  }
}

async function readJsonFromStdin() {
  if (Deno.stdin.isTerminal()) {
    throw new CliError("Provide state JSON on stdin.");
  }

  const text = await new Response(Deno.stdin.readable).text();
  if (text.trim().length === 0) {
    throw new CliError("Provide state JSON on stdin.");
  }

  try {
    return JSON.parse(text);
  } catch (err) {
    throw new CliError(`Invalid JSON on stdin: ${err.message}`);
  }
}

function legend() {
  return {
    tokens: [
      {token: "#", meaning: "wall", overlay: false},
      {token: "%", meaning: "water", overlay: false},
      {token: " ", meaning: "ground", overlay: false},
      {token: ".", meaning: "destination", overlay: false},
      {token: null, meaning: "void", overlay: false},
      {token: "@", meaning: "worker on ground", overlay: true},
      {token: "+", meaning: "worker on destination", overlay: true},
      {token: "$", meaning: "crate on ground", overlay: true},
      {token: "*", meaning: "crate on destination", overlay: true},
    ],
  };
}

const agentMode = Deno.args.includes("--agent") || Deno.args.includes("-a");
function restore(state){
  return shell.sokoban(state, load);
}

const print = _.comp(console.log, JSON.stringify);

function isValidationError(err) {
  return err instanceof ValidationError
    || (err != null && (err.name === "ValidationError" || err.name === "UnknownTypeError"));
}

function exitWithError(err) {
  const usage = err instanceof CliError ? err.code === 64 : isValidationError(err);
  const code = err instanceof CliError ? err.code : usage ? 64 : 70;
  const message = err?.message ?? String(err);
  // One JSON diagnostic for every failure (parser errors included), on
  // stderr only, so stdout never loses its machine-readable result stream
  // and agents parse failures the same way in both Atomic CLI bindings.
  // Exit codes stay binding-specific (64 usage / 70 internal here).
  console.error(JSON.stringify({
    status: usage ? 400 : 500,
    code: usage ? "invalid-arguments" : "internal-error",
    message,
  }));
  Deno.exit(code);
}

function commands() {
  async function cmd(f){
    const $s = restore(await readJsonFromStdin());
    await f($s);
    print(_.deref($s));
  }

  const group = new Command().description(agentMode
    ? "State-changing operations. Pipe state into commands to get new state."
    : "State-changing operations. Pipe state into commands to get new state.");

  // No load command: loading is initialization, performed inside `init`
  // (which still dispatches the shell's internal load, recording the
  // loaded event) rather than a step the caller pipes between invocations.
  group
    .command("reset", "Reset the current game state and print the updated world state as JSON.")
    .action(function () {
      return cmd(function($s){
        _.act($s, {type: "reset"});
      });
    });

  group
    .command("move <direction...>", "Move one or more times as one command and print the updated world state as JSON.")
    .action(function (_options, ...directions) {
      return cmd(function($s){
        try {
          _.act($s, {type: "move", details: {directions}});
        } catch (err) {
          // A blocked step rejects the whole command before anything applies; atomic keeps its successful no-op contract by returning the unchanged world.
          if (err instanceof RangeError) return;
          const invalid = /Invalid move direction: (.+)/.exec(err.message ?? "");
          const idx = invalid == null ? -1 : directions.indexOf(invalid[1]);
          throw new CliError(idx >= 0 ? `Move ${idx + 1} (${directions[idx]}): ${err.message}` : err.message, err.code ?? 64);
        }
      });
    });

  if (agentMode) {
    group
      .command("compact", "Agent-only: drop parsed level data after a level is in play and print the updated world state as JSON.")
      .action(function () {
        return cmd(function($s){
          _.compact($s);
        });
      });
  }

  group
    .command("next", "Load the next level and print the updated world state as JSON.")
    .action(function () {
      return cmd(function($s){
        _.act($s, {type: "next"});
      });
    });

  group
    .command("prev", "Load the previous level and print the updated world state as JSON.")
    .action(function () {
      return cmd(function($s){
        _.act($s, {type: "prev"});
      });
    });

  return group;
}

// Query Support
function boardOf(state) {
  const { board } = state;
  return board ?? state;
}

function queries() {
  async function qry(f){
    _.chain(restore(await readJsonFromStdin()), _.deref, boardOf, f, print);
  }

  const group = new Command().description("State-inspecting operations. Pipe state into queries to get answers that inform decisions.");

  group
    .command("status")
    .description(`Show a small summary of the current world state.

Returns:
- solved: whether the crates sit on the destinations
- worker: the worker coordinates
- crates: crate count
- dests: destination count
- match: whether crate count matches destination count`)
    .action(() => qry(configuredQuery({ type: "status" })));

  group
    .command("moves")
    .option("-i, --info", "Include diagnostic info on move commands.")
    .option("-l, --illegal", "Include illegal moves too.")
    .description(`Show the currently available commands.

Returns an array of dispatch-shaped commands.
Use --info to include the extra planning details for each move.
Use --illegal to include moves even when they are blocked.`)
    .action(function (options) {
      return qry(configuredQuery({ type: "moves", info: options.info === true, illegal: options.illegal === true }));
    });

  group
    .command("reachable")
    .description(`Show every tile the worker can reach without moving crates.

Returns:
- origin: the worker coordinates
- count: how many tiles are reachable, including the origin
- tiles: the reachable coordinates, sorted top-to-bottom then left-to-right`)
    .action(() => qry(configuredQuery({ type: "reachable" })));

  group
    .command("path <x:number> <y:number>")
    .description(`Show the shortest walk from the worker to a target tile.

Returns:
- from: the worker coordinates
- to: the target coordinates
- reachable: whether the target can be reached without moving crates
- distance: number of steps when reachable
- directions: the move names in order
- path: the coordinate chain from start to finish`)
    .action(function (_, x, y) {
      return qry(configuredQuery({ type: "path", target: [x, y] }));
    });

  group
    .command("pushes [x:number] [y:number]")
    .description(`Show the crate pushes that are available from the current state.

Optionally pass x y to inspect one crate.

Returns one entry per push:
- direction: push direction
- crate: the crate being pushed
- worker: where the worker must stand first
- to: the crate destination tile
- distance: walk steps before the push
- walk: the worker walk sequence to reach the push point`)
    .action(function (_, x, y) {
      if (x != null && y == null) {
        throw new CliError("Provide both x and y, or neither.");
      }

      return qry(configuredQuery(x == null ? { type: "pushes" } : { type: "pushes", target: [x, y] }));
    });

  group
    .command("deadlocks")
    .description(`Show crates that are stuck in a simple deadlock.

Returns:
- deadlocked: whether any crate is stuck
- count: how many crates are stuck
- crates: the stuck crate coordinates and reasons`)
    .action(() => qry(configuredQuery({ type: "deadlocks" })));

  group
    .command("solve")
    .option("--cache-bust", "Ignore any cached solution from the level data and search from scratch.")
    .description(`Find a solution from the current position.

When the level data carries a cached solution (a :: Solution: attribute
in the .sok source), it is replayed and returned with explored 0 and
cached true instead of searching; --cache-bust ignores that cache.

Returns:
- solved: whether a solution was found
- steps: total move count in the returned sequence
- moves: the move sequence
- explored: how many states were checked (0 for a cached solution)
- deadlocked: whether the starting state was already deadlocked
- cached: true when the moves came from the level data without searching
- reason: present only when no solution was found`)
    .action(function (options) {
      return qry(configuredQuery({ type: "solve", cacheBust: options.cacheBust === true }));
    });

  return group;
}

try {
  const cli = new Command()
    .throwErrors()
    .helpOption("-h, --help", "Show this help.", { standalone: false })
    .name("sokoban")
    .globalOption("-a, --agent", "Mark this invocation as agent-run.")
    .description("Get started by reviewing the legend, then choosing a level.\nUse commands to change 🤚 state. Use queries to inspect 👀 it.\nWritten for humans and robots alike.\nUse --agent for machine-run invocations.");

  const init = cli
    .command("init <n:number>", "Choose a level, read and load its source text (recording the loaded event), and print the loaded world state as JSON.")
    .option("-f, --file <file:string>", "Read level text from a file path or URL; otherwise read stdin.")
    .option("--level-data-dir <dir:string>", "Resolve a relative --file against this directory instead of the working directory.")
    .option("--from <from:number>", "Keep levels from this 1-based index, inclusive.")
    .option("--to <to:number>", "Keep levels through this 1-based index, inclusive.")
    .action(async function (options, level) {
      const file = options.file == null ? null
        : options.levelDataDir != null && !/^https?:\/\//.test(options.file) && !isAbsolute(options.file)
          ? join(options.levelDataDir, options.file)
          : options.file;
      const text = await readText(file);
      const seed = core.init({ file, level: level - 1, from: options.from ?? null, to: options.to ?? null });
      const fromText = { load: async function () { return { levels: core.structureSok(parse(text)).levels }; } };
      const $s = shell.sokoban(seed, fromText);
      await _.act($s, { type: "load" });
      print(_.deref($s));
    });

  init.example("stdin", "cat ./level-data/boxxle.sok | sokoban init 1");
  init.example("file", "sokoban init 1 --file ./level-data/boxxle.sok");

  cli
    .command("legend", "Show the meaning of the map tokens. Overlay tokens appear in source files, but when loaded into memory the worker, crates and dests are tracked as coordinates instead of overlays.")
    .action(() => print(legend()))
    .command("command", commands()).alias("c")
    .command("query", queries()).alias("q");

  try {
    await cli.parse(Deno.args);
  } catch (err) {
    if (err instanceof ValidationError && await showRequestedHelp(cli, Deno.args)) {
      Deno.exit(0);
    }
    throw err;
  }
} catch (err) {
  exitWithError(err);
}
