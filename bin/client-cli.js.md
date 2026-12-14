# Client CLI

## Responsibilities

Intermittent Deno/Cliffy client: one operation, JSON output, then exit. The Cliffy entry/parse/action shell lives here in `bin/client-cli.js`; the reusable operations (launch intent, health, session connect/operate, local daemon start) live in [client-cli-core.js](../libs/sokoban/client-cli-core.js) so daemon-admin shares the health check instead of forking it. No SSE, background ping, or persistent client process in its default mode. The caller retains endpoint, session ID, API key, and concurrency token. [daemon.md](../daemon.md) owns the protocol.

`-i`/`--interactive` is a separate composition path in the same entry point, for humans at a terminal: it delegates to the [TUI](../libs/sokoban/tui.js.md) shell over the shared interactive client (the same client contract and commands as the browser, configured with a `cli/interactive` identity). The intermittent path above is unchanged and the two paths share no operation logic; interactive mode cannot combine with intermittent subcommands, and `-i` requires a TTY (with `--agent`, use the intermittent subcommands instead). Journey: `-i` was a deferred backlog item while the browser interactive client was built first; once that client proved host-generic, the TUI became a second host for it rather than a second implementation.

## Command/query model

The former flag-driver intermittent surface (`--move`, `--next`, `--reset`, `--snapshot`, `--status`, `--disconnect`, `--ping`, `--close`) was the wrong implementation decision and has been replaced, not extended. It promoted domain verbs into CLI options, so the API's shape carried domain concepts instead of treating domain actions as command data. Mirroring the [Atomic CLI](../atomic-cli.md) approach, domain actions here are primarily data: a single quoted command-line string handed to the daemon, using the same grammar a user types in interactive mode.

Governing principles:

- Commands mutate and queries do not; that is the divide. `undo` and `redo` are commands because they mutate world state, and meta-level commands because they operate on the Journal abstraction rather than the event stack
- Flags are modifiers or tagalongs on an action, never the driver of the main action (`--help` is just a flag, in this sense as in every sense)
- Domain operations travel as the single string argument of the `command` or `query` subcommand; operational commands (`session`, `disconnect`, `ping`, `close`, `state`, TUI-local `quit`/`help`) live apart from the domain model and are not shoved into those strings
- Cliffy subcommands earn their own spot, and the verb plus its immediate parameters are promoted to first-order position: the subcommand leads the invocation and its options follow it. Global options parse on either side of the subcommand in Cliffy, but the documented canonical form is verb-first, e.g. `client-cli command "move up" --agent --session-id <id> --api-key <key> --concurrency <tok>`

Intermittent model:

- Exactly one of `command "<string>"` (alias `c`) or `query "<string>"` (alias `q`) per invocation, as in the Atomic CLI; they never mix, and the string argument never collects multiple values in this transformation
- Canonical strings only, identical to interactive typing: `move <direction…>`, `next`, `prev`, `reset`, `undo`, `redo` as commands; no bare direction (`up` alone is not a command)
- `move up right` is one command externally: the client sends `{"type": "move", "details": {"directions": ["up", "right"]}}`, always plural even for a single direction. Anything off — an invalid direction or a blocked step anywhere in the list — rejects the whole command with nothing applied; this is not hard because a swap against the atom can be composed, making the command transactional. The realized `moved` event mirrors the command, carrying the same directions array as a single event, so one `undo` steps back the whole command. The response returns that event plus the final concurrency token
- Per-operation output shapes are preserved: moves/navigation return events plus token, `reset`/`undo`/`redo` return state plus token, no-change and stale-token envelopes behave as today
- Malformed domain strings are rejected at the daemon for now: the daemon owns domain validation, the client is not yet validating its own commands, and the `command` string argument supplies raw data. Client-surface misuse (invoking both `command` and `query`) is rejected by the client before any request
- Operational subcommands lead the invocation and are never placed downstream of other arguments. `--session-id` is explicit on every command that requires it, just like `--api-key` — never positional, and there is no `--session` flag. `session` is the single connection subcommand: without `--session-id` it creates and loads a new session (former `--new`, source modifiers unchanged), and with `--session-id` it joins an existing session bare (minting a new identity, or reusing the retained one when `--api-key` is supplied). `disconnect`, `ping`, and `close` are operational subcommands taking `--session-id` (and `--api-key`), with `close` defaulting to `--soft` and `--hard` as the modifier
- Reading state is a meta-level operation named `state` — generic across domains, unlike the Sokoban-flavored `snapshot` — and it is not a query: no `query "state"` spelling exists for it
- `-i` follows the Cliffy normal: register it as a global option like `--agent`, accepted before or after the subcommand, so placement never has to be fought over
- Old operation flags die outright; there is no compatibility shim in either mode. Interactive spelled-out legacy forms (bare direction, `--move up` typing) die with them, leaving one canonical grammar for both hosts

