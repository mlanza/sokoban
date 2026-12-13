# Architecture: Functional Core, Imperative Shell

This repo uses an FC/IS split.

## Functional core
- `libs/sokoban/core.js` is the core.
- It contains only pure functions.
- No DOM.
- No shell I/O.
- No browser state.
- No file loading.
- No network access.
- Its job is to turn input data into game data and to make game rules explicit.
- Examples: parsing-shaped transforms, map structure, tile logic, movement rules, validation.

## Imperative shell
- `libs/sokoban/shell.js` is the one-session headless shell; it depends on the core, never the other way around.
- Keep GUI and daemon concerns outside it.
- See the generic [Shell contract](./shell.md) for portability and stable-API design; [Sokoban Shell](./libs/sokoban/shell.js.md) owns concrete responsibilities, state/event contracts, Journal history, validation, and development work.

## Outer app
- `main.js` is the UI shell.
- It may load text, wire the browser, render the board, and handle page events.
- It can import the `.sok` file as text and hand parsed data to the core.

## CLI
- Executables live in `bin/` beside their wrappers; reusable libraries they import live in `libs/sokoban/`.
- `bin/sokoban.js` implements the [Atomic CLI](./atomic-cli.md) pattern: callers hold world state externally; the CLI retains none between invocations.
- Preserve command/query separation and keep process I/O outside the core.
- See [Sokoban Atomic CLI](./bin/sokoban.js.md) for responsibilities, state-piping behavior, output/error contracts, and development work.

## Boundary rules
- Core code must stay pure.
- Shell code may coordinate state and events.
- Browser UI stays outside the headless shell.
- Composition belongs at the edge.
- If a concern feels like I/O, DOM, file access, or process wiring, it does not belong in the core.

## Tests and validation
- Keep all checked-in automated tests and validation runners in `tests/`, including CLI contract checks.
- Do not colocate tests with application source files or put test runners in a separate `scripts/` folder.
- Use `*_test.js` for Deno test files; imports must resolve from `tests/`.
- Run checks from the repository root: `deno task check` checks source, runs the Deno tests, and runs CLI contract checks.
- `deno task test` runs the Deno tests; `deno task check-cli-agent` runs CLI contract checks separately.
- Keep exploratory scripts, screenshots, and check receipts in ignored `.work/`; they are evidence, not the checked-in test suite.

## Development documentation
- Use a folder's `README.md` as its entry point: purpose, contents/TOC, common commands, and links to detailed docs. Keep component specifications in their authoritative companions rather than duplicating them in READMEs.
- Use source-file companion names such as `libs/sokoban/core.js.md` and `libs/sokoban/shell.js.md`, beside the source they describe.
- Title a companion document for the component, such as `Core` or `Shell`, not `TODOs`.
- Document the whole component: responsibilities, contracts/specification, design decisions, validation, and remaining TODOs.
- Convert completed TODOs into durable documentation of the resulting behavior, decisions, and checks; do not retain a completed-task ledger as the specification.
- Keep only unfinished work under TODOs, using succinct flat task lines without trailing periods.
- A document may cover several related files when that is the natural ownership boundary; cross-file designs such as `daemon.md` remain separate from file companions.
- Give each concern one authoritative home and link to it elsewhere. Shell work belongs in the Shell companion, core work in Core, and daemon work in the daemon spec.
- Keep imports, document links, and Deno tasks current when moving files.
