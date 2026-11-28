import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import {up, down, right, left} from "./core.js";
import * as s from "./core.js";

const moveByDirection = {up, down, right, left};
const validTriggers = ["next", "prev"];
const validCommands = ["move", "reset"];

function Sokoban(level, current, next, prev){
  const state = _.assoc(current, "level", level);
  this.$state = $.atom(state);
  this.$hist = $.hist(this.$state);
  this.$solved = $.map(s.solved, this.$state);
  this.events = {reset: [], next: [], prev: []};
  this.can = {next, prev};
}

function emit(self, key, options){
  const obs = key === "reset" ? self.events[key] : (self.can[key] ? self.events[key] : []);
  $.each(_.invoke(_, options), obs);
}

function trigger(self, key, options){
  if (!_.includes(validTriggers, key)) {
    throw new Error(`Invalid trigger: ${key}`);
  }

  emit(self, key, options);
}

function move(self, details){
  const direction = _.get(details, "direction");
  const step = _.get(moveByDirection, direction, null);

  if (step == null) {
    throw new Error(`Invalid move direction: ${direction}`);
  }

  $.swap(self.$state, step);
}

function reset(self){
  emit(self, "reset");
}

function dispatch(self, command){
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

function on(self, key, callback){
  switch(key){
    case "solved":
      return $.sub(self.$solved, _.filter(_.identity), callback);
    case "reset":
    case "next":
    case "prev":
      self.events[key].push(callback);
      break;
  }
}

function sub(self, obs){
  return $.sub(self.$hist, obs);
}

function deref(self){
  return _.assoc(_.deref(self.$state), "solved", _.deref(self.$solved));
}

$.doto(Sokoban,
  _.implement(_.IDeref, {deref}),
  _.implement($.ISubscribe, {sub}),
  _.implement($.IEvented, {on, trigger}),
  _.implement($.IDispatch, {dispatch}));

export function sokoban(level, current, next, prev){
  if (current == null) {
    throw new Error(`Cannot find level ${level + 1}.`);
  }
  return new Sokoban(level, current, next, prev);
}

export default sokoban;
