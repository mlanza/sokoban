# Sokoban
Demonstrates creating a simple game using [Atomic](https://github.com/mlanza/atomic).
Written for humans and robots alike.

See [demo](https://mlanza.com/sokoban/?monitor=*).

The beautiful [tileset](https://dani-maccari.itch.io/sokoban-tileset) and [character](https://dani-maccari.itch.io/nuclear-leak-character-asset-pack) were made available by Dani Maccari.

## CLIs

This repo uses the command/query CLI pattern described in [ATOMIC-CLI.md](./ATOMIC-CLI.md).

Examples:

```sh
cat ./levels.sok | sok
```

```sh
sokoban c init 1 | sokoban c move up right
```

```sh
sokoban q status < state.json
```

- `sok` reads `.sok` files and prints JSON.
- `sokoban` runs the game state shell.

# License
MIT
