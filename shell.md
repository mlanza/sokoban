# Shell TODOs

This is the next-session sketch for [sokoban/shell.js](./sokoban/shell.js).

We are not designing the shell as a daemon. The shell should stay a small, dependable, one-session headless component.

## TODOs

- TODO [#A] Ensure recorded events recreate world state entirely from recorded data, without rereading source files, including boot/load changes currently represented only by lifecycle notifications; see [daemon spec](./daemon.md)
- TODO Keep [sokoban/shell.js](./sokoban/shell.js) focused on one-session game state and shell wiring.
- TODO Add undo/redo.
- TODO Define how the shell records and replays recent state changes.
- TODO Decide what the shell should expose for event/history inspection.
- TODO Lock down the shell/CLI boundary so commands stay commands and queries stay queries.
- TODO Clarify which wrapper concerns stay out of [sokoban/shell.js](./sokoban/shell.js) entirely.
- TODO [#C] Any later browser-wrapper shape for [main.js](./main.js).
- TODO [#C] Any later daemon-related shell accommodations, if they prove necessary.
