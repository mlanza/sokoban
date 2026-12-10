import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { browserClient } from "./client.js";

export async function connect(config = {}, dependencies = {}) {
  const { endpoint, sessionId, apiKey } = config.daemon ?? {};
  if (!endpoint || !sessionId || !apiKey) {
    throw new Error("Daemon browser client requires endpoint, sessionId, and apiKey.");
  }
  // Tracer 1 tests this seam with an explicit read-only fixture. No fake game
  // shell or silent fallback: real attachment and SSE are subsequent tracers.
  if (dependencies.transport == null) {
    throw new Error("Daemon browser attachment is not implemented yet; embedded play remains available without daemon parameters.");
  }
  const connection = await dependencies.transport.connect(config.daemon);
  if (connection.state == null) {
    await connection.close?.();
    throw new Error("Daemon transport did not provide an initial world.");
  }
  const state = $.atom(connection.state);
  const history = $.hist(state);
  return browserClient({
    backend: "daemon",
    capabilities: [],
    read: () => _.deref(state),
    subscribe: observer => $.sub(history, observer),
    close: () => connection.close?.(),
  });
}
