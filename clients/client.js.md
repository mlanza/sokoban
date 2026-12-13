# Client Adapters

## Responsibilities

Covers `client.js`, `embedded.js`, and `daemon.js` as one browser-adapter ownership boundary. The public factory, config, and protocol contract is specified in [Browser Client Selection](../browser-client.js.md).

`client.js` adapts implementation callbacks to Atomic IDeref, IActor, IDispatch, and ISubscribe. Command completion is asynchronous; unsupported operations reject before delegation. It tracks unsubscribe functions and closes resources exactly once. Dereference remains available after closure for inspection; commands and new subscriptions do not.

`embedded.js` creates an existing Sokoban shell with configured source/level/range and injected or default load adapter. It loads before returning and delegates operations/deref/subscriptions rather than recreating game rules or history. It supports load, move, reset, next, prev, compact, undo, and redo. It contains no browser DOM or daemon logic.

`daemon.js` currently requires `dependencies.transport.connect(daemonConfig)` to return an initial plain `state` and optional `close`. It wraps that snapshot in an observable mirror, with zero command capabilities. It never creates a shadow authoritative shell. This is a deliberately read-only contract fixture; production HTTP attachment, updates, identity handshake, and SSE follow in later tracer bullets. Without an injected transport it rejects visibly rather than falling back to embedded play.

## Validation

[Browser client tests](../tests/browser-client_test.js) compare embedded operations against a directly hosted shell, verify current/prior notifications, async completion, cleanup, and parity of both dynamically selected adapters with an explicit daemon fixture.

## TODOs

- TODO [#A] Replace fixture-only daemon attachment with a real HTTP snapshot transport
- TODO [#A] Consume daemon SSE frames through fetch streaming without EventSource header limitations
- TODO [#A] Apply remote events to the local mirror through core world actuation
- TODO [#A] Deduplicate echoed events by eventId and replace the mirror on snapshot frames
- TODO [#A] Clean up stream readers, timers, and subscriptions exactly once on close
- TODO [#B] Enable browser move, navigation, reset, undo, and redo writes with tracked concurrency
- TODO [#B] Adopt compensating snapshots after stale writes without automatic retry
- TODO [#B] Refresh browser presence with periodic ping while attached
