# Atomic CLI

Responsibilities, specification, design decisions, validation, and remaining development work for Sokoban's implementation in [sokoban.js](./sokoban.js). The generic pattern and its defining requirements are specified in [[Atomic CLIs]].

## Responsibilities and boundaries

The CLI is a Cliffy-based Deno program. It parses arguments, reads world-state JSON from stdin, invokes the headless component and pure queries, prints results, and reports process errors.
Game rules and queries belong in [Core](../libs/sokoban/core.js.md). Mutable game state, recorded events, and private Journal history belong in [Shell](../libs/sokoban/shell.js.md). File loading belongs in the injected [load adapter](../libs/sokoban/load.js).
The CLI has no GUI and writes no game state to disk. The caller decides how to capture or persist its output.

This CLI retains no world state between invocations: the caller supplies, captures, and keeps the world externally.
This document describes the stateless Atomic CLI implementation. The stateful binding of the same command/query pattern is the daemon-connected client, specified in [daemon.md](../daemon.md) and [client-cli.js.md](./client-cli.js.md); this companion owns only the stateless surface.

## State-piping contract

`init <n>` initializes *and loads*: it reads the source text (from `--level-data <path-or-url>` — a relative path resolving from the working directory — or stdin when no source is given), reduces the optional `--from` / `--to` range and the 1-based starting level, dispatches the shell's internal load (recording the resulting `loaded` event and establishing the selected board, exactly as session creation does statefully), and prints the loaded world. Loading is initialization, not a caller-stepped command: there is no `command load`; the two-step seed-then-load piping it replaced made callers shuttle a not-yet-playable seed whose staged file path silently broke if moved.
Subsequent commands read state JSON from stdin, restore the component, apply the operation, and print its new world state as JSON.

For example, from the repository root:

```sh
deno run --allow-read --allow-net bin/sokoban.js init 1 --level-data ./level-data/boxxle.sok > world.json
deno run --allow-read --allow-net bin/sokoban.js command move up < world.json
```

`move <direction...>` accepts one or more directions. Other ordinary state-changing operations include `reset`, `next`, and `prev`.
The component wraps world state in an atom with an invisible Journal. The CLI prints the plain world obtained through `_.deref`, not the wrapper or Journal history.
Undo/redo are intentionally not exposed by this CLI and are overkill here for now. Each invocation restores a component from the caller-held world; the private Journal that undo/redo move over is not serialized between invocations, and serializing history into the piped world to sustain them would bloat every capture. Stateless history already belongs to the caller: retaining an earlier captured world and re-piping it *is* undo, and keeping both values is branching. This is a holder-capability difference from the stateful binding (whose holder retains its Journal), not a grammar difference — see [[Atomic CLIs]].

## Command/query separation

Control surface, kept visibly separate per [[Atomic CLIs]]: `init`, `command` (alias `c`), and `query` (alias `q`), plus the world-free top-level `legend` and the agent-only `compact` below. This binding exposes no `state` read (the caller already holds the world) and no session-lifecycle operations (the caller holds the world, so there is no held session to address).
Commands change state and return the resulting world, even when an accepted operation makes no change.
Queries return JSON facts, not a replacement world. The current query surface includes `status`, `moves`, `reachable`, `path`, `pushes`, `deadlocks`, and `solve`. The `solve` query replays a cached solution carried in the level data (a `:: Solution:` attribute in the `.sok` source, arriving on the board as `attributes.solution`, or `attributes.solved`) when that replay ends solved — returning `cached: true` with `explored: 0` — and searches otherwise; `--cache-bust` ignores the cache and always searches. Harder levels may need a larger heap and a little longer to search (e.g. `deno run --v8-flags=--max-old-space-size=12288 bin/sokoban.js query solve`), which is what baking a discovered solution into the `.sok` file avoids next time.
Queries inspect the active board through pure core functions, and the preferred shape is shared with the daemon: a query's flags and arguments *partially apply* its pure function, so running it is deref the restored world and call the configured function, which returns JSON facts and nothing else (see `configuredQuery` in [command-line.js](../libs/sokoban/command-line.js), the one shared grammar module). A query may return command descriptions without executing them.
The top-level `legend` query explains source-map tokens. It sits outside `query` deliberately: it is world-free (no piped state needed or read), so grouping it under `query` would force callers to supply a world to ask what `#` means; as a peer of `init` it remains the discoverable first stop the root help points to. `--agent` / `-a` marks agent invocation and exposes the agent-only `compact` command; it does not expose undo/redo. `--agent` is accepted on every invocation as the standard pivot flag (see [[Atomic CLIs]]): here it currently has the one operative effect of revealing `compact`, whose parsed-level payload would otherwise be piped through every subsequent invocation; detection scans the raw argument list before parsing so the command can register conditionally. A binding with no operative agent difference still accepts the flag.