Query parity is delivered: `query` accepts the full domain query grammar — `status`, `moves` (with `--info`/`--illegal`), `reachable`, `path <x> <y>`, `pushes [x y]`, `deadlocks`, `solve [--cache-bust]` — parsed and validated by the daemon through the one shared canonical parser ([command-line.js](../libs/sokoban/command-line.js)) that the TUI entry line also uses, so an entered line means the same thing in every host (case-insensitively). Query flags/arguments *partially apply* the pure core query at the holder: configuration is entered with the string, and running the query is deref the session board plus that configured function returning JSON facts — deliberately deref-and-a-function, with no adapter logic in between beyond parsing and configuration.

`--agent` is a standard flag this CLI accepts even though it currently changes nothing operative: the intermittent path always emits one JSON result with no prompts or retries, agent or not. That is the design, not vestige — `--agent` is the reserved pivot (see [Atomic CLI](../atomic-cli.md)) where a binding may later diverge for agents without disturbing the grammar or result contract, and removing it now would be a breaking change later. The flag is parsed and ignored; its acceptance is the contract.

## Current contract

Launch through [bin/client-cli](../bin/client-cli.md) or its Windows sibling. The subcommand leads; `--session-id`/`--api-key` address operations explicitly.

- `session`: without `--session-id`, the daemon creates and loads an independent shell; stdout contains endpoint, daemonId, sessionId, clientId, apiKey, kind, mode, state, and concurrency. `--file <path>`, `--from <n>`, `--to <n>`, and `--level <n>` (1-based) choose the daemon-resolved source window and starting level for a created session; omitted values default daemon-side (file `./level-data/boxxle.sok`, whole file, first level of the range). Source choices with `--session-id` are rejected before any request
- `session --session-id <id>`: attach a new intermittent CLI identity; adding `--api-key <key>` reuses the same retained identity; invalid keys never create a replacement client
- `command "<string>" --concurrency <token>` (alias `c`): dispatch one raw domain command string (`move <direction...>`, `next`, `prev`, `reset`, `undo`, `redo`), parsed and validated by the daemon. Moves/navigation return shell events and new token; undo/redo/reset return state and token; boundary or unavailable-history operations return the informational `no-change` diagnostic on stderr with empty stdout and exit 0
- `query "<question>"` (alias `q`): domain query facts via the queries route — `status`, `moves [--info] [--illegal]`, `reachable`, `path <x> <y>`, `pushes [x y]`, `deadlocks`, `solve [--cache-bust]` — parsed/validated by the daemon from the one shared grammar; no concurrency token required or returned, and a query never mutates
- `state`: meta-level authenticated shell snapshot and concurrency token (see the model above)

Operations require `--session-id` and `--api-key`, and exactly one subcommand runs per invocation. `disconnect --session-id <id>` invalidates the retained key; `close --session-id <id>` ends the session (soft by default, failing while other clients remain attached; `--hard` overrides); both are silent on success (HTTP 204): empty streams, exit 0. Process exit alone never disconnects. `ping --session-id <id>` refreshes daemon-stamped presence (204, silent); between invocations the retained identity simply goes idle at the daemon. Credentials travel in `Authorization: Bearer <key>`. A stale command fails without mutation; its compensating state/token go to stdout and the error object goes to stderr. No-change commands emit informational JSON stderr, empty stdout, and exit 0. Session/operation failures emit JSON diagnostics and exit 1; Cliffy parser errors remain a normalization TODO.

Game snapshots remove only top-level levels; recorded loaded-event payloads remain complete. `--atom` and `--compact` belong to daemon-admin, not the game CLI.

Without `--endpoint`, probe local host/port, reuse a compatible daemon, or self-start when unreachable. Explicit endpoints currently require an existing daemon. Startup readiness retries for up to five seconds. A health probe is startup plumbing, not the user-visible game operation.

The daemon survives client exit. The spawned child is unreferenced with null output streams; inherited pipes would otherwise hold collectors open. Script URLs use `fileURLToPath`. The daemon receives network and read permissions. Source loading resolves the requested file relative to the daemon's cwd (default `./level-data/boxxle.sok`).

