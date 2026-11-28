# Sokoban
Demonstrates creating a simple game using [Atomic](https://github.com/mlanza/atomic).

See [demo](https://mlanza.com/sokoban/?monitor=*).

The beautiful [tileset](https://dani-maccari.itch.io/sokoban-tileset) and [character](https://dani-maccari.itch.io/nuclear-leak-character-asset-pack) were made available by Dani Maccari.

## File Format Reader

Transform level data into JSON.

```sh
cat ./levels.sok | sok
```

## Sokoban CLI

Run the game via the command line to give agents a useful command surface.  See [ATOMIC-CLI.md](./ATOMIC-CLI.md).

Load a level and make a few moves:

```sh
cat ./levels.sok | sokoban init 1 | sokoban c move up right
```

Persist to capture interim world state:

```sh
cat ./levels.sok | sokoban init 1 | sokoban c move up right > state.json
```

Recover and act on that world state later:

```sh
sokoban q status < state.json
```

```sh
cat state.json | sokoban c move down | | sokoban c move right # chain commands
```

```sh
cat state.json | sokoban c move down > state.json # overwrite as desired
```

## License
MIT
