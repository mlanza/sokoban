# Sokoban
Demonstrates creating a simple game using [Atomic](https://github.com/mlanza/atomic).

See [demo](https://mlanza.com/sokoban/?monitor=*).

The beautiful [tileset](https://dani-maccari.itch.io/sokoban-tileset) and [character](https://dani-maccari.itch.io/nuclear-leak-character-asset-pack) were made available by Dani Maccari.

## File Format Reader

Transform level data into JSON.

```sh
cat ./levels.sok | sok
```

## Browser controls

- Arrow keys: move
- Escape: restart the current level
- Shift + arrow keys: change level
- Ctrl+Z: undo; Ctrl+Y: redo (Ctrl+Shift+Z and Command-key equivalents also work)

Undo/redo restore complete game revisions without adding game events. Undo stops at the most recent `loaded` event. Unavailable browser undo/redo is silent, and undo movement plays the walking animation backward. These are browser/headless-shell features, not CLI commands.

## Sokoban CLI

Run the game via the command line to give agents a useful command surface.  This is an [Atomic CLI](./atomic-cli.md): you supply and keep world state externally; the CLI retains none between invocations. See [Sokoban's implementation](./sokoban/atomic-cli.js.md) and the future multi-session note in [daemon.md](./daemon.md).

Load a level and make a few moves:

```sh
sokoban init 1 --file ./levels.sok | sokoban c load | sokoban c move up right
```

Persist to capture interim world state:

```sh
sokoban init 1 --file ./levels.sok | sokoban c load | sokoban c move up right > state.json
```

Recover and act on that world state later:

```sh
sokoban q status < state.json
```

```sh
cat state.json | sokoban c move down | sokoban c move right # chain commands
```

```sh
cat state.json | sokoban c move down > state.json # overwrite as desired
```

Compact a loaded state when an agent wants a smaller payload to carry between turns:

```sh
sokoban --agent init 1 --from 1 --to 1 --file ./levels.sok | sokoban --agent c load | sokoban --agent c compact
```

## Development checks

Run from the repository root:

```sh
deno task check             # source checks, Deno tests, and CLI contract checks
deno task test              # Deno tests only
deno task check-cli-agent   # CLI contract checks only
```

All checked-in tests and validation runners live in [`tests/`](./tests/). Agent-facing development and documentation conventions are in [`AGENTS.md`](./AGENTS.md).

## License
MIT