- `-i`/`--interactive` (a global option, accepted on either side of the subcommand): run `session` interactively — creating the session first (source choices allowed) or joining `--session-id <id> --api-key <key>` (required) — attached to the [TUI](../libs/sokoban/tui.js.md). The TUI mints a distinct `cli/interactive` identity authorized by the supplied key, renders the standard view stack (stats above the ASCII-legend board on the left, a right-docked event list showing the most recent events that fit with a displayed/total count) above a pinned entry line, redraws whole frames on state change (no animation), and is command-driven by default — typed commands (`move <direction...>`, `next`, `prev`, `reset`, `undo`, `redo`, `quit`) issue exactly the commands the intermittent CLI and browser issue. `--kbd` additionally enables keypress driving: arrow-key moves as keys are pressed, Ctrl-Z undo, and Ctrl-Y/Ctrl-Shift-Z redo; without it those keys are ignored and all game actions are typed commands Exit disconnects its minted identity. Intermittent subcommands are rejected alongside `-i`, and `--kbd` without `-i` is rejected

All CLIs support `--agent --help` without starting a server. Default client identities are intermittent CLI clients; `-i` identities are interactive.

## Recorded surface concerns

Accepted current shape, kept visible here so the TODO list below can stay light:

- **Session create/join is flag-presence-driven** (`--session-id` absent creates, present joins; `--api-key` present reuses the retained identity, absent mints a new one). Sanctioned by the Atomic CLI tree, but it is the least task-like verb on this surface: one subcommand whose mode flips on flag presence, including silently minting a fresh identity on a bare join. Permission to do better (e.g. an explicit mode verb) is a Director call, not a refactor to drift into.
- **`--file` resolves on the daemon**, relative to its working directory — the holder resolves source paths, so a client-local relative path can misresolve across machines/directories. Documented in help; surprising in practice. Sending source *text* instead of a path is the alternative, deferred.
- **Self-start asymmetry:** without `--endpoint` the client reuses or spawns a local daemon on `--host/--port`; with an explicit `--endpoint` it never spawns, even for a local URL. The TODO below owns defining the explicit-endpoint behaviour.
- **`-i`/`--interactive` and `--kbd` are global options**, so they show in every subcommand's help and are rejected at runtime when combined with intermittent operations (`rejectIntermittentConflict`), rather than being structurally session-only. The placement freedom (either side of the verb) is why they are global; the runtime guards are the accepted cost. `interactiveIntentOf`'s extra checks on `options.command/query/kind` never fire through Cliffy (those fields are not how subcommands arrive) and are retained only as belt-and-braces — the effective guards are in `runOperation`/`runSession` and the launch-intent validation.
- **Failure shape:** domain, transport, and Cliffy *parser* failures alike emit the one JSON diagnostic (`{status, code, message}`; parser failures are `400 invalid-arguments`) on stderr with exit `1`, stdout clean. Help is registered non-standalone so `--agent --help` combines at any level, and a help-flagged parse failure (e.g. `query --help`, whose required argument is absent) resolves to the targeted command's help at exit `0` via `showRequestedHelp` in [command-line.js](../libs/sokoban/command-line.js) rather than an error. Explicit `--help` remains the only human-text path.
- **Discoverability trade-off of entry-as-data:** because the domain grammar travels as one opaque string, this CLI cannot offer per-query help or completion the way the stateless subcommand path can; `--help` examples carry that burden. This is the accepted price of one grammar across hosts.

## Validation

[Unit tests](../tests/client-cli_test.js) exercise intent (including interactive intent), injected transport, and operation selection. [command-line tests](../tests/command-line_test.js) pin the shared grammar and query configuration, and the [daemon tests](../tests/daemon_test.js) prove every query string through the queries route including `--cache-bust` and holder-side rejection. [Wrapper checks](../tests/check-client-cli.js) prove cold startup, retained identity, two independent shells, successive moves/snapshots, rejection behavior, admin views, and cleanup. [TUI tests](../tests/tui_test.js) cover the interactive shell and shared-client `cli/interactive` minting; a spawned-daemon smoke with injected keys proved the real TUI path end to end.

## TODOs

- TODO Normalize incompatible-service classifications into the shared diagnostic statuses
- TODO Define self-start behavior for explicit local endpoints
- TODO Reconsider `-i`/`--kbd` as session-local options (see Recorded surface concerns)
