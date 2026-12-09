# Shell TODOs

This is the next-session sketch for [sokoban/shell.js](./sokoban/shell.js).

We are not designing the shell as a daemon. The shell should stay a small, dependable, one-session headless component.

## Replay contract

`init` seeds the component state and has no corresponding event. Replay starts from a supplied seed, which may also be a later captured state, and actuates the subsequent events in order.
Validated commands may produce one or more recorded events. Those events are perfect records: actuating them from the supplied seed must reproduce the resulting world state without rereading source files.
The `booted` record must include the parsed `levels` collection, not merely raw source text.
Implement and verify this incrementally, beginning with boot, with a replay test proving each slice before extending it to further operations.

## TODOs

- DONE [#A] Record parsed levels in `booted` and prove seeded boot replay with [replay tests](./sokoban/replay_test.js)
- TODO [#A] Ensure recorded events recreate world state entirely from recorded data, without rereading source files, including load/navigation changes still missing from the world-event record; see [daemon spec](./daemon.md)
- TODO Keep [sokoban/shell.js](./sokoban/shell.js) focused on one-session game state and shell wiring.
- TODO Add undo/redo.
- TODO Define how the shell records and replays recent state changes.
- TODO Decide what the shell should expose for event/history inspection.
- TODO Lock down the shell/CLI boundary so commands stay commands and queries stay queries.
- TODO Clarify which wrapper concerns stay out of [sokoban/shell.js](./sokoban/shell.js) entirely.
- TODO [#C] Any later browser-wrapper shape for [main.js](./main.js).
- TODO [#C] Any later daemon-related shell accommodations, if they prove necessary.
