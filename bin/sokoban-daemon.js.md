# Daemon

## Level-data configuration

The daemon uses `--level-data <path>` for an existing directory or `.sok` file. Relative paths resolve from the daemon's working directory. A directory defaults to `boxxle.sok`; a file overrides that default with its stem and uses its parent as the collection directory. Client `--level-data <name>` selects a collection such as `boxxle`; the daemon appends `.sok`. Client paths, extensions, URLs, and traversal are rejected. An omitted client choice uses the daemon default; missing collections never silently fall back. Selection belongs to session creation, not joining or operating an existing session.

[Level-data lookup](../libs/sokoban/level-data.js) owns configuration and name resolution; [tests](../tests/level-data_test.js) cover directory/file defaults, sibling lookup, and invalid input. Startup validates that the configured default is readable. This is not a sandbox against filesystem symlinks or a substitute for authentication.

`GET /level-data` returns a sorted array of collection names under the usual `{ error, data }` envelope, without paths or `.sok`. It includes regular `.sok` files with valid collection stems, does not recurse, and requires no session. `client-cli query level-data` exposes this discovery read. Selection failures leave no session behind, and source choices on join are rejected.

## Responsibilities

Long-running Deno/Cliffy process managing **one independent [Shell](../libs/sokoban/shell.js.md) component per session ID**, plus HTTP transport and permanently session-bound client identities. The shell remains unchanged and knows nothing about the daemon or other sessions. [daemon.md](../daemon.md) owns the cross-program protocol. The daemon is the stateful holder in [[Atomic CLIs]] — compare-and-dispatch against the concurrency token is the holder-side enforcement that pattern requires.

## Current contract

[Address-option tests](../tests/daemon-admin_test.js) cover bind parsing, IPv6, defaults, and rejection of conflicting or malformed listen options.

Bind with `--listen host:port` (IPv6: `[host]:port`) or separate `--host` and `--port` flags. Do not combine these forms. Defaults are `127.0.0.1:4317`; the listen address is not a URL and does not enable TLS. Clients and admin commands use `--endpoint http://host:port` for their destination URL.

Launch through the [platform wrappers](../bin/sokoban-daemon.md) or client self-start. Defaults: host `127.0.0.1`, port `4317`. Starts with zero sessions. Requires network and read permissions.

- `GET /health` and `/`: endpoint, daemonId, listening status
- `POST /sessions`: create a shell with `core.init`, load the requested source through the existing adapter, register only after successful loading, and return connection data plus snapshot. Optional body `source: { file, from, to, level }` uses 1-based human numbering, resolved on the daemon relative to its working directory; `file` defaults to `./level-data/boxxle.sok`, omitted `from` starts at level 1, omitted `to` runs to the last level, and omitted `level` starts at `from`. Non-integer values are `400 invalid-arguments`; out-of-collection ranges or a starting level outside the range are `400 invalid-level-selection`; a missing file is `404 source-not-found`. Failed creation leaves no session or client behind and never silently adjusts values
- `POST /sessions/:id/join`: no key creates another client; `Authorization: Bearer <key>` with no kind/mode declaration reuses the existing permanently bound client; the same valid key with a `{ kind, mode }` declaration mints a new distinct declared identity authorized by that key (used for browser attachment). Invalid or wrong-session keys return 401 without creating a client
- `GET /sessions/:id`: authenticated snapshot of that shell
- `GET /sessions/:id/stream`: authenticated SSE stream for interactive clients. First frame is `{ kind: "snapshot", sessionId, state, concurrency }` (normal snapshot projection); appended shell records follow as `{ kind: "event", sessionId, event, seq, concurrency }`, where `seq` is the record's index in the session's event list (mirrors dedupe echoes by seq); history operations that do not append records (undo/redo/reset) send a fresh snapshot frame instead. Snapshot capture and subscription happen with no await between them, so no dispatch can slip between them. Authentication uses the `Authorization: Bearer <key>` header, so browsers consume the stream with fetch rather than EventSource
- `POST /sessions/:id/commands`: authenticated `{ concurrency, command }` with types `move` (details up/down/left/right), `next`, `prev`, `reset`, `undo`, `redo`. Moves/navigation return actual new shell events plus token (empty slice = informational `no-change`); undo/redo/reset return a full snapshot plus token, since they move or flush the Journal rather than recording events. Unavailable undo/redo (shell `RangeError`) is also informational `no-change`. Unknown types/directions are `400 invalid-arguments`
- `GET /sessions`: minimal administrative summaries without API keys or game state
- `GET /sessions?atom=true`: summaries plus each shell's dereferenced world under `atom`, its concurrency token, and `compact: false`
- `GET /sessions?atom=true&compact=true`: diagnostic projection recursively omitting `levels` collections, with `compact: true`. Does not alter the shell, game snapshots, or recorded events. Not a replayable snapshot. Compaction without atom inspection is rejected
- `POST /sessions/:id/queries`: authenticated `{ query }` — a raw grammar string (`status`, `moves [--info] [--illegal]`, `reachable`, `path <x> <y>`, `pushes [x y]`, `deadlocks`, `solve [--cache-bust]`) or the equivalent structured object — returns the configured pure core query's JSON facts over the dereferenced board (configuration partially applies the function; answering is deref + that function), with no concurrency/state and no mutation; unknown or malformed queries are `400 invalid-arguments` from the holder's shared parser (`libs/sokoban/command-line.js`). Queries need no concurrency token
- `POST /sessions/:id/disconnect`: authenticated explicit disconnect; invalidates the client's API key (record remains, status `disconnected`), empty 204. Process exit is not disconnect
- `POST /sessions/:id/close` with `{ mode: "soft" | "hard" }` (default soft): authenticated; soft is `409 session-in-use` listing other attached (non-disconnected) clients as `{ clientId, status }` excluding the requester; hard closes regardless. Success removes the session, invalidates every attached key, and returns empty 204. Unknown modes are `400 invalid-arguments`
- `POST /shutdown`: empty 204 followed by graceful server shutdown; all in-memory sessions are lost

