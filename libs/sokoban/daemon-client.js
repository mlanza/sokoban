import _ from "../atomic_/core.js";
import $ from "../atomic_/shell.js";
import { actuate, aggregate } from "./core.js";
import { interactiveClient } from "./interactive-client.js";

function parseEnvelope(response, fallback) {
  return response.json().catch(() => { throw new Error(fallback); });
}

async function realConnect(daemon, handlers, fetcher) {
  const endpoint = daemon.endpoint.replace(/\/$/, "");
  const sessionPath = `/sessions/${encodeURIComponent(daemon.sessionId)}`;
  // The supplied key authorizes minting a distinct interactive identity for this attachment.
  // Browser attachments say browser/interactive (the defaults); the interactive CLI says cli/interactive.
  const joinResponse = await fetcher(`${endpoint}${sessionPath}/join`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${daemon.apiKey}` },
    body: JSON.stringify({ kind: daemon.kind ?? "browser", mode: daemon.mode ?? "interactive" }),
  });
  const joinEnvelope = await parseEnvelope(joinResponse, "Daemon join returned invalid JSON.");
  if (!joinResponse.ok || joinEnvelope.error != null || joinEnvelope.data?.apiKey == null) {
    throw new Error(joinEnvelope.error?.message ?? `Daemon join failed with ${joinResponse.status}.`);
  }
  const identity = joinEnvelope.data;
  const controller = new AbortController();
  const streamResponse = await fetcher(`${endpoint}${sessionPath}/stream`, {
    headers: { authorization: `Bearer ${identity.apiKey}` },
    signal: controller.signal,
  });
  if (!streamResponse.ok || streamResponse.body == null) {
    throw new Error(`Daemon stream failed with ${streamResponse.status}.`);
  }

  const reader = streamResponse.body.getReader();
  const decoder = new TextDecoder();
  let initial = null;
  let settled = false;
  let resolveReady;
  let rejectReady;
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  async function pump() {
    let buffered = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffered += decoder.decode(value, { stream: true });
        let split = buffered.indexOf("\n\n");
        while (split >= 0) {
          const text = buffered.slice(0, split);
          buffered = buffered.slice(split + 2);
          const data = text.split("\n").filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).join("\n");
          if (data !== "") {
            const frame = JSON.parse(data);
            if (!settled && frame.kind === "snapshot") {
              settled = true;
              initial = frame;
              resolveReady(frame);
            } else if (frame.kind === "snapshot") {
              handlers.onSnapshot?.(frame);
            } else if (frame.kind === "event") {
              handlers.onEvent?.(frame.event, frame);
            }
          }
          split = buffered.indexOf("\n\n");
        }
      }
      if (!settled) {
        settled = true;
        rejectReady(new Error("Daemon stream ended before the initial snapshot."));
      }
    } catch (error) {
      if (!settled) {
        settled = true;
        rejectReady(error);
      } else if (!controller.signal.aborted) {
        handlers.onError?.(error);
      }
    }
  }
  void pump();
  await ready;
  return {
    state: initial.state,
    concurrency: initial.concurrency,
    async sendCommand(command, token) {
      const response = await fetcher(`${endpoint}${sessionPath}/commands`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${identity.apiKey}` },
        body: JSON.stringify({ concurrency: token, command }),
      });
      return await parseEnvelope(response, "Daemon command returned invalid JSON.");
    },
    async ping() {
      await fetcher(`${endpoint}${sessionPath}/ping`, {
        method: "POST",
        headers: { authorization: `Bearer ${identity.apiKey}` },
        body: "{}",
      });
    },
    async snapshot() {
      const response = await fetcher(`${endpoint}${sessionPath}`, {
        headers: { authorization: `Bearer ${identity.apiKey}` },
      });
      const envelope = await parseEnvelope(response, "Daemon snapshot returned invalid JSON.");
      if (!response.ok || envelope.error != null) {
        throw new Error(envelope.error?.message ?? `Daemon snapshot failed with ${response.status}.`);
      }
      return envelope.data;
    },
    async close() {
      // Interactive identities are minted per attachment, so closing ends that identity explicitly
      // (best effort, with keepalive for page unload) before the stream is aborted.
      try {
        await fetcher(`${endpoint}${sessionPath}/disconnect`, {
          method: "POST",
          headers: { authorization: `Bearer ${identity.apiKey}` },
          body: "{}",
          keepalive: true,
        });
      } catch {}
      controller.abort();
      await reader.cancel().catch(() => {});
    },
  };
}

