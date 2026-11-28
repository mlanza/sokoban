#!/usr/bin/env -S deno run --allow-read --allow-net

import { Command } from "jsr:@cliffy/command";
import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { parseSok } from "../libs/sok.js";
import sokText from "../levels.sok" with { type: "text" };
import * as core from "./core.js";
import * as shell from "./shell.js";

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

  return sokText;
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

function hasCrate(state, coords) {
  return state.crates.some(function (crate) {
    return _.eq(crate, coords);
  });
}

function step([x, y], [dx, dy], mult = 1) {
  return [x + (dx * mult), y + (dy * mult)];
}

function tileAt(state, coords) {
  return hasCrate(state, coords) ? "crate" : core.locate(state.fixtures, coords);
}

function directionFacts(state) {
  const vectors = {
    up: [0, -1],
    down: [0, 1],
    left: [-1, 0],
    right: [1, 0],
  };

  return Object.fromEntries(Object.entries(vectors).map(function ([direction, vector]) {
    const target = step(state.worker, vector);
    const beyond = step(state.worker, vector, 2);
    const targetWhat = tileAt(state, target);
    const beyondWhat = tileAt(state, beyond);
    const blocked = core.blocked(targetWhat);
    const clearTarget = core.empty(targetWhat);
    const clearBeyond = core.empty(beyondWhat);
    const legal = (clearTarget || clearBeyond) && !blocked;
    const push = legal && targetWhat === "crate";
    const reason = blocked
      ? `blocked:${targetWhat ?? "void"}`
      : push
        ? "push"
        : clearTarget
          ? "walk"
          : clearBeyond
            ? "walk-through-gap"
            : `blocked:${targetWhat ?? "void"}`;

    return [direction, {
      legal,
      push,
      target,
      beyond,
      targetWhat: targetWhat ?? "void",
      beyondWhat: beyondWhat ?? "void",
      reason,
    }];
  }));
}

function statusFacts(state) {
  const dests = state.dests ?? core.dests(state);
  return {
    solved: core.solved(state),
    worker: state.worker,
    crates: state.crates.length,
    dests: dests.length,
    match: state.crates.length === dests.length,
  };
}

function toState(model, levelNumber) {
  const {current, next, prev} = core.surrounding(model.levels, levelNumber - 1);
  if (current == null) {
    throw new CliError(`Level not found: ${levelNumber}`);
  }

  return _.deref(shell.sokoban(levelNumber - 1, current, next, prev).$state);
}

async function moveState(state, directions) {
  const model = core.structureSok(parseSok(sokText));
  const levelNumber = state.level;

  const {current, next, prev} = core.surrounding(model.levels, levelNumber);
  if (current == null) {
    throw new CliError("Level not found in restored state.");
  }

  const engine = shell.sokoban(levelNumber, state, next, prev);

  directions.forEach(function (direction, idx) {
    try {
      $.dispatch(engine, {type: "move", details: {direction}});
    } catch (err) {
      throw new CliError(`Move ${idx + 1} (${direction}): ${err.message}`, err.code ?? 64);
    }
  });

  return _.deref(engine.$state);
}

function print(value) {
  console.log(JSON.stringify(value, null, 2));
}

function isValidationError(err) {
  return err != null && (err.name === "ValidationError" || err.name === "UnknownTypeError");
}

function exitWithError(err) {
  const code = err instanceof CliError
    ? err.code
    : isValidationError(err)
      ? 64
      : 70;
  const message = err?.message ?? String(err);
  console.error(message);
  Deno.exit(code);
}

function makeCommandGroup() {
  const group = new Command().description("State-changing operations. Seed the world with init. Then keep piping state through commands; each one transforms and returns it.");

  group.example("pipeline", "sokoban c init 1 | sokoban c move up");

  group
    .command("init <n:number>", "Initialize level n and print the world state as JSON.")
    .option("-f, --file <file:string>", "Read level text from a file path.")
    .action(async function (options, n) {
      const text = await readText(options.file);
      const model = core.structureSok(parseSok(text));
      print(toState(model, n));
    });

  group
    .command("move <direction...>", "Move one or more times and print the updated world state as JSON.")
    .action(async function (_, ...directions) {
      const state = await readJsonFromStdin();
      print(await moveState(state, directions));
    });

  return group;
}

function makeQueryGroup() {
  const group = new Command().description("State-inspecting operations. Queries do not write state; they surface facts to help choose what comes next.");

  group
    .command("status")
    .description(`Show a small summary of the current world state.

Returns:
- solved: whether the crates sit on the destinations
- worker: the worker coordinates
- crates: crate count
- dests: destination count
- match: whether crate count matches destination count`)
    .action(async function () {
      const state = await readJsonFromStdin();
      print(statusFacts(state));
    });

  group
    .command("moves")
    .description(`Show which directions are legal right now.

Returns one entry per direction:
- legal: move is allowed
- push: move would push a crate
- target: one step away
- beyond: two steps away
- targetWhat / beyondWhat: tile types at those spots
- reason: quick note about why it is legal or blocked`)
    .action(async function () {
      const state = await readJsonFromStdin();
      print(directionFacts(state));
    });

  return group;
}

try {
  const cli = new Command()
    .name("sokoban")
    .description("Separates commands and queries.\nUse commands to change 🤚 state. Use queries to inspect 👀 it.")
    .command("command", makeCommandGroup())
    .alias("c")
    .command("query", makeQueryGroup())
    .alias("q");

  await cli.parse(Deno.args);
} catch (err) {
  exitWithError(err);
}
