import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { IActor } from "../libs/atomic/core.js";
import { up, down, right, left, actuate as applyEvent, replay, solved } from "./core.js";
import * as s from "./core.js";

const moveByDirection = { up, down, right, left };
const validTriggers = ["next", "prev"];
const validCommands = ["move", "reset"];

function Sokoban(level, current, next, prev) {
  const initial = _.assoc(_.get(current, "initial", current), "level", level);
  const events = _.toArray(_.get(current, "events", []));
  const state = replay(initial, events);

  this.$initial = initial;
  this.$events = events;
  this.$state = $.atom(state);
  this.$hist = $.hist(this.$state);
  this.$solved = $.map(solved, this.$state);
  this.listeners = { reset: [], next: [], prev: [] };
  this.can = { next, prev };
}

function emit(self, key, options) {
  const obs = key === "reset" ? self.listeners[key] : (self.can[key] ? self.listeners[key] : []);
  $.each(_.invoke(_, options), obs);
}

function trigger(self, key, options) {
  if (!_.includes(validTriggers, key)) {
    throw new Error(`Invalid trigger: ${key}`);
  }

  emit(self, key, options);
}

function actuate(self, event) {
  self.$events = self.$events.concat([event]);
  $.reset(self.$state, replay(self.$initial, self.$events));
  return _.deref(self.$state);
}

function move(self, details) {
  const direction = _.get(details, "direction");
  const step = _.get(moveByDirection, direction, null);

  if (step == null) {
    throw new Error(`Invalid move direction: ${direction}`);
  }

  const prior = _.deref(self.$state);
  const next = applyEvent(prior, { type: "moved", details: { direction } }, self.$initial);

  if (next === prior) {
    return prior;
  }

  return actuate(self, { type: "moved", details: { direction } });
}

function reset(self) {
  const state = actuate(self, { type: "resetted" });
  emit(self, "reset");
  return state;
}

function act(self, command) {
  const type = _.get(command, "type");

  if (!_.includes(validCommands, type)) {
    throw new Error(`Invalid command: ${type}`);
  }

  switch (type) {
    case "move":
      return move(self, _.get(command, "details", {}));
    case "reset":
      return reset(self);
  }
}

function dispatch(self, command) {
  return act(self, command);
}

function events(self) {
  return _.toArray(self.$events);
}

function undone() {
  return false;
}

function on(self, key, callback) {
  switch (key) {
    case "solved":
      return $.sub(self.$solved, _.filter(_.identity), callback);
    case "reset":
    case "next":
    case "prev":
      self.listeners[key].push(callback);
      break;
  }
}

function sub(self, obs) {
  return $.sub(self.$hist, obs);
}

function deref(self) {
  return _.assoc(
    _.assoc(_.deref(self.$state), "initial", self.$initial),
    "events",
    _.toArray(self.$events),
  );
}

$.doto(Sokoban,
  _.implement(_.IDeref, { deref }),
  _.implement(IActor, { act, actuate, undone, events }),
  _.implement($.ISubscribe, { sub }),
  _.implement($.IEvented, { on, trigger }),
  _.implement($.IDispatch, { dispatch }));

export function sokoban(level, current, next, prev) {
  if (current == null) {
    throw new Error(`Cannot find level ${level + 1}.`);
  }
  return new Sokoban(level, current, next, prev);
}

export default sokoban;