## Output and errors

Successful commands, queries, and initialization print JSON on stdout. The CLI itself performs no persistence.
Missing, empty, or malformed stdin state is rejected rather than treated as a world. Errors are reported on stderr with a nonzero process exit code.
Every failure — parser errors included — reports one JSON diagnostic `{status, code, message}` on stderr, with stdout left clean for results: `400 invalid-arguments` with exit `64` for usage, parser, and recognized validation failures, and `500 internal-error` with exit `70` otherwise. Cliffy runs with thrown errors (its usage-wall/exit-`2` path is off); help is registered non-standalone so `--agent --help` combines at any level, and a help-flagged parse failure resolves to the targeted command's help (`showRequestedHelp` in [command-line.js](../libs/sokoban/command-line.js)) at exit `0`. The diagnostic shape matches the daemon client's envelopes; exit codes remain binding-specific (`64`/`70` here, `0`/`1` there) until a single scheme is chosen deliberately — see [[Atomic CLIs]].
Multi-move errors identify the move index and direction. The CLI produces no successful world output for a failed invocation.

## Design decisions

- Caller-owned persistence keeps the CLI composable with pipes and redirection; the CLI does not make shell redirection safe automatically, so the caller is responsible for avoiding destructive capture patterns (never redirect output onto the same file supplied on stdin, which the shell truncates before the CLI reads it) and deciding when to replace its stored value
- Commands return worlds and queries return facts, preserving command/query separation
- Domain logic is shared with the browser through the core and headless shell rather than duplicated in argument handlers
- Loading is part of `init`, not a command: initialization returns the begun, loaded world (still producing the shell's internal loaded event), replacing both the former separate boot/load sequence and the later seed-then-`command load` piping
- Query configuration is partial application: entered flags/arguments configure the pure core query once, leaving a function awaiting only the dereferenced board; the daemon's queries route runs the identical configured functions over shared grammar parsing, so no query logic is duplicated per binding
- Adapter-boundary notes: commands dispatch through the shell atom; queries run the same shared `configuredQuery` functions the daemon runs, with the Cliffy handler supplying only configuration (flags/arguments) and the dereferenced board as payload — one query implementation, partially applied per binding, no per-CLI solve/cache logic. The one deliberate adapter translation remaining is the blocked multi-move: the shell rejects a plural move whole with `RangeError` (the daemon maps the same signal to its informational no-change envelope), and this CLI catches it so the unchanged whole world returns as a successful no-op command, per the [[Atomic CLIs]] output contract. The `pushes` both-or-neither arity check stays here because it is CLI argument formation, validated before any world is read
- `--agent` is a standard reserved flag, accepted even where it changes nothing today; in this CLI its one operative pivot is revealing `compact`, detected from the raw argument list so the command registers conditionally
- Journal remains internal; undo/redo are browser/headless-shell features rather than state-piping CLI commands
- The stateless and stateful bindings share the domain command/query grammar but not every operation: each surface exposes what its holder can faithfully offer (for example, undo/redo history exists only where the holder retains a Journal)

## Validation

Run `deno task check` from the repository root for the complete source/test/CLI check, or `deno task check-cli-agent` for CLI contract checks alone.
[CLI contract checks](../tests/check-cli-agent.js) run real Deno invocations, inspect help, verify initialization and a selected range, exercise init-loading, compact, move, and query behavior, and confirm undo/redo remain unavailable.
The shared [actuate tests](../tests/actuate_test.js) and [Journal tests](../tests/journal_test.js) verify the component behavior used by the CLI.

## TODOs

- TODO Expand direct CLI command/query coverage beyond the current agent contract checks
