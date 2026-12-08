import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { IActor } from "../libs/atomic/core.js";
import { parse } from "../sok/parse.js";
import { levelAt, surrounding, structureSok, up, down, right, left, actuate as applyEvent, replay, solved } from "./core.js";

const moveByDirection = { up, down, right, left };
const validTriggers = ["boot", "booted", "next", "prev", "loaded"];
const validCommands = ["boot", "move", "reset", "load", "next", "prev"];

async function readText(file) {
  if (file == null) {
    throw new Error("Cannot boot without a file.");
  }

  if (typeof Deno !== "undefined" && typeof Deno.readTextFile === "function" && !/^https?:\/\//.test(file)) {
    return await Deno.readTextFile(file);
  }

  const response = await fetch(file);
  if (!response.ok) {
    throw new Error(`Failed to load ${file}: ${response.status} ${response.statusText}`);
  }

  return await response.text();
}

function Sokoban(seed) {
  this.$state = $.atom(seed);
  this.$hist = $.hist(this.$state);
  this.$solved = $.map(function (state) {
    return state.board != null && solved(state.board);
  }, this.$state);
  this.listeners = { boot: [], booted: [], reset: [], next: [], prev: [], loaded: [] };
}

function emit(self, key, options) {
  const state = _.deref(self.$state);
  const obs = key === "boot" || key === "booted" || key === "loaded" || key === "reset"
    ? self.listeners[key]
    : (state[key] == null ? [] : self.listeners[key]);
  $.each(_.invoke(_, options), obs);
}

function trigger(self, key, options) {
  if (!_.includes(validTriggers, key)) {
    throw new Error(`Invalid trigger: ${key}`);
  }

  emit(self, key, options);
}

function applyWorldEvent(self, event) {
  const state = _.deref(self.$state);
  const initial = state.initial ?? state.board;

  if (initial == null) {
    throw new Error("No board loaded.");
  }

  const events = (state.events ?? []).concat([event]);
  const board = replay(initial, events);
  const nextState = {
    ...state,
    board,
    initial,
    events,
  };

  $.reset(self.$state, nextState);
  return nextState;
}

function move(self, details) {
  const { direction } = details;
  const step = moveByDirection[direction] ?? null;

  if (step == null) {
    throw new Error(`Invalid move direction: ${direction}`);
  }

  const state = _.deref(self.$state);
  const board = state.board;

  if (board == null) {
    throw new Error("No board loaded.");
  }

  const next = applyEvent(board, { type: "moved", details: { direction } }, state.initial ?? board);

  if (next === board) {
    return state;
  }

  return applyWorldEvent(self, { type: "moved", details: { direction } });
}

async function boot(self) {
  const state = _.deref(self.$state);
  emit(self, "boot");

  const text = await readText(state.file);
  const model = structureSok(parse(text));
  const levels = model.levels;
  const current = levelAt(levels, state.level);

  if (current == null) {
    throw new Error(`Cannot find level ${state.level + 1}.`);
  }

  const { prev, next } = surrounding(levels, state.level);
  $.reset(self.$state, { ...state, levels });
  const loaded = load(self, { current, level: state.level, prev, next });
  emit(self, "booted");
  return loaded;
}

function reset(self) {
  const state = applyWorldEvent(self, { type: "resetted" });
  emit(self, "reset");
  return state;
}

function load(self, details = {}) {
  const state = _.deref(self.$state);
  const board = details.current ?? details.board ?? null;

  if (board == null) {
    throw new Error("Cannot load without board data.");
  }

  const nextState = {
    ...state,
    level: details.level ?? state.level,
    prev: details.prev ?? null,
    next: details.next ?? null,
    board,
    initial: details.initial ?? board,
    events: _.toArray(details.events ?? []),
  };

  $.reset(self.$state, nextState);
  emit(self, "loaded");
  return nextState;
}

function navigate(self, offset) {
  const state = _.deref(self.$state);
  const levels = state.levels;

  if (levels == null) {
    throw new Error("No levels loaded.");
  }

  const index = state.level + offset;
  const current = levelAt(levels, index);

  if (current == null) {
    return state;
  }

  const { prev, next } = surrounding(levels, index);
  return load(self, { current, level: index, prev, next });
}

function next(self) {
  const state = navigate(self, 1);
  emit(self, "next");
  return state;
}

function prev(self) {
  const state = navigate(self, -1);
  emit(self, "prev");
  return state;
}

function act(self, command) {
  const { type } = command;

  if (!_.includes(validCommands, type)) {
    throw new Error(`Invalid command: ${type}`);
  }

  switch (type) {
    case "boot":
      return boot(self);
    case "move":
      return move(self, command.details ?? {});
    case "reset":
      return reset(self);
    case "load":
      return load(self, command.details ?? {});
    case "next":
      return next(self);
    case "prev":
      return prev(self);
  }
}

function dispatch(self, command) {
  return act(self, command);
}

function events(self) {
  return _.toArray(_.deref(self.$state).events);
}

function undone() {
  return false;
}

function on(self, key, callback) {
  switch (key) {
    case "solved":
      return $.sub(self.$solved, _.filter(_.identity), callback);
    case "boot":
    case "booted":
    case "reset":
    case "next":
    case "prev":
    case "loaded":
      self.listeners[key].push(callback);
      break;
  }
}

function sub(self, obs) {
  return $.sub(self.$hist, obs);
}

function deref(self) {
  return _.deref(self.$state);
}

$.doto(Sokoban,
  _.implement(_.IDeref, { deref }),
  _.implement(IActor, { act, actuate: applyWorldEvent, undone, events }),
  _.implement($.ISubscribe, { sub }),
  _.implement($.IEvented, { on, trigger }),
  _.implement($.IDispatch, { dispatch }));

export function sokoban(seed) {
  return new Sokoban(seed);
}

export default sokoban;
