import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { IActor, ICompactible } from "../libs/atomic/core.js";
import { up, down, right, left, actuate as applyEvent, actuateWorld, replay, solved } from "./core.js";

const moveByDirection = { up, down, right, left };
const validTriggers = ["boot", "booted", "loaded"];
const validCommands = ["boot", "move", "reset", "load", "compact", "next", "prev"];

function Sokoban(seed, boot = null, catalog = null) {
  this.$state = $.atom(seed);
  this.$boot = boot;
  this.$catalog = catalog;
  this.$hist = $.hist(this.$state);
  this.$solved = $.map(function (state) {
    return state.board != null && solved(state.board);
  }, this.$state);
  this.listeners = { boot: [], booted: [], reset: [], loaded: [] };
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

function resolveLevel(self, state, index) {
  const catalog = self.$catalog;

  if (catalog != null && typeof catalog.resolve === "function") {
    return catalog.resolve(state, index);
  }

  const levels = state.levels;

  if (levels == null) {
    throw new Error("No levels loaded.");
  }

  const current = _.get(levels, index, null);

  if (current == null) {
    return null;
  }

  const prev = _.get(levels, index - 1, null) == null ? null : index - 1;
  const next = _.get(levels, index + 1, null) == null ? null : index + 1;
  return { current, prev, next, levels };
}

function applyWorldEvent(self, event) {
  const state = _.deref(self.$state);
  if (event.type === "booted") {
    const nextState = actuateWorld(state, event);
    $.reset(self.$state, nextState);
    return nextState;
  }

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
  const adapter = self.$boot;

  if (adapter == null || typeof adapter.boot !== "function") {
    throw new Error("No boot adapter provided.");
  }

  emit(self, "boot");
  const { levels } = await adapter.boot(state);
  applyWorldEvent(self, { type: "booted", details: { levels } });
  emit(self, "booted");
  return _.deref(self.$state);
}

function reset(self) {
  const state = applyWorldEvent(self, { type: "resetted" });
  emit(self, "reset");
  return state;
}

function load(self, details = {}) {
  const state = _.deref(self.$state);
  const index = details.level ?? state.level;
  const resolved = details.current == null ? resolveLevel(self, state, index) : details;
  const board = details.current ?? resolved?.current ?? details.board ?? null;

  if (board == null) {
    throw new Error("Cannot load without board data.");
  }

  const nextState = {
    ...state,
    level: index,
    prev: details.prev ?? resolved?.prev ?? null,
    next: details.next ?? resolved?.next ?? null,
    board,
    initial: details.initial ?? board,
    events: _.toArray(details.events ?? state.events ?? []),
  };

  if (details.levels != null) {
    nextState.levels = details.levels;
  } else if (state.levels != null) {
    nextState.levels = state.levels;
  } else if (resolved?.levels != null) {
    nextState.levels = resolved.levels;
  } else {
    nextState.levels = undefined;
    delete nextState.levels;
  }

  $.reset(self.$state, nextState);
  emit(self, "loaded");
  return nextState;
}

function compact(self) {
  const state = _.deref(self.$state);
  const nextState = _.dissoc(state, "source", "levels", "prev", "next");

  $.reset(self.$state, nextState);
  return nextState;
}

function navigate(self, offset) {
  const state = _.deref(self.$state);
  const index = state.level + offset;
  const resolved = resolveLevel(self, state, index);

  if (resolved == null || resolved.current == null) {
    return state;
  }

  return load(self, { level: index, ...resolved, events: [] });
}

function next(self) {
  return navigate(self, 1);
}

function prev(self) {
  return navigate(self, -1);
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
    case "compact":
      return compact(self);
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
  _.implement(ICompactible, { compact }),
  _.implement($.ISubscribe, { sub }),
  _.implement($.IEvented, { on, trigger }),
  _.implement($.IDispatch, { dispatch }));

export function sokoban(seed, boot = null, catalog = null) {
  return new Sokoban(seed, boot, catalog);
}

export default sokoban;
