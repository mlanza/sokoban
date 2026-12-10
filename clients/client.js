import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { IActor } from "../libs/atomic/core.js";

class BrowserClient {
  constructor({ backend, capabilities, read, subscribe, act, close = () => {} }) {
    this.backend = backend;
    this.capabilities = Object.freeze([...capabilities]);
    this.read = read;
    this.subscribe = subscribe;
    this.perform = act;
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
  if (self.closed) throw new Error("Browser client is closed.");
}

async function act(self, command) {
  requireOpen(self);
  if (!self.capabilities.includes(command.type)) {
    throw new Error(`Unsupported ${self.backend} client operation: ${command.type}`);
  }
  return await self.perform(command);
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

$.doto(BrowserClient,
  _.implement(_.IDeref, { deref(self) { return self.read(); } }),
  _.implement(IActor, { act }),
  _.implement($.IDispatch, { dispatch: act }),
  _.implement($.ISubscribe, { sub }));

export function browserClient(options) {
  return new BrowserClient(options);
}
