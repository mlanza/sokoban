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

const vectors = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

const directions = Object.entries(vectors);

function key([x, y]) {
  return `${x},${y}`;
}

function walkable(state, coords) {
  return core.empty(tileAt(state, coords));
}

function reachable(state) {
  const origin = state.worker;
  const queue = [origin];
  const seen = new Set([key(origin)]);
  const tiles = [];

  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i];
    tiles.push(pos);

    for (const [, vector] of directions) {
      const next = step(pos, vector);
      const nextKey = key(next);
      if (seen.has(nextKey) || !walkable(state, next)) {
        continue;
      }
      seen.add(nextKey);
      queue.push(next);
    }
  }

  return {
    origin,
    count: tiles.length,
    tiles: tiles.sort(function ([ax, ay], [bx, by]) {
      return ay - by || ax - bx;
    }),
  };
}

function path(state, target) {
  const origin = state.worker;
  const targetKey = key(target);
  const originKey = key(origin);

  if (!walkable(state, target) && targetKey !== originKey) {
    return {
      from: origin,
      to: target,
      reachable: false,
      distance: null,
      directions: [],
      tiles: [],
    };
  }

  const queue = [origin];
  const seen = new Set([originKey]);
  const parent = new Map();

  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i];
    const posKey = key(pos);

    if (posKey === targetKey) {
      const tiles = [];
      const directions1 = [];
      let current = posKey;

      while (current !== originKey) {
        const step1 = parent.get(current);
        if (step1 == null) {
          break;
        }
        tiles.push(step1.to);
        directions1.push(step1.direction);
        current = step1.from;
      }

      return {
        from: origin,
        to: target,
        reachable: true,
        distance: directions1.length,
        directions: directions1.reverse(),
        tiles: [origin, ...tiles.reverse()],
      };
    }

    for (const [direction, vector] of directions) {
      const next = step(pos, vector);
      const nextKey = key(next);
      if (seen.has(nextKey) || !walkable(state, next)) {
        continue;
      }
      seen.add(nextKey);
      parent.set(nextKey, {from: posKey, to: next, direction});
      queue.push(next);
    }
  }

  return {
    from: origin,
    to: target,
    reachable: false,
    distance: null,
    directions: [],
    tiles: [],
  };
}

function moves(state) {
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

function status(state) {
  const dests = state.dests ?? core.dests(state);
  return {
    solved: core.solved(state),
    worker: state.worker,
    crates: state.crates.length,
    dests: dests.length,
    match: state.crates.length === dests.length,
  };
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

function restore(state){
  const {levels} = core.structureSok(parseSok(sokText));
  const {level} = state;
  const {current, next, prev} = core.surrounding(levels, level);
  if (current == null) {
    throw new CliError("Level not found in restored state.");
  }
  return shell.sokoban(level, state, next, prev);
}

const print = _.comp(console.log, JSON.stringify);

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

function commands() {
  async function cmd(f){
    $.doto(
      restore(await readJsonFromStdin()),
      f,
      _.comp(print, _.deref));
  }

  const group = new Command().description("State-changing operations. Pipe state into commands to get new state.");

  group
    .command("move <direction...>", "Move one or more times and print the updated world state as JSON.")
    .action(function (_, ...directions) {
      cmd(function($s){
        for(const [idx, direction] of directions.entries()) {
          try {
            $.dispatch($s, {type: "move", details: {direction}});
          } catch (err) {
            throw new CliError(`Move ${idx + 1} (${direction}): ${err.message}`, err.code ?? 64);
          }
        }
      });
    });

  return group;
}

// Query Support
function queries() {
  async function qry(f){
    _.chain(restore(await readJsonFromStdin()), _.deref, f, print);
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
    .action(() => qry(status));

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
    .action(() => qry(moves));

  group
    .command("reachable")
    .description(`Show every tile the worker can reach without moving crates.

Returns:
- origin: the worker coordinates
- count: how many tiles are reachable, including the origin
- tiles: the reachable coordinates, sorted top-to-bottom then left-to-right`)
    .action(() => qry(core.reachable));

  group
    .command("path <x:number> <y:number>")
    .description(`Show the shortest walk from the worker to a target tile.

Returns:
- from: the worker coordinates
- to: the target coordinates
- reachable: whether the target can be reached without moving crates
- distance: number of steps when reachable
- directions: the move names in order
- tiles: the coordinate chain from start to finish`)
    .action(function (_, x, y) {
      return qry(function (state) {
        return core.path(state, [x, y]);
      });
    });

  group
    .command("pushes")
    .description(`Show the crate pushes that are available from the current state.

Returns one entry per push:
- direction: push direction
- crate: the crate being pushed
- worker: where the worker must stand first
- to: the crate destination tile
- distance: walk steps before the push
- walk: the worker walk sequence to reach the push point`)
    .action(() => qry(core.pushes));

  group
    .command("deadlocks")
    .description(`Show crates that are stuck in a simple deadlock.

Returns:
- deadlocked: whether any crate is stuck
- count: how many crates are stuck
- crates: the stuck crate coordinates and reasons`)
    .action(() => qry(core.deadlocks));

  group
    .command("solve")
    .description(`Search for a move sequence that solves the level.

Returns:
- solved: whether a solution was found
- steps: total move count in the returned sequence
- moves: the move sequence
- explored: how many states were checked
- reason: present only when no solution was found`)
    .action(() => qry(core.solve));

  return group;
}

try {
  const cli = new Command()
    .name("sokoban")
    .description("Get started by reviewing the legend, then choosing a level.\nUse commands to change 🤚 state. Use queries to inspect 👀 it.")
    .command("init <n:number>", "Choose a level and print its world state as JSON.")
    .option("-f, --file <file:string>", "Read level text from a file path.")
    .action(async function (options, level) {
      const text = await readText(options.file);
      const model = core.structureSok(parseSok(text));
      const {current, next, prev} = core.surrounding(model.levels, level - 1);
      if (current == null) {
        throw new CliError(`Level not found: ${level}`);
      }
      _.chain(shell.sokoban(level - 1, current, next, prev), _.deref, print);
    })
    .command("legend", "Show the meaning of the map tokens. Overlay tokens appear in source files, but when loaded into memory the worker, crates and dests are tracked as coordinates instead of overlays.")
    .action(() => print(legend()))
    .command("command", commands()).alias("c")
    .command("query", queries()).alias("q");

  cli.example("pipeline", "sokoban init 1 | sokoban c move up");

  await cli.parse(Deno.args);
} catch (err) {
  exitWithError(err);
}
