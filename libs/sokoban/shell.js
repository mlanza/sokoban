import _ from "../atomic_/core.js";
import $ from "../atomic_/shell.js";
import * as s from "./core.js";

const validTriggers = ["load", "loaded", "selected"];

function Sokoban(seed, load = null) {
  // The atom holds the Journal produced by the core aggregate factory;
  // the shell never operates on it directly. A transported seed starts
  // at its sole-revision floor, so undo cannot cross construction and
  // there is no earlier revision to revert to.
  this.$state = $.atom(s.aggregate(seed));
  this.$load = load;
  this.$world = $.map(_.deref, this.$state);
  this.$hist = $.hist(this.$world);
  this.$solved = $.map(function (state) {
    return state.board != null && s.solved(state.board);
  }, this.$world);
  this.listeners = { load: [], loaded: [], reset: [], selected: [] };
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

// Swap one command through core act over the Journal. The shell never
// touches the Journal inside: undo/redo/reset, guards, and the
// level-change flush are all core act cases.
function applyCommand(self, command) {
  $.swap(self.$state, world => s.act(world, command));
}

// The load effect of dispatch(): fetch levels through the adapter (like
// backgammon's dice roll inside act), then swap the enriched command
// through core act like every command.
async function load(self) {
  const adapter = self.$load;
  if (adapter == null || typeof adapter.load !== "function") {
    throw new Error("No load adapter provided.");
  }
  emit(self, "load");
  const { levels, title } = await adapter.load(deref(self));
  applyCommand(self, { type: "load", details: { levels, title } });
  emit(self, "loaded");
}

// The shell's client protocol: receive a command and apply it. No state
// is returned — callers read the new world with _.deref (the load case is
// async, so its promise signals completion). Dispatch is command-agnostic:
// every command — undo/redo/reset included — is understood by core act;
// the shell only performs the load effect and fires lifecycle
// notifications (selected from the records the command appended, reset
// because reset records no event).
function dispatch(self, command) {
  if (command.type === "load") {
    return load(self);
  }
  const before = _.deref(self).events.length;
  applyCommand(self, command);
  if (command.type === "reset") {
    emit(self, "reset");
  } else if (_.deref(self).events.slice(before).some(event => event.type === "selected")) {
    emit(self, "selected");
  }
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
  return _.deref(_.deref(self.$state));
}

// Client surface only. IActor/ICompactible/IRevertible are used internally
// (core act/actuate over pure worlds; Journal undo/redo/flush) and are not
// exposed: commands arrive via dispatch, state leaves via deref.
$.doto(Sokoban,
  _.implement(_.IDeref, { deref }),
  _.implement($.ISubscribe, { sub }),
  _.implement($.IEvented, { on, trigger }),
  _.implement($.IDispatch, { dispatch }));

export function sokoban(seed, load = null) {
  return new Sokoban(seed, load);
}

export default sokoban;