export async function connect(config = {}, dependencies = {}) {
  const { endpoint, sessionId, apiKey } = config.daemon ?? {};
  if (!endpoint || !sessionId || !apiKey) {
    throw new Error("Daemon browser client requires endpoint, sessionId, and apiKey.");
  }
  // The mirror atom holds a core Journal (via aggregate); subscribers see
  // plain [current, prior] worlds, mapped off the Journal history pairs.
  const state = $.atom(null);
  const history = $.map(pair => [pair[0] == null ? null : _.deref(pair[0]), pair[1] == null ? null : _.deref(pair[1])], $.hist(state));
  let connection = null;
  // Records the mirror already holds, by position: event frames carry
  // their seq (index in the session record), so echoes of records the
  // mirror has (from a snapshot or its own write response) are ignored.
  let applied = 0;
  let concurrency = null;
  function applySnapshot(frame) {
    concurrency = frame.concurrency ?? concurrency;
    applied = (frame.state?.events ?? []).length;
    $.swap(state, () => frame.state == null ? null : aggregate(frame.state));
  }
  async function resync() {
    if (connection?.snapshot == null) return;
    applySnapshot(await connection.snapshot());
  }
  async function perform(command) {
    if (connection?.sendCommand == null) {
      throw new Error(`Unsupported daemon client operation: ${command.type}`);
    }
    const envelope = await connection.sendCommand(command, concurrency);
    if (envelope.error?.code === "no-change") return;
    if (envelope.error != null) {
      if (envelope.data?.state != null) {
        applySnapshot({ state: envelope.data.state, concurrency: envelope.data.concurrency });
      }
      throw new Error(envelope.error.message);
    }
    if (envelope.data?.state != null) {
      applySnapshot({ state: envelope.data.state, concurrency: envelope.data.concurrency });
    } else if (Array.isArray(envelope.data?.events)) {
      for (const event of envelope.data.events) applyEvent(event, { concurrency: envelope.data.concurrency });
      concurrency = envelope.data.concurrency ?? concurrency;
    }
  }
  function applyEvent(event, frame = null) {
    const seq = frame?.seq;
    if (seq != null && seq < applied) return;
    if (seq != null && seq > applied) {
      void resync();
      return;
    }
    // Seq-less frames (daemons predating seq framing): an echo of the last
    // applied record arrives carrying the concurrency token already
    // applied. Identical consecutive records are safe — each carries a
    // fresh token.
    if (seq == null && frame?.concurrency != null && frame.concurrency === concurrency) {
      const journal = _.deref(state);
      const last = journal == null ? null : _.deref(journal).events.at(-1);
      if (last != null && JSON.stringify(last) === JSON.stringify(event)) return;
    }
    try {
      $.swap(state, current => actuate(current, event));
      applied = seq != null ? seq + 1 : applied + 1;
    } catch {
      void resync();
    }
    if (frame?.concurrency != null) concurrency = frame.concurrency;
  }
  const transport = dependencies.transport ?? {
    connect: (daemon, handlers) => realConnect(daemon, handlers, dependencies.fetcher ?? fetch),
  };
  connection = await transport.connect(config.daemon, { onSnapshot: applySnapshot, onEvent: applyEvent });
  if (connection.state == null) {
    await connection.close?.();
    throw new Error("Daemon transport did not provide an initial world.");
  }
  concurrency = connection.concurrency ?? concurrency;
  if (state.deref?.() == null && _.deref(state) == null) {
    applySnapshot({ state: connection.state, concurrency: connection.concurrency });
  }
  applied = (connection.state.events ?? []).length;
  const pingTimer = connection.ping == null ? null : setInterval(() => { void connection.ping().catch(() => {}); }, 30000);
  pingTimer?.unref?.();
  // The daemon shell is authoritative; this mirror only ever replays its records or adopts its snapshots.
  return interactiveClient({
    backend: "daemon",
    capabilities: connection.sendCommand == null ? [] : ["move", "next", "prev", "reset", "undo", "redo"],
    read: () => { const journal = _.deref(state); return journal == null ? null : _.deref(journal); },
    subscribe: observer => $.sub(history, observer),
    perform,
    close: async () => {
      if (pingTimer != null) clearInterval(pingTimer);
      await connection.close?.();
    },
  });
}
