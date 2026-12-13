# Client Adapters

## Responsibilities

Covers `client.js`, `embedded.js`, and `daemon.js` as one browser-adapter ownership boundary. The public factory, config, and protocol contract is specified in [Browser Client Selection](../browser-client.js.md).

`client.js` adapts implementation callbacks to Atomic IDeref, IActor, IDispatch, and ISubscribe. Command completion is asynchronous; unsupported operations reject before delegation. It tracks unsubscribe functions and closes resources exactly once. Dereference remains available after closure for inspection; commands and new subscriptions do not.

`embedded.js` creates an existing Sokoban shell with configured source/level/range and injected or default load adapter. It loads before returning and delegates operations/deref/subscriptions rather than recreating game rules or history. It supports load, move, reset, next, prev, compact, undo, and redo. It contains no browser DOM or daemon logic.

`daemon.js` mirrors daemon-owned state; it never creates a shadow authoritative shell. By default it mints a distinct browser/interactive identity authorized by the supplied session key, waits for the SSE stream's initial snapshot frame, then applies live event frames through core world actuation, deduplicates by `eventId`, replaces the mirror on snapshot frames, and resyncs from an authenticated snapshot if an event cannot be applied. Stream consumption uses fetch streaming so the Bearer header can be sent (EventSource cannot). Writes go through authenticated HTTP commands carrying the tracked concurrency token (from snapshot frames, event frames, and prior responses): move/navigation events and meta-command snapshots apply to the mirror with SSE-echo deduplication, informational `no-change` leaves it untouched, and a stale write adopts the compensating snapshot before rejecting — never retrying automatically. The transport advertises `move/next/prev/reset/undo/redo` only when it can send commands (the real transport can; a fixture without `sendCommand` advertises none). Presence refreshes with a 30s ping timer, cleared on close. An injected `dependencies.transport.connect(daemonConfig, handlers)` may still supply a fixture `{ state, close }` for contract tests. Connection failure rejects visibly rather than falling back to embedded play.

## Validation

[Browser client tests](../tests/browser-client_test.js) compare embedded operations against a directly hosted shell, verify current/prior notifications, async completion, cleanup, and parity of both dynamically selected adapters with an explicit daemon fixture. A fake-fetch test proves identity minting, stream snapshot attachment, event application/deduplication, snapshot replacement, and stream cleanup; a second fake-fetch test proves HTTP writes with tracked concurrency, meta snapshots, `no-change`, and stale adoption without retry. An exploratory spawned-daemon smoke in ignored `.work/` proved real HTTP attachment and a live SSE update, with checked-in real-daemon proof still to come.

## TODOs

