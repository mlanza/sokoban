# Watch Solve

## Responsibilities

Manual demo runner that plays a live daemon session through the real `bin/client-cli` wrapper at a watchable pace, one intermittent invocation per move, so an attached browser mirror can be observed over SSE. It is a checked-in runner, not part of `deno task check`: it needs a running daemon and a session/API key, and it mutates that session’s game.

Run from the repository root:

```sh
deno task watch-solve -- --session <id> --api-key <key> --fps 4 --continuous
```

`--fps` is moves per second (default 4, i.e. one move every 250ms). The solver plan is computed from the current board each level (`core.solve`), then executed move by move carrying the latest concurrency token. A move that makes no change, a stale token, or a CLI failure aborts the run instead of guessing — the CLI is intermittent and may legitimately be out of date.

Without `--continuous`, the run stops when the starting level is solved. With `--continuous`, a solved level is detected from the snapshot, the script issues `next`, and it solves the following level the same way, until the final level (`next == null` while solved) is completed.

## Validation

Exercise it against a session created with `bin/client-cli --agent --new` while watching the browser daemon mirror; embedded play is unaffected because the script only talks to the daemon session it is pointed at.

## TODOs

- TODO Bound continuous runs with a max-levels option when a stopping level is wanted
