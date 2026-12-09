import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { IActor, ICompactible } from "../libs/atomic/core.js";
import { up, down, right, left, actuate as applyEvent, actuateWorld, selection, solved } from "./core.js";

const moveByDirection = { up, down, right, left };
const validTriggers = ["boot", "booted", "selected"];
const validCommands = ["boot", "move", "reset", "compact", "next", "prev"];

function Sokoban(seed, boot = null) {
  this.$state = $.atom(seed);
  this.$boot = boot;
  this.$hist = $.hist(this.$state);
  this.$solved = $.map(function (state) {
    return state.board != null && solved(state.board);
  }, this.$state);
  this.listeners = { boot: [], booted: [], reset: [], selected: [] };
}

function emit(self, key, options) {
  $.each(_.invoke(_, options), self.listeners[key] ?? []);
}

function trigger(self, key, options) {
  if (!_.includes(validTriggers, key)) {
    throw new Error(`Invalid trigger: ${key}`);
  }
  emit(self, key, options);
}

function applyWorldEvent(self, event) {
  const nextState = actuateWorld(_.deref(self.$state), event);
  $.reset(self.$state, nextState);
  return nextState;
}

function move(self, details) {
  const { direction } = details;
  if (moveByDirection[direction] == null) {
    throw new Error(`Invalid move direction: ${direction}`);
  }
  const state = _.deref(self.$state);
  if (state.board == null) {
    throw new Error("No board loaded.");
  }
  const event = { type: "moved", details: { direction } };
  if (applyEvent(state.board, event) === state.board) {
    return state;
  }
  return applyWorldEvent(self, event);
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
  const current = _.deref(self.$state);
  const selected = selection(current);
  if (selected != null && _.eq(current.board, selected.board)
      && current.prev === selected.prev && current.next === selected.next) {
    return current;
  }
  const state = applyWorldEvent(self, { type: "resetted" });
  emit(self, "reset");
  return state;
}

function compact(self) {
  const state = _.deref(self.$state);
  if (!["source", "levels", "prev", "next"].some(key => key in state)) {
    return state;
  }
  return applyWorldEvent(self, { type: "compacted" });
}

function navigate(self, offset) {
  const state = _.deref(self.$state);
  const level = state.level + offset;
  if (selection(state, level) == null) {
    return state;
  }
  const nextState = applyWorldEvent(self, { type: "selected", details: { level } });
  emit(self, "selected");
  return nextState;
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
    case "compact":
      return compact(self);
    case "next":
      return navigate(self, 1);
    case "prev":
      return navigate(self, -1);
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
  if (key === "solved") {
    return $.sub(self.$solved, _.filter(_.identity), callback);
  }
  if (self.listeners[key] != null) {
    self.listeners[key].push(callback);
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

export function sokoban(seed, boot = null) {
  return new Sokoban(seed, boot);
}

export default sokoban;
