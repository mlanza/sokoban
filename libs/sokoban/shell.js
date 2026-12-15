import _ from "../atomic_/core.js";
import $ from "../atomic_/shell.js";
import * as s from "./core.js";

const validTriggers = ["load", "loaded", "selected"];
// Level-change events: actuating one clears the Journal to the new world,
// and undo refuses to reverse past one.
const levelChanges = ["loaded", "selected"];

function Sokoban(seed, load = null) {
  // The seed world is the Journal's sole initial revision: a transported
  // world starts at its floor, so undo cannot cross construction and there
  // is no earlier revision (or selection) to revert to.
  this.$state = $.atom(_.journal(seed));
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

// Commit an already-actuated world into the Journal. Core act/actuate
// folded the transition and recorded its event inside the world; events
// are a record, never consumed here. Swap the finished world in as the
// new revision in a single step, composing a flush onto level changes
// (loaded/selected) so changing level clears the Journal. An unchanged
// world (accepted no-op) records nothing. Lifecycle notifications named
// by the recorded event fire after the swap.
function commit(self, current, next) {
  if (next === current) {
    return current;
  }
  $.swap(self.$state, journal => {
    const revised = _.fmap(journal, () => next);
    return _.includes(levelChanges, next.events.at(-1).type) ? _.flush(revised) : revised;
  });
  const event = next.events.at(-1);
  if (self.listeners[event.type] != null) {
    emit(self, event.type);
  }
  return deref(self);
}

// The load effect of dispatch(): fetch levels through the adapter (like
// backgammon's dice roll inside act), then run the enriched command
// through core act like every command and commit its world.
async function load(self) {
  const adapter = self.$load;
  if (adapter == null || typeof adapter.load !== "function") {
    throw new Error("No load adapter provided.");
  }
  emit(self, "load");
  const { levels } = await adapter.load(deref(self));
  const current = deref(self);
  commit(self, current, s.act(current, { type: "load", details: { levels } }));
}

function reset(self) {
  // Restart the attempt, including its event record; no undoable reset event.
  $.swap(self.$state, _.comp(_.flush, _.revert));
  emit(self, "reset");
  return deref(self);
}

function undoable(self) {
  const journal = _.deref(self.$state);
  const event = _.deref(journal).events?.at(-1);
  return _.undoable(journal) && undone(self, event);
}

function redoable(self) {
  return _.redoable(_.deref(self.$state));
}

function undo(self) {
  if (!undoable(self)) {
    throw new RangeError("Nothing to undo.");
  }
  $.swap(self.$state, _.undo);
  return deref(self);
}

function redo(self) {
  if (!redoable(self)) {
    throw new RangeError("Nothing to redo.");
  }
  $.swap(self.$state, _.redo);
  return deref(self);
}

// The shell's client protocol: receive a command and apply it. No state
// is returned — callers read the new world with _.deref (the load case is
// async, so its promise signals completion). Dispatch is command-agnostic:
// meta-commands operate on the Journal itself (undo/redo move its cursor,
// reset restarts the attempt — undo is a command, not a protocol verb
// exposed here); every domain command is understood by core act, which
// validates, actuates, and returns the new world (unchanged = accepted
// no-op; unknown types reject there). The shell only performs the load
// effect, then commits the world.
function dispatch(self, command) {
  const { type } = command;
  if (type === "undo") {
    undo(self);
    return;
  }
  if (type === "redo") {
    redo(self);
    return;
  }
  if (type === "reset") {
    reset(self);
    return;
  }
  if (type === "load") {
    return load(self);
  }
  const current = deref(self);
  commit(self, current, s.act(current, command));
}

function undone(self, event) {
  // A level change is a history boundary; policy is checked dynamically, not recorded.
  return event != null && !_.includes(levelChanges, event.type);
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
