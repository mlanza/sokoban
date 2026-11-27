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
- `sokoban/cli.js` is the command-line shell.
- It is a Cliffy-based Deno program.
- It follows command/query separation.
- Commands change state and print the new world state as JSON.
- Queries return JSON facts, but do not pretend to be the world state.
- `init n` creates the world for level `n` from the Sok text source.
- `move <direction>` takes state JSON on stdin, applies a move, and prints the new state.
- The CLI uses the atom model: it wraps world state in an atom and may `_.deref` it before printing.
- The CLI writes nothing to disk; the caller decides how to capture or persist state.
- See `ATOMIC-CLI.md` for the CLI pattern, CQS split, return contract, and stderr / exit-code rules.
- `sok-cli.js` at the repo root is just a thin wrapper for the real CLI.

### Boundary rules
- Core code must stay pure.
- Shell code may coordinate state and events.
- Browser UI stays outside the headless shell.
- Composition belongs at the edge.
- If a concern feels like I/O, DOM, file access, or process wiring, it does not belong in the core.
