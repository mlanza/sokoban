# Web Client Selection

## Responsibilities

Composition boundary used by [main.js](../../../main.js). Select an embedded or daemon browser client through explicit dynamic imports. No DOM, game rules, or daemon process management. [Adapter implementations](../interactive-client.js.md) own the shared client contract; [daemon.md](../../../daemon.md) owns the broader browser tracer plan. This module is only the browser *host* side (URL configuration, remembered keys, explicit module selection); the interactive client it selects is host-generic and also serves the interactive CLI, which configures its own `cli` identity kind instead of browser. The browser host participates in the same entered grammar across hosts specified in [[Atomic CLIs]].

Journey: this selection layer began with a read-only daemon fixture and honest not-yet-implemented errors. Real attachment, SSE mirroring, and writes landed behind the same `connect(config)` seam without changing `main.js`’s contract — which is how the shared client underneath proved generic enough to rename from browser client to interactive client.

## Selection contract

Both modules export `async connect(config, dependencies)` and resolve to a client ready with its initial world, satisfying the shared protocol specified in [Client Adapters](../interactive-client.js.md) — that document is the single authoritative home for deref/subscribe/act/close semantics, so it is not restated here.

Config has `backend`, `embedded: { file, level, from, to }`, and `daemon: { endpoint, sessionId, apiKey, kind, mode }` sections. The host declares `kind`/`mode` (`browser`/`interactive` here; the interactive CLI uses `cli`/`interactive` with the same shared client). Only the selected implementation uses its backend-specific settings. Implementations must not load a new local game in place of a remote session.

## URL selection

`configFromSearch` keeps embedded as the default. `?backend=embedded` explicitly selects it. Existing 1-based `level` and range query parameters preserve their prior behavior. `config.skin` is `cave`, `auto52`, or `hazmat` when `?skin=` names one, otherwise unset. The effective skin is an explicit `?skin=` when present, else the level's `skin` field (from the `.sok` file's top-level `:: Skin:`, propagated by the core), else hazmat (`images/hazmat/`); `main.js` applies it through a `skin-cave` / `skin-auto52` body class selecting `images/cave/` or `images/auto52/` sheets (same cell positions as the hazmat sheets).

`?backend=daemon&sessionId=<id>&apiKey=<key>` selects daemon, as do session/credential parameters without an explicit backend. `daemon=<url>` chooses its endpoint, defaulting to loopback port 4317. Partial or conflicting config is rejected. Only explicit module paths are imported; user input cannot select arbitrary code. `stripApiKey(search)` returns the search without `apiKey` (or null when absent) for the composition edge to apply with `history.replaceState`; the key is never logged by the selection layer. Because the stripped URL must remain reloadable, `main.js` remembers the authorizing key in `localStorage` under `sokoban.daemonApiKey:<sessionId>` (best effort) and `configFromSearch(search, storage)` falls back to it when the URL carries `sessionId` without `apiKey`.

**Current daemon support:** the default daemon adapter performs real attachment — it mints a distinct browser/interactive identity authorized by the supplied key, attaches at the stream's initial snapshot, mirrors live SSE events, and writes through authenticated HTTP with tracked concurrency (stale writes adopt the compensating snapshot and reject; they never retry). Unsupported operations reject visibly. There is still no silent embedded fallback on connection failure.

## Validation

[Web client tests](../../../tests/web-client_test.js) prove config selection, factory/protocol parity, embedded shell behavior, fixture-based daemon parity, and fake-fetch daemon mirroring (minting, event application/deduplication, snapshot replacement, cleanup). A headless Chrome check exercised actual embedded rendering/keys, undo/redo, reset, navigation, all level-1 moves, solved progression, and default level/range settings; a follow-up spawned-daemon Chrome check proved daemon-mode rendering of an existing session, apiKey stripping, browser writes landing in the daemon, and daemon-side moves updating the page over SSE, with embedded basics re-verified in the same run. Local script/screenshot receipts are ignored `.work/` artifacts.

## TODOs

- TODO [#B] Obtain the Director's hands-on confirmation that embedded selection and play remain correct
- TODO [#B] Keep daemon connection failures visible without falling back to embedded play
