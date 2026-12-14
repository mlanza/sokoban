# Atomic CLI

Responsibilities, specification, design decisions, validation, and remaining development work for Sokoban's implementation in [sokoban.js](./sokoban.js). The generic pattern and its defining requirements are documented in [Atomic CLI](../atomic-cli.md).

## Responsibilities and boundaries

The CLI is a Cliffy-based Deno program. It parses arguments, reads world-state JSON from stdin, invokes the headless component and pure queries, prints results, and reports process errors.
Game rules and queries belong in [Core](../libs/sokoban/core.js.md). Mutable game state, recorded events, and private Journal history belong in [Shell](../libs/sokoban/shell.js.md). File loading belongs in the injected [load adapter](../libs/sokoban/load.js).
The CLI has no GUI and writes no game state to disk. The caller decides how to capture or persist its output.

This CLI retains no world state between invocations: the caller supplies, captures, and keeps the world externally.
This document describes the stateless Atomic CLI implementation. The stateful binding of the same command/query pattern is the daemon-connected client, specified in [daemon.md](../daemon.md) and [client-cli.js.md](./client-cli.js.md); this companion owns only the stateless surface.

## State-piping contract

`init <n>` creates an initialized seed for the requested 1-based level. It stages the file path and optional `--from` / `--to` range; it does not itself read the source or establish a playable board.
`command load` reads the source through the component's adapter, records parsed levels in `loaded`, and establishes the selected board in one operation.
Subsequent commands read state JSON from stdin, restore the component, apply the operation, and print its new world state as JSON.

For example, from the repository root:

```sh
deno run --allow-read --allow-net bin/sokoban.js init 1 --file ./level-data/levels.sok > seed.json
deno run --allow-read --allow-net bin/sokoban.js command load < seed.json > world.json
deno run --allow-read --allow-net bin/sokoban.js command move up < world.json
```

`move <direction...>` accepts one or more directions. Other ordinary state-changing operations include `reset`, `next`, and `prev`.
The component wraps world state in an atom with an invisible Journal. The CLI prints the plain world obtained through `_.deref`, not the wrapper or Journal history.
Undo/redo are intentionally not exposed by this CLI. Each invocation restores a component from the supplied world; private Journal history is not serialized between invocations.

## Command/query separation

Commands change state and return the resulting world, even when an accepted operation makes no change.
Queries return JSON facts, not a replacement world. The current query surface includes `status`, `moves`, `reachable`, `path`, `pushes`, `deadlocks`, and `solve`. The `solve` query replays a cached solution carried in the level data (a `:: Solution:` attribute in the `.sok` source, arriving on the board as `attributes.solution`, or `attributes.solved`) when that replay ends solved — returning `cached: true` with `explored: 0` — and searches otherwise; `--cache-bust` ignores the cache and always searches. Harder levels may need a larger heap and a little longer to search (e.g. `deno run --v8-flags=--max-old-space-size=12288 bin/sokoban.js query solve`), which is what baking a discovered solution into the `.sok` file avoids next time.
Queries inspect the active board through pure core functions. A query may return command descriptions without executing them.
The top-level `legend` query explains source-map tokens. `--agent` / `-a` marks agent invocation and exposes the agent-only `compact` command; it does not expose undo/redo.

## Output and errors

Successful commands, queries, and initialization print JSON on stdout. The CLI itself performs no persistence.
Missing, empty, or malformed stdin state is rejected rather than treated as a world. Errors are reported on stderr with a nonzero process exit code.
The current implementation uses `64` for CLI usage/recognized validation errors and `70` for other failures. These existing rules are distinct from the daemon client's error/data envelopes and `0` / `1` exit contract.
Multi-move errors identify the move index and direction. The CLI produces no successful world output for a failed invocation.

## Design decisions

- Caller-owned persistence keeps the CLI composable with pipes and redirection
- Commands return worlds and queries return facts, preserving command/query separation
- Domain logic is shared with the browser through the core and headless shell rather than duplicated in argument handlers
- Load is one operation, replacing the former separate boot/load sequence
- Journal remains internal; undo/redo are browser/headless-shell features rather than state-piping CLI commands
- The stateless and stateful bindings share the domain command/query grammar but not every operation: each surface exposes what its holder can faithfully offer (for example, undo/redo history exists only where the holder retains a Journal)

## Validation

Run `deno task check` from the repository root for the complete source/test/CLI check, or `deno task check-cli-agent` for CLI contract checks alone.
[CLI contract checks](../tests/check-cli-agent.js) run real Deno invocations, inspect help, verify initialization and a selected range, exercise load/compact/move/query behavior, and confirm undo/redo remain unavailable.
The shared [replay tests](../tests/replay_test.js) and [Journal tests](../tests/journal_test.js) verify the component behavior used by the CLI.

## TODOs

- TODO Expand direct CLI command/query coverage beyond the current agent contract checks
