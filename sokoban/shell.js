import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import {dests, up, down, right, left} from "./core.js";
import * as s from "./core.js";

function Sokoban($state, $hist, $solved, next, prev){
  this.$state = $state;
  this.$hist = $hist;
  this.$solved = $solved;
  this.events = {reset: [], next: [], prev: []};
  this.can = {reset: true, next, prev};
}

function trigger(self, key, options){
  if (_.includes(["reset", "next", "prev"], key)) {
    const can = self.can[key];
    const obs = can ? self.events[key] : [];
    $.each(_.invoke(_, options), obs);
  } else {
    $.swap(self.$state, _.get({up, down, right, left}, key, _.identity));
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

$.doto(Sokoban,
  _.implement($.ISubscribe, {sub}),
  _.implement($.IEvented, {on, trigger}));

export function sokoban(levels, level){
  const current = s.init(levels, level);
  if (current == null) {
    throw new Error(`Level not found: ${level}`);
  }
  const $state = _.chain(current, s.add({dests}), s.verify, $.atom);
  return new Sokoban($state, $.hist($state), $.map(s.solved, $state), s.init(levels, level + 2), s.init(levels, level - 1));
}

export function init(levels, level){
  return sokoban(levels, level);
}

export default sokoban;
