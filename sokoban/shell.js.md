# Shell

Responsibilities, specification, design decisions, validation, and remaining development work for [sokoban/shell.js](./shell.js).

## Responsibilities and boundaries

The shell is a small, dependable, one-session headless component. The generic portability and stable-component-contract design is documented in [Shell](../shell.md). It owns mutable state, command coordination, event recording, notifications, and private undo/redo history.
Pure game rules and world-event reduction belong in [core.js](./core.js); its responsibilities and contracts are documented in [Core](./core.js.md). File reading and parsing at the I/O boundary belong in the injected [load adapter](./load.js). Browser rendering and keyboard wiring belong in [main.js](../main.js); CLI process and output wiring belong in [atomic-cli.js](./atomic-cli.js).
The shell is not the daemon: session identity, multi-session management, HTTP transport, and client permissions remain outside it. It has no DOM or browser dependency.
Commands request state changes; queries inspect state without changing it. The existing CLI exposes ordinary game commands and queries, but deliberately does not expose the shell's undo/redo meta commands.

## Replay contract

`init` seeds the component state and has no corresponding event. Replay starts from a supplied seed, which may also be a later captured state, and actuates the subsequent events in order.
Validated commands may produce one or more recorded events. Those events are perfect records: actuating them from the supplied seed must reproduce the resulting world state without rereading source files.
The `load` command produces a `loaded` record containing the parsed `levels` collection, not merely raw source text.
Load also establishes the configured level's board. `next` and `prev` record `selected` with `details: { level }`; selection restores that level's starting board. Reset records `resetted` and restores from `levels`.
There is no `initial` field or separate boot step. The unified operation is named `load` / `loaded`; it reads the collection and selects the configured board in one operation.
The core's `actuateWorld` / `replayWorld` (also exposed as `replay`) reduce the full world, including its event history. Board-only `actuate` handles movement.
Compaction records `compacted` so it is replayable too. If top-level levels were compacted away, selection/reset retrieve them from the intact `loaded` record.
No-op commands add no events. Rejected commands leave the world and its event record unchanged.

### Design decisions

- Events carry enough data to reproduce state without rerunning commands or reading source files; `loaded` therefore records parsed levels
- One load operation reads the collection and establishes the selected board, replacing the former boot-then-load sequence
- Recorded levels supply starting boards for selection and reset, making a separate `initial` field unnecessary
- Navigation appends `selected` records rather than clearing history, preserving progression across levels
- Compaction changes world state and therefore has its own replayable `compacted` record

## Loading and adapter design history

The earlier portability sketch separated source acquisition (`boot`), catalog lookup, and installation of one active level (`load`). A catalog could resolve a level, its neighbors, and associated record data from source or another backing store; navigation could use that injected resolver with state lookup as a fallback.
That separation was intended to avoid hardcoded level logic in browser/CLI wrappers, not to require those particular operations forever.

The current contract reconciles acquisition and selection into one `load` command. The injected load adapter acquires and parses source; the pure core structures levels and reduces the resulting `loaded` event into the configured board. Recorded levels provide subsequent selection/reset data, so the shell no longer depends on an injected catalog resolver or a separate boot step.
`from` / `to` remain initialization-time range controls. Earlier lookup code sliced a source window; the current component records the collection and constrains level selection/navigation to the configured range.
Compaction remains an adapter/context-conservation aid, not a real-world puzzle move. It removes redundant top-level metadata but does not destroy the perfect record; its own state change is recorded for replay.
The chronicle serves audit and explanation as well as reconstruction. Replay is a guaranteed capability, not its sole purpose.

## Invisible Journal and meta commands

The shell's private state atom contains Atomic's `Journal`. Ordinary event application uses `fmap` to advance the wrapped world and preserve revisions.
Dereferencing the component and subscribing to current/prior states expose plain worlds, never the Journal or its history fields.
`undo` and `redo` are meta commands routed directly to Journal, not to the game-event reducer. They restore complete revisions, including their corresponding event records, and produce no undo/redo game events.
Unavailable undo/redo throws `RangeError` with `Nothing to undo.` / `Nothing to redo.`, without changing state.
`loaded` is the one event that disallows undo. The shell dynamically checks the event being reversed through `IActor.undone`, which returns false for `loaded` and true for other recorded event types, matching Atomic's historical `undoable` flag semantics. No undo-policy flags are added to the event record.
Undo can return to a loaded world but cannot cross that boundary, including after a later reload. A blocked boundary undo preserves redo; the browser silently ignores it. `undoable` and `redoable` are available through Atomic's revertible protocol.
A new state-changing command after undo discards redo history; rejected and no-op commands preserve it. Every restored revision still replays from its seed and event record.
The browser supports Ctrl+Z and Ctrl+Y (also Ctrl+Shift+Z and Command-key equivalents) and silently ignores unavailable-history errors. History navigation cancels automatic level advancement; movement remains available after undoing a solved state.
Worker animation follows actual position changes rather than only move commands. Undo uses reverse CSS walking animation; redo uses normal walking animation. No-op or rejected operations do not start an animation.
Undo/redo are deliberately not exposed by the existing CLI.

## Validation

Run `deno task check` from the repository root. It checks the source files, runs replay/history/shortcut tests, and verifies the existing CLI contract, including undo/redo non-exposure.

- [Replay tests](../tests/replay_test.js) prove load, movement, selection, reset, and compaction reproduce the complete world from a seed and serialized records, without replay-time file access. They compare every transition and also replay from a later captured state
- [Journal tests](../tests/journal_test.js) prove complete-state restoration, event-record integrity, branching, no-op/rejection behavior, and plain-world dereference/subscriptions
- [Undo-boundary tests](../tests/undo-boundary_test.js) prove dynamic `IActor.undone` policy blocks traversal across each `loaded` record without decorating events or losing redo
- [Browser shortcut tests](../tests/browser-controls_test.js) verify undo/redo key mappings and preserve editing-control shortcuts
- [CLI contract checks](../tests/check-cli-agent.js) verify ordinary game operations and keep undo/redo out of CLI help and invocation

A headless Chrome check also exercised actual keystrokes, rendered-state restoration, silent unavailable operations, the loaded boundary, reverse undo walking, and solved-state recovery. Its script and receipts are local, ignored artifacts under `.work`, not part of the runtime or permanent test suite.

## TODOs

- TODO Decide what the shell should expose for event/history inspection
- TODO [#C] Revisit browser-wrapper requirements if they necessitate shell changes
- TODO [#C] Consider daemon-related shell accommodations only if single-session requirements justify them
