# Client Adapters

## Responsibilities

Covers `client.js`, `embedded.js`, and `daemon.js` as one browser-adapter ownership boundary. The public factory, config, and protocol contract is specified in [Browser Client Selection](../browser-client.js.md).

`client.js` adapts implementation callbacks to Atomic IDeref, IActor, IDispatch, and ISubscribe. Command completion is asynchronous; unsupported operations reject before delegation. It tracks unsubscribe functions and closes resources exactly once. Dereference remains available after closure for inspection; commands and new subscriptions do not.

`embedded.js` creates an existing Sokoban shell with configured source/level/range and injected or default load adapter. It loads before returning and delegates operations/deref/subscriptions rather than recreating game rules or history. It supports load, move, reset, next, prev, compact, undo, and redo. It contains no browser DOM or daemon logic.

`daemon.js` is a read-only mirror of daemon-owned state with zero command capabilities; it never creates a shadow authoritative shell. By default it mints a distinct browser/interactive identity authorized by the supplied session key, waits for the SSE stream's initial snapshot frame, then applies live event frames through core world actuation, deduplicates by `eventId`, replaces the mirror on snapshot frames, and resyncs from an authenticated snapshot if an event cannot be applied. Stream consumption uses fetch streaming so the Bearer header can be sent (EventSource cannot). An injected `dependencies.transport.connect(daemonConfig, handlers)` may still supply a fixture `{ state, close }` for contract tests. Connection failure rejects visibly rather than falling back to embedded play. Remote writes and presence ping are follow-up bites.

## Validation

[Browser client tests](../tests/browser-client_test.js) compare embedded operations against a directly hosted shell, verify current/prior notifications, async completion, cleanup, and parity of both dynamically selected adapters with an explicit daemon fixture. A fake-fetch test proves identity minting, stream snapshot attachment, event application/deduplication, snapshot replacement, and stream cleanup; an exploratory spawned-daemon smoke in ignored `.work/` proved real HTTP attachment and a live SSE update, with checked-in real-daemon proof still to come.

## TODOs

- TODO [#B] Enable browser move, navigation, reset, undo, and redo writes with tracked concurrency
- TODO [#B] Adopt compensating snapshots after stale writes without automatic retry
- TODO [#B] Refresh browser presence with periodic ping while attached
