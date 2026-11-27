# AGENTS.md

## Architecture: Functional Core, Imperative Shell

This repo uses an FC/IS split.

### Functional core
- `sokoban/core.js` is the core.
- It contains only pure functions.
- No DOM.
- No shell I/O.
- No browser state.
- No file loading.
- No network access.
- Its job is to turn input data into game data and to make game rules explicit.
- Examples: parsing-shaped transforms, map structure, tile logic, movement rules, validation.

### Imperative shell
- `sokoban/shell.js` is the shell.
- It is a headless engine/component.
- It owns state changes and event wiring.
- It has no GUI and no `atomic/dom` import.
- It may keep mutable state and expose events.
- It depends on the core, not the other way around.

### Outer app
- `main.js` is the UI shell.
- It may load text, wire the browser, render the board, and handle page events.
- It can import the `.sok` file as text and hand parsed data to the core.

### CLI
- `sokoban/cli.js` will live here later.
- It will be a command-line shell over the same core.
- It should read text from `--file` or stdin, then hand that text to the core.

### Boundary rules
- Core code must stay pure.
- Shell code may coordinate state and events.
- Browser UI stays outside the headless shell.
- Composition belongs at the edge.
- If a concern feels like I/O, DOM, file access, or process wiring, it does not belong in the core.