HTTP uses `{ error, data }` envelopes with actual HTTP error statuses. All responses carry permissive CORS headers (`Access-Control-Allow-Origin: *`, methods GET/POST/OPTIONS, headers authorization/content-type) and `OPTIONS` preflight returns empty 204, so the local browser page on another loopback port can attach. These are local POC controls, not a security boundary; do not expose this service to untrusted networks.

## State and command contracts

Normal game snapshots dereference the shell and remove **only top-level `levels`**. All other fields and complete event payloads remain intact. Admin `--atom` is explicitly a diagnostic view: it reveals the plain world, not the shell's private Journal/undo stack.

Concurrency is the first six hexadecimal characters of SHA-256 over `JSON.stringify(world.board ?? null)`. It is board-based, independent of level metadata, client identity, or event history. This short POC token has collision risk; it is not a cryptographic integrity guarantee.

Presence is daemon-stamped: any authenticated activity (snapshot, command, retained join, ping) refreshes `lastActivityAt`; pings also set `lastPingAt`. Status is derived at read time — `disconnected` if explicitly disconnected, else `idle` when the latest activity is over 45s old (`IDLE_MS`), else `connected`. Idle never detaches or reclaims a client. `POST /sessions/:id/ping` is authenticated, body ignored, empty 204 on success.

API-key validation precedes concurrency checks. Missing tokens return 400; stale tokens return 409 with the unchanged current snapshot and token. Compare and move dispatch are synchronous, with no await between them. Successful moves return the actual new shell events and token, not replacement snapshots. No-op moves return informational 200 / `no-change`, with null data.

Requested sources resolve relative to the daemon's working directory. Create/join may declare `{ kind, mode }` with kind `cli|browser` and mode `intermittent|interactive` (defaults `cli`/`intermittent`); other values are `400 invalid-arguments` and create nothing. On an unauthenticated join the declaration labels the new client; on a key-authorized declared join it mints a new distinct identity; key-only joins retain the existing binding.

## Validation

[Handler tests](../tests/daemon_test.js), [shell integration tests](../tests/daemon-shell_test.js), and [real-wrapper checks](../tests/check-client-cli.js) prove loading and source selection, retained identity, independent sessions, moves/snapshots/meta commands, stale-key/token rejection, presence/idle transitions (fake clock), kind/mode declaration validation, browser identity minting, CORS preflight, SSE snapshot/event/fallback frames, disconnect/soft+hard close lifecycles, and nonmutating admin atom/compact inspection. A real spawned-daemon smoke over HTTP verified minting, preflight, the initial snapshot frame, and a live event frame after a move; the wrapper CLI check additionally attaches the real browser adapter to a live session and proves CLI-to-browser SSE updates and browser-to-daemon writes with a second session unchanged. Normal cleanup uses admin stop.

A full level-1 wrapper demo verifies the end-to-end game path: create a session, execute all 21 moves from the level's supplied solution using successive concurrency tokens, and confirm both crates occupy destinations. Final admin `inspect --atom --compact` agrees with the game snapshot, retains the complete board and all 21 move records, and omits only level collections. The exploratory script and JSON receipts live in ignored `.work/`; this demo supplements, rather than replaces, the checked-in tests.

## TODOs

- TODO [#C] Add local daemon registration and discovery listing
