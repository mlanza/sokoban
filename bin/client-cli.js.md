# Client CLI

## Responsibilities

Intermittent Deno/Cliffy client: one operation, JSON output, then exit. The Cliffy entry/parse/action shell lives here in `bin/client-cli.js`; the reusable operations (launch intent, health, session connect/operate, local daemon start) live in [client-cli-core.js](../libs/sokoban/client-cli-core.js) so daemon-admin shares the health check instead of forking it. No SSE, background ping, or persistent client process in its default mode. The caller retains endpoint, session ID, API key, and concurrency token. [daemon.md](../daemon.md) owns the protocol.

`-i`/`--interactive` is a separate composition path in the same entry point, for humans at a terminal: it delegates to the [TUI](../libs/sokoban/tui.js.md) shell over the shared interactive client (the same client contract and commands as the browser, configured with a `cli/interactive` identity). The intermittent path above is unchanged and the two paths share no operation logic; interactive flags cannot combine with intermittent operation flags, and `-i` requires a TTY (with `--agent`, use the intermittent operations instead). Journey: `-i` was a deferred backlog item while the browser interactive client was built first; once that client proved host-generic, the TUI became a second host for it rather than a second implementation.

## Current contract

Launch through [bin/client-cli](../bin/client-cli.md) or its Windows sibling. Require exactly one of `--new` and `--session <id>`.

- `--new`: daemon creates and loads an independent shell; stdout contains endpoint, daemonId, sessionId, clientId, apiKey, kind, mode, state, and concurrency. With `--new` only, `--file <path>`, `--from <n>`, `--to <n>`, and `--level <n>` (1-based) choose the daemon-resolved source window and starting level; omitted values default daemon-side (file `./level-data/boxxle.sok`, whole file, first level of the range). Source choices with `--session` are rejected before any request
- `--session <id>` without a key: attach a new intermittent CLI identity
- `--session <id> --api-key <key>`: reuse the same retained identity; invalid keys never create a replacement client
- Add `--snapshot`: authenticated shell snapshot and concurrency token
- Add `--status`: board status facts via the queries route; no concurrency token required or returned
- Add a command with `--concurrency <token>`: `--move up|down|left|right`, `--next`, `--prev`, `--reset`, `--undo`, `--redo`. Moves/navigation return shell events and new token; undo/redo/reset return state and token; boundary or unavailable-history operations return the informational `no-change` diagnostic on stderr with empty stdout and exit 0

Snapshot/commands require session and API key and are mutually exclusive (exactly one operation flag). `--disconnect` invalidates the retained key; `--close soft|hard` ends the session (soft fails while other clients remain attached). Both are silent on success (HTTP 204): empty streams, exit 0. Process exit alone never disconnects. `--ping` refreshes daemon-stamped presence (204, silent); between invocations the retained identity simply goes idle at the daemon. Credentials travel in `Authorization: Bearer <key>`. A stale command fails without mutation; its compensating state/token go to stdout and the error object goes to stderr. No-op moves emit informational JSON stderr, empty stdout, and exit 0. Session/operation failures emit JSON diagnostics and exit 1; Cliffy parser errors remain a normalization TODO.

Game snapshots remove only top-level levels; recorded loaded-event payloads remain complete. `--atom` and `--compact` belong to daemon-admin, not the game CLI.

Without `--daemon`, probe local host/port, reuse a compatible daemon, or self-start when unreachable. Explicit endpoints currently require an existing daemon. Startup readiness retries for up to five seconds. A health probe is startup plumbing, not the user-visible game operation.

The daemon survives client exit. The spawned child is unreferenced with null output streams; inherited pipes would otherwise hold collectors open. Script URLs use `fileURLToPath`. The daemon receives network and read permissions. Source loading resolves the requested file relative to the daemon's cwd (default `./level-data/boxxle.sok`).

- `-i`/`--interactive`: attach `--new` (creating the session first, source choices allowed) or `--session <id> --api-key <key>` (required) to the [TUI](../libs/sokoban/tui.js.md). The TUI mints a distinct `cli/interactive` identity authorized by the supplied key, renders the standard view stack (stats above the ASCII-legend board on the left, a right-docked event list showing the most recent events that fit with a displayed/total count) above a pinned entry line, redraws whole frames on state change (no animation), and is command-driven by default — typed commands (`move <direction>`, `next`, `prev`, `reset`, `undo`, `redo`, `quit`; intermittent spellings like `--move up` accepted) issue exactly the commands the intermittent CLI and browser issue. `--kbd` additionally enables keypress driving: arrow-key moves as keys are pressed, Ctrl-Z undo, and Ctrl-Y/Ctrl-Shift-Z redo; without it those keys are ignored and all game actions are typed commands Exit disconnects its minted identity. Intermittent operation flags are rejected alongside `-i`, and `--kbd` without `-i` is rejected

All CLIs support `--agent --help` without starting a server. Default client identities are intermittent CLI clients; `-i` identities are interactive.

## Validation

[Unit tests](../tests/client-cli_test.js) exercise intent (including interactive intent), injected transport, and operation selection. [Wrapper checks](../tests/check-client-cli.js) prove cold startup, retained identity, two independent shells, successive moves/snapshots, rejection behavior, admin views, and cleanup. [TUI tests](../tests/tui_test.js) cover the interactive shell and shared-client `cli/interactive` minting; a spawned-daemon smoke with injected keys proved the real TUI path end to end.

## TODOs

- TODO Normalize Cliffy parser errors and incompatible-service classifications
- TODO Define self-start behavior for explicit local endpoints
