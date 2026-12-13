# Browser Client Selection

## Responsibilities

Composition boundary used by [main.js](./main.js). Select an embedded or daemon browser client through explicit dynamic imports. No DOM, game rules, or daemon process management. [Adapter implementations](./clients/client.js.md) share the contract below; [daemon.md](./daemon.md) owns the broader browser tracer plan.

## Shared contract

Both modules export `async connect(config, dependencies)` and resolve to a client ready with its initial world:

- `_.deref(client)` returns the current plain game world
- `$.sub(client, listener)` delivers `[current, prior]`, including an immediate initial world, and returns an unsubscribe function
- `await _.act(client, command)` or `await $.dispatch(client, command)` resolves after completion or rejects; capabilities list supported command types
- `client.backend` identifies the implementation, not the game's rules
- `await client.close()` releases subscriptions and implementation resources, idempotently; closed clients reject commands/subscriptions

Config has `backend`, `embedded: { file, level, from, to }`, and `daemon: { endpoint, sessionId, apiKey }` sections. Only the selected implementation uses its backend-specific settings. Implementations must not load a new local game in place of a remote session.

## URL selection

`configFromSearch` keeps embedded as the default. `?backend=embedded` explicitly selects it. Existing 1-based `level` and range query parameters preserve their prior behavior. `config.skin` is `cave`, `auto52`, or `hazmat` when `?skin=` names one, otherwise unset. The effective skin is an explicit `?skin=` when present, else the level's `skin` field (from the `.sok` file's top-level `:: Skin:`, propagated by the core), else hazmat (`images/hazmat/`); `main.js` applies it through a `skin-cave` / `skin-auto52` body class selecting `images/cave/` or `images/auto52/` sheets (same cell positions as the hazmat sheets).

`?backend=daemon&sessionId=<id>&apiKey=<key>` selects daemon, as do session/credential parameters without an explicit backend. `daemon=<url>` chooses its endpoint, defaulting to loopback port 4317. Partial or conflicting config is rejected. Only explicit module paths are imported; user input cannot select arbitrary code.

**Tracer 1 limitation:** the daemon implementation requires an injected read-only transport fixture. The normal browser displays a visible not-yet-implemented error for otherwise valid daemon config. There is no silent embedded fallback, network attachment, or SSE yet. Fixture validation proves the drop-in shape, not a full daemon browser client.

## Validation

[Browser client tests](./tests/browser-client_test.js) prove config selection, factory/protocol parity, embedded shell behavior, and explicit daemon limitations. A headless Chrome check exercised actual embedded rendering/keys, undo/redo, reset, navigation, all level-1 moves, solved progression, default level/range settings, and visible daemon selection failure. Local script/screenshot receipts are ignored `.work/` artifacts.

## TODOs

- TODO Obtain the Director's hands-on confirmation that embedded selection and play remain correct
- TODO Attach the daemon adapter to a real session in browser tracer 2
- TODO Remove API keys from the visible URL and refine credential handling before real daemon attachment
- TODO Add live state, connection status, and remote writes in later tracers
