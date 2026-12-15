import _ from "../atomic_/core.js";
import $ from "../atomic_/shell.js";
class InteractiveClient {
  constructor({ backend, capabilities, read, subscribe, perform, close = () => {} }) {
    this.backend = backend;
    this.capabilities = Object.freeze([...capabilities]);
    this.read = read;
    this.subscribe = subscribe;
    this.perform = perform;
    this.dispose = close;
    this.closed = false;
    this.subscriptions = new Set();
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const unsubscribe of this.subscriptions) unsubscribe();
    this.subscriptions.clear();
    await this.dispose();
  }
}

function requireOpen(self) {
  if (self.closed) throw new Error("Interactive client is closed.");
}

async function dispatch(self, command) {
  requireOpen(self);
  if (!self.capabilities.includes(command.type)) {
    throw new Error(`Unsupported ${self.backend} client operation: ${command.type}`);
  }
  await self.perform(command);
}

function sub(self, observer) {
  requireOpen(self);
  const dispose = self.subscribe(observer);
  let active = true;
  function unsubscribe() {
    if (!active) return;
    active = false;
    self.subscriptions.delete(unsubscribe);
    dispose?.();
  }
  self.subscriptions.add(unsubscribe);
  return unsubscribe;
}

// Client surface only (deref/subscribe/dispatch), like the shell it wraps:
// no IActor here either — commands arrive via dispatch, state via deref.
$.doto(InteractiveClient,
  _.implement(_.IDeref, { deref(self) { return self.read(); } }),
  _.implement($.IDispatch, { dispatch }),
  _.implement($.ISubscribe, { sub }));

export function interactiveClient(options) {
  return new InteractiveClient(options);
}
