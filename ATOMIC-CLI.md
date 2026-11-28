# ATOMIC-CLI

Separates commands and queries.

This repo uses a CLI style built around Atomic state containers.

## The model
- The app keeps its world state in an atom.
- At any point, `_.deref(atom)` yields the current world state.
- A CLI command may change that state, then print the new state as JSON.
- A query may inspect state and print JSON facts without pretending to be the world itself.

## System 1 models
- Think of tools like Jev as System 1 models.
- They do better when the CLI gives them structured data, not a blob.
- These CLIs should be built to help System 1 models make decisions.
- Structured input helps them return structured output.
- This CLI shape is in strong support of that.

## Command / query split
- Separates commands and queries.
- The split is based on **Command-Query Segregation (CQS)**.
- Use commands to change 🤚 state.
- Use queries to inspect 👀 it.
- `move` receives the prior state on stdin, not from the file. The caller pipes JSON from one command into the next.
- Example: `sokoban c init 1 | sokoban c move up right`
- Use a Cliffy example entry for the pipeline note in the `command` group help.
- Both return JSON.
- Commands are meant to be piped, captured, or stored by the caller.
- The CLI itself does not write files or manage persistence.
- If a command is rejected or any other failure occurs, the error text goes to stderr and the exit code is nonzero.
- For command rejection / validation failure, use exit code `64` (`EX_USAGE` range).
- For unexpected internal failure, use exit code `70`.

## Sokoban CLI shape
- The help should use an emoji legend, not an emoji on every line.
- The legend is a quick cue for CQS:
  - `🤚` command = changes state
  - `👀` query = reports facts
- The CLI should be grouped as:
  - `command` / `c`
  - `query` / `q`
- Put the emoji in the group descriptions, not on every leaf command.
- `command` group
  - State-changing operations.
  - `init n`
    - Build the world for level `n`.
    - Initialize the shell / engine for that level.
    - Deref the atom and print the full world state.
    - Seed the world with init. Then keep piping state through commands; each one transforms and returns it.
    - Example: `sokoban c init 1 | sokoban c move up`
  - `move <direction...>`
    - Read world state JSON from stdin.
    - Apply each move in order.
    - Deref the atom and print the updated world state.
    - Example: `move up up right` runs three moves in sequence.
    - If a move fails, report `Move <n> (<direction>): <message>` to stderr and exit nonzero.
- `query` group
  - State-inspecting operations.
  - Queries do not write state; they surface facts to help choose what comes next.
  - `status`
    - Read world state JSON from stdin.
    - Return:
      - `solved`: whether the crates sit on the destinations
      - `worker`: the worker coordinates
      - `crates`: crate count
      - `dests`: destination count
      - `match`: whether crate count matches destination count
  - `moves`
    - Read world state JSON from stdin.
    - Return one entry per direction:
      - `legal`: move is allowed
      - `push`: move would push a crate
      - `target`: one step away
      - `beyond`: two steps away
      - `targetWhat` / `beyondWhat`: tile types at those spots
      - `reason`: quick note about why it is legal or blocked

## Why this shape
- It keeps the program honest about state changes.
- It gives agents a clear snapshot after each command.
- It lets the caller decide how to save or compare state.
- It fits the functional-core / imperative-shell split cleanly.

## Notes
- This CLI is built with Cliffy.
- It is Deno-first.
- It is a shell over the same core game rules used by the browser app.
- Move-command failures and validation errors should be written to stderr, not stdout.
- Keep stdout for successful JSON only.
- Keep queries human intelligible, not just machine-friendly.
- Prefer the fewest query shapes that still let both people and agents understand the board and choose the next move.
