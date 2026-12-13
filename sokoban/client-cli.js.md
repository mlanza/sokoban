# Client CLI

## Responsibilities

Intermittent Deno/Cliffy client: one operation, JSON output, then exit. No SSE, background ping, or persistent client process. The caller retains endpoint, session ID, API key, and concurrency token. [daemon.md](../daemon.md) owns the protocol.

## Current contract

Launch through [bin/client-cli](../bin/client-cli.md) or its Windows sibling. Require exactly one of `--new` and `--session <id>`.

- `--new`: daemon creates and loads an independent shell; stdout contains endpoint, daemonId, sessionId, clientId, apiKey, kind, mode, state, and concurrency. With `--new` only, `--file <path>`, `--from <n>`, `--to <n>`, and `--level <n>` (1-based) choose the daemon-resolved source window and starting level; omitted values default daemon-side (file `./level-data/levels.sok`, whole file, first level of the range). Source choices with `--session` are rejected before any request
- `--session <id>` without a key: attach a new intermittent CLI identity
- `--session <id> --api-key <key>`: reuse the same retained identity; invalid keys never create a replacement client
- Add `--snapshot`: authenticated shell snapshot and concurrency token
- Add `--status`: board status facts via the queries route; no concurrency token required or returned
- Add a command with `--concurrency <token>`: `--move up|down|left|right`, `--next`, `--prev`, `--reset`, `--undo`, `--redo`. Moves/navigation return shell events and new token; undo/redo/reset return state and token; boundary or unavailable-history operations return the informational `no-change` diagnostic on stderr with empty stdout and exit 0

Snapshot/commands require session and API key and are mutually exclusive (exactly one operation flag). `--disconnect` invalidates the retained key; `--close soft|hard` ends the session (soft fails while other clients remain attached). Both are silent on success (HTTP 204): empty streams, exit 0. Process exit alone never disconnects. `--ping` refreshes daemon-stamped presence (204, silent); between invocations the retained identity simply goes idle at the daemon. Credentials travel in `Authorization: Bearer <key>`. A stale command fails without mutation; its compensating state/token go to stdout and the error object goes to stderr. No-op moves emit informational JSON stderr, empty stdout, and exit 0. Session/operation failures emit JSON diagnostics and exit 1; Cliffy parser errors remain a normalization TODO.

Game snapshots remove only top-level levels; recorded loaded-event payloads remain complete. `--atom` and `--compact` belong to daemon-admin, not the game CLI.

Without `--daemon`, probe local host/port, reuse a compatible daemon, or self-start when unreachable. Explicit endpoints currently require an existing daemon. Startup readiness retries for up to five seconds. A health probe is startup plumbing, not the user-visible game operation.

The daemon survives client exit. The spawned child is unreferenced with null output streams; inherited pipes would otherwise hold collectors open. Script URLs use `fileURLToPath`. The daemon receives network and read permissions. Source loading resolves the requested file relative to the daemon's cwd (default `./level-data/levels.sok`).

All CLIs support `--agent --help` without starting a server. Client identities are intermittent CLI clients; interactive mode remains deferred.

## Validation

[Unit tests](../tests/client-cli_test.js) exercise intent and injected transport. [Wrapper checks](../tests/check-client-cli.js) prove cold startup, retained identity, two independent shells, successive moves/snapshots, rejection behavior, admin views, and cleanup.

## TODOs

- TODO [#C] Wire `-i` interactive mode to the [TUI](./tui.js.md) shell as a separate composition path
- TODO Normalize Cliffy parser errors and incompatible-service classifications
- TODO Define self-start behavior for explicit local endpoints
