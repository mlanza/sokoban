# Client Adapters

## Responsibilities

Covers `client.js`, `embedded.js`, and `daemon.js` as one browser-adapter ownership boundary. The public factory, config, and protocol contract is specified in [Browser Client Selection](../browser-client.js.md).

`client.js` adapts implementation callbacks to Atomic IDeref, IActor, IDispatch, and ISubscribe. Command completion is asynchronous; unsupported operations reject before delegation. It tracks unsubscribe functions and closes resources exactly once. Dereference remains available after closure for inspection; commands and new subscriptions do not.

`embedded.js` creates an existing Sokoban shell with configured source/level/range and injected or default load adapter. It loads before returning and delegates operations/deref/subscriptions rather than recreating game rules or history. It supports load, move, reset, next, prev, compact, undo, and redo. It contains no browser DOM or daemon logic.

`daemon.js` currently requires `dependencies.transport.connect(daemonConfig)` to return an initial plain `state` and optional `close`. It wraps that snapshot in an observable mirror, with zero command capabilities. It never creates a shadow authoritative shell. This is a deliberately read-only contract fixture; production HTTP attachment, updates, identity handshake, and SSE follow in later tracer bullets. Without an injected transport it rejects visibly rather than falling back to embedded play.

## Validation

[Browser client tests](../tests/browser-client_test.js) compare embedded operations against a directly hosted shell, verify current/prior notifications, async completion, cleanup, and parity of both dynamically selected adapters with an explicit daemon fixture.

## TODOs

- TODO Implement real daemon attachment and identity negotiation in tracer 2
- TODO Add event subscription, lifecycle status, and cleanup for real transport in tracer 3
- TODO Enable remote writes with the same command contract when supported by the daemon
