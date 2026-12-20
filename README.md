# Sokoban
Demonstrates creating a simple game using [Atomic](https://github.com/mlanza/atomic).

See [demo](https://mlanza.com/sokoban/?monitor=*).

The beautiful [tileset](https://dani-maccari.itch.io/sokoban-tileset) and [character](https://dani-maccari.itch.io/nuclear-leak-character-asset-pack) were made available by Dani Maccari.

## Run locally

Install [Deno](https://deno.com/), then run from the repository root:

```sh
deno task serve
```

Open **http://localhost:8080/**. The browser app requires no build step; its title font is served locally from `fonts/`.
Use URL parameters such as `?level=2&from=1&to=3` to choose a starting level and navigation range; these level numbers are 1-based. Embedded play remains the default; `?backend=embedded` selects it explicitly through the [browser client adapter](./libs/sokoban/main/client-selection.js.md). Daemon selection is present but reports not-yet-implemented browser attachment in this first adapter slice.

The CLI examples below assume `sokoban` and `sok` are available on your PATH. The tracked `.envrc` adds their folders for environments using direnv. Without that setup, invoke the Deno entry points directly:

```sh
deno run --allow-read --allow-net ./bin/sokoban.js --help
deno run --allow-read --allow-net ./sok/cli.js --help
```

## File Format Reader

Transform level data into JSON.

```sh
cat ./level-data/boxxle.sok | sok
```

## Browser controls

- Arrow keys: move
- Escape: restart the current level
- Shift + arrow keys: change level
- Ctrl+Z: undo; Ctrl+Y: redo (Ctrl+Shift+Z and Command-key equivalents also work)

Undo/redo restore complete game revisions without adding game events. Load and level selection establish a fresh checkpoint; undo cannot cross it. Reset plays the CSS death/fade sequence, restores that checkpoint, and flushes both undo/redo history, so the abandoned attempt cannot be revived. Unavailable browser undo/redo is silent, and ordinary undo movement plays the walking animation backward. These are browser/headless-shell features, not CLI commands.

## Sokoban CLI

Run the game via the command line to give agents a useful command surface.  This implements [[Atomic CLIs]]: you supply and keep world state externally; the CLI retains none between invocations. See [Sokoban's implementation](./bin/sokoban.js.md) and the future multi-session note in [daemon.md](./daemon.md).

Load a level and make a few moves:

```sh
sokoban init 1 --level-data ./level-data/boxxle.sok | sokoban c move down down
```

Persist to capture interim world state:

```sh
sokoban init 1 --level-data ./level-data/boxxle.sok | sokoban c move down down > state.json
```

Recover and act on that world state later:

```sh
sokoban q status < state.json
```

```sh
cat state.json | sokoban c move down | sokoban c move right # chain commands
```

```sh
sokoban c move down < state.json > next-state.json
```

Only replace your saved state after the command succeeds. Do not read and redirect output to the same file: the shell can truncate it before the CLI reads it.

Compact a loaded state when an agent wants a smaller payload to carry between turns:

```sh
sokoban --agent init 1 --from 1 --to 1 --level-data ./level-data/boxxle.sok | sokoban --agent c compact
```

## Documentation and folder map

Folder READMEs are entry points: they explain the folder's purpose, map its contents, and link to detailed specifications. Source-file companions describe individual components.

- [`sok/`](./sok/README.md): parser CLI and `.sok` format
- [`bin/`](./bin/): OS-independent command wrappers for the CLIs
- [`libs/sokoban/`](./libs/sokoban/README.md): game libraries — core, shell, loaders, TUI, and the interchangeable embedded/daemon interactive clients
- [Browser UI](./main.js.md) and [Web Client Selection](./libs/sokoban/main/client-selection.js.md): rendering, controls, and client composition
- Executables (client CLI, daemon, daemon admin, atomic CLI) live beside their wrappers in [`bin/`](./bin/README.md), with [Core](./libs/sokoban/core.js.md), [Shell](./libs/sokoban/shell.js.md), and [Atomic CLI](./bin/sokoban.js.md) companions
- [`fonts/`](./fonts/README.md): shared local font assets and license, bundled for offline use
- [`tests/`](./tests/): automated tests and CLI contract checks
- [`tasks/`](./tasks/README.md): support-work helpers that maintain repo data (not product code, not tests)
- [`packaging/neutralino/`](./packaging/neutralino/README.md): desktop packaging workflow

General design documents:

- [Architecture](./architecture.md): project overview and layer boundaries
- [Shell](./shell.md): portable component contracts and “turtles all the way down” composition
- [[Atomic CLIs]]: the generic externally/daemon-held world-state pattern and requirements (specified in Logseq; Sokoban specifics live in the companions above)
- [Communication](./communication.md): interaction choices, optimizations, and trade-offs
- [Daemon](./daemon.md): three-program tracer bullet and planned multi-session service; staged notes are explicitly unmerged
- [Agent instructions](./AGENTS.md): development, test-placement, and documentation conventions

## Development checks

Run from the repository root:

```sh
deno task check             # source checks, Deno tests, and CLI contract checks
deno task test              # Deno tests only
deno task check-cli-agent   # CLI contract checks only
```

All checked-in tests and validation runners live in [`tests/`](./tests/). Agent-facing development and documentation conventions are in [`AGENTS.md`](./AGENTS.md).

### Deno task catalog

| Task | Kind | What it does |
|---|---|---|
| `check` | gate | Source checks, Deno tests, CLI contract checks, client-CLI checks, demo-plan and level-data guard rails — the full checked-in suite |
| `test` | gate | Deno tests in `tests/*_test.js` |
| `check-cli-agent` | gate | Atomic CLI contract checks (`tests/check-cli-agent.js`) |
| `check-client-cli` | gate | Real client/daemon wrapper checks (`tests/check-client-cli.js`) |
| `check-demo-plans` | gate | Replay every cached `:: Solution:` plan the demo needs through the core (`tests/check-demo-plans.js`) |
| `check-level-data` | gate | Deterministic level-data guard rails from `level-data/conversion-rules.md` (`tests/check-level-data.js`) |
| `check-tui-pty` | manual check | Real pseudo-terminal TUI canary; Unix + `python3`, kept out of the gate for timing reasons (`tests/check-tui-pty.py`) |
| `watch-solve` | manual | Watch the Atomic CLI solve one level (`tests/watch-solve.js`) |
| `sound-check` | manual | Play every game sound in succession at its in-game gain (`tests/sound-check.js`) |
| `fix-joints` | support task | Repair bridgeable diagonal wall joints in `level-data/`; dry run by default, `--write` rewrites (`tasks/fix-joints.js`) |
| `demo` | live | The four-boards demo of [demo.md](./demo.md) (`tests/demo.js`): one run whose read-only pre-flight (verify plans, tools, server) is followed immediately, in the same invocation, by speaking aloud and launching the daemon, sessions, and browser windows live |
| `serve` | dev server | Static file server on port 8080 (`serve.js`) |
| `daemon` | manual | Foreground daemon on `--host`/`--port` (`bin/sokoban-daemon.js`); same as the `bin/sokoban-daemon` wrapper |
| `build-macos` | manual | Build the macOS app bundle at `dist/Sokoban.app` (`packaging/neutralino/build-macos-app.sh`) |
| `build-windows` | manual | Build the Windows app at `dist/Sokoban/` (`packaging/neutralino/build-windows.ps1`) |

## License
MIT
