# Shell TODOs

This is the next-session sketch for [sokoban/shell.js](./sokoban/shell.js).

We are not designing the shell as a daemon. The shell should stay a small, dependable, one-session headless component.

## Replay contract

`init` seeds the component state and has no corresponding event. Replay starts from a supplied seed, which may also be a later captured state, and actuates the subsequent events in order.
Validated commands may produce one or more recorded events. Those events are perfect records: actuating them from the supplied seed must reproduce the resulting world state without rereading source files.
The `load` command produces a `loaded` record containing the parsed `levels` collection, not merely raw source text.
Load also establishes the configured level's board. `next` and `prev` record `selected` with `details: { level }`; selection restores that level's starting board. Reset records `resetted` and restores from `levels`.
There is no `initial` field or separate boot step. The unified operation is named `load` / `loaded`; it reads the collection and selects the configured board in one operation.
The core's `actuateWorld` / `replayWorld` (also exposed as `replay`) reduce the full world, including its event history. Board-only `actuate` handles movement.
Compaction records `compacted` so it is replayable too. If top-level levels were compacted away, selection/reset retrieve them from the intact `loaded` record.
Replay tests compare the complete world after every step, serialize records as JSON, and also replay from a later captured seed. No-op commands add no events.

## TODOs

- DONE [#A] Record parsed levels in `loaded` and prove seeded load replay with [replay tests](./sokoban/replay_test.js)
- DONE [#A] Prove load, movement, selection, reset, and compaction replay the full world from recorded data without source reads; see [replay tests](./sokoban/replay_test.js)
- TODO Keep [sokoban/shell.js](./sokoban/shell.js) focused on one-session game state and shell wiring.
- TODO Add undo/redo.
- TODO Define how the shell records and replays recent state changes.
- TODO Decide what the shell should expose for event/history inspection.
- TODO Lock down the shell/CLI boundary so commands stay commands and queries stay queries.
- TODO Clarify which wrapper concerns stay out of [sokoban/shell.js](./sokoban/shell.js) entirely.
- TODO [#C] Any later browser-wrapper shape for [main.js](./main.js).
- TODO [#C] Any later daemon-related shell accommodations, if they prove necessary.
