# Daemon

## Responsibilities

Long-running Deno/Cliffy process managing **one independent [Shell](./shell.js.md) component per session ID**, plus HTTP transport and permanently session-bound client identities. The shell remains unchanged and knows nothing about the daemon or other sessions. [daemon.md](../daemon.md) owns the cross-program protocol.

## Current contract

Launch through the [platform wrappers](../bin/sokoban-daemon.md) or client self-start. Defaults: host `127.0.0.1`, port `4317`. Starts with zero sessions. Requires network and read permissions.

- `GET /health` and `/`: endpoint, daemonId, listening status
- `POST /sessions`: create a shell with `core.init`, load the requested source through the existing adapter, register only after successful loading, and return connection data plus snapshot. Optional body `source: { file, from, to, level }` uses 1-based human numbering, resolved on the daemon relative to its working directory; `file` defaults to `./level-data/levels.sok`, omitted `from` starts at level 1, omitted `to` runs to the last level, and omitted `level` starts at `from`. Non-integer values are `400 invalid-arguments`; out-of-collection ranges or a starting level outside the range are `400 invalid-level-selection`; a missing file is `404 source-not-found`. Failed creation leaves no session or client behind and never silently adjusts values
- `POST /sessions/:id/join`: no key creates another client; `Authorization: Bearer <key>` reuses the existing permanently bound client. Invalid or wrong-session keys return 401 without creating a client
- `GET /sessions/:id`: authenticated snapshot of that shell
- `POST /sessions/:id/commands`: authenticated `{ concurrency, command }` with types `move` (details up/down/left/right), `next`, `prev`, `reset`, `undo`, `redo`. Moves/navigation return actual new shell events plus token (empty slice = informational `no-change`); undo/redo/reset return a full snapshot plus token, since they move or flush the Journal rather than recording events. Unavailable undo/redo (shell `RangeError`) is also informational `no-change`. Unknown types/directions are `400 invalid-arguments`
- `GET /sessions`: minimal administrative summaries without API keys or game state
- `GET /sessions?atom=true`: summaries plus each shell's dereferenced world under `atom`, its concurrency token, and `compact: false`
- `GET /sessions?atom=true&compact=true`: diagnostic projection recursively omitting `levels` collections, with `compact: true`. Does not alter the shell, game snapshots, or recorded events. Not a replayable snapshot. Compaction without atom inspection is rejected
- `POST /sessions/:id/queries`: authenticated `{ query: { type: "status" } }` returns core board facts (`solved`, `worker`, crate/destination counts, `match`) with no concurrency/state; unknown query types are `400 invalid-arguments`. Queries need no concurrency token
- `POST /sessions/:id/disconnect`: authenticated explicit disconnect; invalidates the client's API key (record remains, status `disconnected`), empty 204. Process exit is not disconnect
- `POST /sessions/:id/close` with `{ mode: "soft" | "hard" }` (default soft): authenticated; soft is `409 session-in-use` listing other attached (non-disconnected) clients as `{ clientId, status }` excluding the requester; hard closes regardless. Success removes the session, invalidates every attached key, and returns empty 204. Unknown modes are `400 invalid-arguments`
- `POST /shutdown`: empty 204 followed by graceful server shutdown; all in-memory sessions are lost

HTTP uses `{ error, data }` envelopes with actual HTTP error statuses. Health, admin inspection, and shutdown remain unauthenticated POC controls; do not expose this service to untrusted networks.

## State and command contracts

Normal game snapshots dereference the shell and remove **only top-level `levels`**. All other fields and complete event payloads remain intact. Admin `--atom` is explicitly a diagnostic view: it reveals the plain world, not the shell's private Journal/undo stack.

Concurrency is the first six hexadecimal characters of SHA-256 over `JSON.stringify(world.board ?? null)`. It is board-based, independent of level metadata, client identity, or event history. This short POC token has collision risk; it is not a cryptographic integrity guarantee.

Presence is daemon-stamped: any authenticated activity (snapshot, command, retained join, ping) refreshes `lastActivityAt`; pings also set `lastPingAt`. Status is derived at read time — `disconnected` if explicitly disconnected, else `idle` when the latest activity is over 45s old (`IDLE_MS`), else `connected`. Idle never detaches or reclaims a client. `POST /sessions/:id/ping` is authenticated, body ignored, empty 204 on success.

API-key validation precedes concurrency checks. Missing tokens return 400; stale tokens return 409 with the unchanged current snapshot and token. Compare and move dispatch are synchronous, with no await between them. Successful moves return the actual new shell events and token, not replacement snapshots. No-op moves return informational 200 / `no-change`, with null data.

Requested sources resolve relative to the daemon's working directory. Create/join may declare `{ kind, mode }` with kind `cli|browser` and mode `intermittent|interactive` (defaults `cli`/`intermittent`); other values are `400 invalid-arguments` and create nothing. The declaration is recorded on the new client; retained-key joins keep the identity's original binding. Interactive transport/SSE is still not implemented — the label records the declared model only.

## Validation

[Handler tests](../tests/daemon_test.js), [shell integration tests](../tests/daemon-shell_test.js), and [real-wrapper checks](../tests/check-client-cli.js) prove loading and source selection, retained identity, independent sessions, moves/snapshots/meta commands, stale-key/token rejection, presence/idle transitions (fake clock), kind/mode declaration validation, disconnect/soft+hard close lifecycles, and nonmutating admin atom/compact inspection. Normal cleanup uses admin stop.

A full level-1 wrapper demo verifies the end-to-end game path: create a session, execute all 21 moves from the level's supplied solution using successive concurrency tokens, and confirm both crates occupy destinations. Final admin `inspect --atom --compact` agrees with the game snapshot, retains the complete board and all 21 move records, and omits only level collections. The exploratory script and JSON receipts live in ignored `.work/`; this demo supplements, rather than replaces, the checked-in tests.

## TODOs

- TODO [#A] Add an authenticated SSE stream endpoint for interactive session clients
- TODO [#A] Send a race-safe initial snapshot followed by appended-event or snapshot-fallback frames
- TODO [#A] Mint a distinct browser identity when a valid session key joins with a browser/interactive declaration
- TODO [#A] Allow local cross-origin browser requests including authenticated preflight
- TODO [#C] Add local daemon registration and discovery listing
