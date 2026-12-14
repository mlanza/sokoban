# Client CLI

## Responsibilities

Intermittent Deno/Cliffy client: one operation, JSON output, then exit. The Cliffy entry/parse/action shell lives here in `bin/client-cli.js`; the reusable operations (launch intent, health, session connect/operate, local daemon start) live in [client-cli-core.js](../libs/sokoban/client-cli-core.js) so daemon-admin shares the health check instead of forking it. No SSE, background ping, or persistent client process in its default mode. The caller retains endpoint, session ID, API key, and concurrency token. [daemon.md](../daemon.md) owns the protocol.

`-i`/`--interactive` is a separate composition path in the same entry point, for humans at a terminal: it delegates to the [TUI](../libs/sokoban/tui.js.md) shell over the shared interactive client (the same client contract and commands as the browser, configured with a `cli/interactive` identity). The intermittent path above is unchanged and the two paths share no operation logic; interactive flags cannot combine with intermittent operation flags, and `-i` requires a TTY (with `--agent`, use the intermittent operations instead). Journey: `-i` was a deferred backlog item while the browser interactive client was built first; once that client proved host-generic, the TUI became a second host for it rather than a second implementation.

## API transformation (specced, not yet implemented)

The flag-driver intermittent surface (`--move`, `--next`, `--reset`, `--snapshot`, `--status`, `--disconnect`, `--ping`, `--close`) is the wrong implementation decision and is being replaced, not extended. It promoted domain verbs into CLI options, so the API's shape carried domain concepts instead of treating domain actions as command data. Mirroring the [Atomic CLI](../atomic-cli.md) approach, domain actions here are primarily data: a single quoted command-line string handed to the daemon, using the same grammar a user types in interactive mode.

Governing principles:

- Commands mutate and queries do not; that is the divide. `undo` and `redo` are commands because they mutate world state, and meta-level commands because they operate on the Journal abstraction rather than the event stack
- Flags are modifiers or tagalongs on an action, never the driver of the main action (`--help` is just a flag, in this sense as in every sense)
- Domain operations travel as the single string argument of the `command` or `query` subcommand; operational commands (`session`, `disconnect`, `ping`, `close`, `state`, TUI-local `quit`/`help`) live apart from the domain model and are not shoved into those strings
- Cliffy subcommands earn their own spot, and the verb plus its immediate parameters are promoted to first-order position: the subcommand leads the invocation and its options follow it. Global options parse on either side of the subcommand in Cliffy, but the documented canonical form is verb-first, e.g. `client-cli command "move up" --agent --session-id <id> --api-key <key> --concurrency <tok>`

Resolved intermittent model, fixing only what exists today:

- Exactly one of `command "<string>"` or `query "<string>"` per invocation; they never mix, and the string argument never collects multiple values in this transformation
- Canonical strings only, identical to interactive typing: `move <direction…>`, `next`, `prev`, `reset`, `undo`, `redo` as commands; no bare direction (`up` alone is not a command)
- `move up right` is one command externally: the client sends `{"type": "move", "details": {"directions": ["up", "right"]}}`, always plural even for a single direction. Anything off — an invalid direction or a blocked step anywhere in the list — rejects the whole command with nothing applied; this is not hard because a swap against the atom can be composed, making the command transactional. The realized `moved` event mirrors the command, carrying the same directions array as a single event, so one `undo` steps back the whole command. The response returns that event plus the final concurrency token
- Per-operation output shapes are preserved: moves/navigation return events plus token, `reset`/`undo`/`redo` return state plus token, no-change and stale-token envelopes behave as today
- Malformed domain strings are rejected at the daemon for now: the daemon owns domain validation, the client is not yet validating its own commands, and the `command` string argument supplies raw data. Client-surface misuse (invoking both `command` and `query`) is rejected by the client before any request
- Operational subcommands lead the invocation and are never placed downstream of other arguments. `--session-id` is explicit on every command that requires it, just like `--api-key` — never positional, and there is no `--session` flag. `session` is the single connection subcommand: without `--session-id` it creates and loads a new session (former `--new`, source modifiers unchanged), and with `--session-id` it joins an existing session bare (minting a new identity, or reusing the retained one when `--api-key` is supplied). `disconnect`, `ping`, and `close` are operational subcommands taking `--session-id` (and `--api-key`), with `close` defaulting to `--soft` and `--hard` as the modifier
- Reading state is a meta-level operation named `state` — generic across domains, unlike the Sokoban-flavored `snapshot` — and it is not a query: no `query "state"` spelling exists for it
- `-i` follows the Cliffy normal: register it as a global option like `--agent`, accepted before or after the subcommand, so placement never has to be fought over
- Old operation flags die outright; there is no compatibility shim in either mode. Interactive spelled-out legacy forms (bare direction, `--move up` typing) die with them, leaving one canonical grammar for both hosts

Anticipated but **not** in the initial transformation — backlog TODOs below, to be delivered only on the Director's say-so:

- Fuller atomic query parity behind `query`, including `solve`, which returns the move sequence from the current position that solves the level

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
- TODO Replace intermittent operation flags with exactly one command or query subcommand carrying a single string argument and remove the old flags
- TODO Make session the single connection subcommand, creating a loaded session without --session-id and joining bare with it, keeping source modifiers and output shapes
- TODO Put the verb and its immediate string argument first on command/query with --session-id explicit like --api-key on every command that requires it
- TODO Send move details as an always-plural directions array from client and daemon
- TODO Reject a move whole when any direction is invalid or blocked, composing the directions as one transactional swap that realizes a single moved event with the directions array
- TODO Convert disconnect/ping/close to leading operational subcommands taking explicit --session-id and --api-key, with close defaulting to --soft
- TODO Convert the snapshot flag to the meta-level state operation outside query
- TODO Register -i as a global Cliffy option alongside --agent so its placement follows Cliffy global-option behavior
- TODO Align interactive typed grammar to canonical move <direction…> and drop bare-direction and flag spellings
- TODO Update client CLI tests, wrapper checks, and demo tooling from operation flags to command and query strings
- TODO [#C] Add atomic-parity queries behind query (moves, reachable, path, pushes, deadlocks, solve with inner flags) only on the Director's say-so
