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

// The actuate half of IActor: fold a verified event into the Journal
// exactly once. Stamp a short eventId on newly recorded events (directly
// actuated events keep theirs — random ids are a shell fact, not a core
// one), fold through pure core actuate in a single swap over the atom so
// a reducer rejection records nothing, composing a flush onto level
// changes (loaded/selected) so changing level clears the Journal.
function actuate(self, event) {
  const recorded = event.eventId == null ? { eventId: String(_.uid()), ...event } : event;
  $.swap(self.$state, journal => {
    const revised = _.fmap(journal, state => s.actuate(state, recorded));
    return _.includes(levelChanges, recorded.type) ? _.flush(revised) : revised;
  });
  return deref(self);
}

// The load case of act(): the one effectful command. Fetch levels through
// the adapter (like backgammon's dice roll inside act), then actuate the
// enriched loaded event core act built, like every case.
async function load(self) {
  const adapter = self.$load;
  if (adapter == null || typeof adapter.load !== "function") {
    throw new Error("No load adapter provided.");
  }
  emit(self, "load");
  const { levels } = await adapter.load(deref(self));
  const next = s.act(deref(self), { type: "load", details: { levels } });
  const actuated = _.actuate(self, next.events.at(-1));
  emit(self, "loaded");
  return actuated;
}

function reset(self) {
  // Restart the attempt, including its event record; no undoable reset event.
  $.swap(self.$state, _.comp(_.flush, _.revert));
  emit(self, "reset");
  return deref(self);
}

function compact(self) {
  return _.act(self, { type: "compact" });
}

function undoable(self) {
  const journal = _.deref(self.$state);
  const event = _.deref(journal).events?.at(-1);
  return _.undoable(journal) && _.undone(self, event);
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

function act(self, command) {
  const { type } = command;
  // Meta commands operate on the Journal itself and record no game event:
  // undo/redo move its cursor, reset restarts the attempt. They go through
  // their public protocol verbs where one exists.
  if (type === "undo") {
    return _.undo(self);
  }
  if (type === "redo") {
    return _.redo(self);
  }
  if (type === "reset") {
    return reset(self);
  }
  // Each domain case follows the backgammon shape: core act validates and
  // actuates, returning the new world (unchanged = accepted no-op); the
  // shell then actuates the recorded event into its Journal via _.actuate.
  switch (type) {
    case "load":
      return load(self);
    case "move": {
      const current = deref(self);
      const next = s.act(current, command);
      return next === current ? current : _.actuate(self, next.events.at(-1));
    }
    case "compact": {
      const current = deref(self);
      const next = s.act(current, command);
      return next === current ? current : _.actuate(self, next.events.at(-1));
    }
    case "next":
    case "prev": {
      const current = deref(self);
      const next = s.act(current, command);
      if (next === current) {
        return current;
      }
      const actuated = _.actuate(self, next.events.at(-1));
      emit(self, "selected");
      return actuated;
    }
    default:
      // Core owns the command grammar and rejects unknown types.
      s.act(deref(self), command);
      return deref(self);
  }
}

function dispatch(self, command) {
  return _.act(self, command);
}

function events(self) {
  return _.toArray(deref(self).events);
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

$.doto(Sokoban,
  _.implement(_.IDeref, { deref }),
  _.implement(_.IActor, { act, actuate, undone, events }),
  _.implement(_.ICompactible, { compact }),
  _.implement(_.IRevertible, { undo, redo, undoable, redoable }),
  _.implement($.ISubscribe, { sub }),
  _.implement($.IEvented, { on, trigger }),
  _.implement($.IDispatch, { dispatch }));

export function sokoban(seed, load = null) {
  return new Sokoban(seed, load);
}

export default sokoban;
