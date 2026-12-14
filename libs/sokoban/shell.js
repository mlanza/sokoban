import _ from "../atomic_/core.js";
import $ from "../atomic_/shell.js";
import { IActor, ICompactible, IRevertible, uid } from "../atomic/core.js";
import { up, down, right, left, actuate as applyEvent, actuateWorld, selection, solved, checkpointWorld } from "./core.js";

const moveByDirection = { up, down, right, left };
const validTriggers = ["load", "loaded", "selected"];
const validCommands = ["load", "move", "reset", "compact", "next", "prev"];

function Sokoban(seed, load = null) {
  const checkpoint = checkpointWorld(seed);
  const journal = _.journal(checkpoint);
  this.$state = $.atom(_.eq(checkpoint, seed) ? journal : _.fmap(journal, () => seed));
  this.$load = load;
  this.$world = $.map(_.deref, this.$state);
  this.$hist = $.hist(this.$world);
  this.$solved = $.map(function (state) {
    return state.board != null && solved(state.board);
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

function applyWorldEvent(self, event) {
  const recorded = event.eventId == null ? { eventId: String(uid()), ...event } : event;
  $.swap(self.$state, journal => {
    const revised = _.fmap(journal, state => actuateWorld(state, recorded));
    return ["loaded", "selected"].includes(recorded.type) ? _.flush(revised) : revised;
  });
  return deref(self);
}

function move(self, details) {
  const plural = Array.isArray(details?.directions);
  const directions = plural ? details.directions : [details?.direction];
  if (plural && directions.length === 0) {
    throw new Error("Move requires at least one direction.");
  }
  for (const direction of directions) {
    if (moveByDirection[direction] == null) {
      throw new Error(`Invalid move direction: ${direction}`);
    }
  }
  const state = deref(self);
  if (state.board == null) {
    throw new Error("No board loaded.");
  }
  // Compose the whole command against the board first: any blocked step rejects a plural move whole, before anything is recorded.
  let board = state.board;
  for (const direction of directions) {
    const next = applyEvent(board, { type: "moved", details: { direction } });
    if (next === board) {
      if (plural) throw new RangeError("Move made no change.");
      return state;
    }
    board = next;
  }
  const event = plural
    ? { type: "moved", details: { directions: [...directions] } }
    : { type: "moved", details: { direction: directions[0] } };
  return applyWorldEvent(self, event);
}

async function load(self) {
  const state = deref(self);
  const adapter = self.$load;
  if (adapter == null || typeof adapter.load !== "function") {
    throw new Error("No load adapter provided.");
  }
  emit(self, "load");
  const { levels } = await adapter.load(state);
  applyWorldEvent(self, { type: "loaded", details: { levels } });
  emit(self, "loaded");
  return deref(self);
}

function reset(self) {
  // Restart the attempt, including its event record; no undoable reset event.
  $.swap(self.$state, _.comp(_.flush, _.revert));
  emit(self, "reset");
  return deref(self);
}

function compact(self) {
  const state = deref(self);
  if (!["source", "levels", "prev", "next"].some(key => key in state)) {
    return state;
  }
  return applyWorldEvent(self, { type: "compacted" });
}

function navigate(self, offset) {
  const state = deref(self);
  const level = state.level + offset;
  if (selection(state, level) == null) {
    return state;
  }
  const nextState = applyWorldEvent(self, { type: "selected", details: { level } });
  emit(self, "selected");
  return nextState;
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
  // Meta commands move the Journal cursor, never the game-event reducer.
  if (type === "undo") {
    return undo(self);
  }
  if (type === "redo") {
    return redo(self);
  }
  if (!_.includes(validCommands, type)) {
    throw new Error(`Invalid command: ${type}`);
  }
  switch (type) {
    case "load":
      return load(self);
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
  return _.toArray(deref(self).events);
}

function undone(self, event) {
  // Loaded is a history boundary; policy is checked dynamically, not recorded.
  return event != null && !["loaded", "selected"].includes(event.type);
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
  _.implement(IActor, { act, actuate: applyWorldEvent, undone, events }),
  _.implement(ICompactible, { compact }),
  _.implement(IRevertible, { undo, redo, undoable, redoable }),
  _.implement($.ISubscribe, { sub }),
  _.implement($.IEvented, { on, trigger }),
  _.implement($.IDispatch, { dispatch }));

export function sokoban(seed, load = null) {
  return new Sokoban(seed, load);
}

export default sokoban;
