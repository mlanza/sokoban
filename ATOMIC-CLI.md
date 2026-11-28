# Atomic CLI

This note describes a CLI pattern for tools that keep state in Atomic containers and separate commands from queries.

## The model
- Keep world or session state in an atom or similar state holder.
- At any point, `_.deref(atom)` yields the current state.
- A command may change that state, then print the new state as JSON.
- A query may inspect state and print JSON facts without pretending to be the world itself.

## Command / query split
- Use the Command-Query Segregation pattern.
- Commands change state.
- Queries inspect state.
- Both return JSON.
- Commands are meant to be piped, captured, or stored by the caller.
- The CLI itself does not write files or manage persistence.
- If a command is rejected or any other failure occurs, write the error text to stderr and return a nonzero exit code.
- Use one exit code for usage / validation failures and another for unexpected internal failures.

## Why this shape
- It keeps the program honest about state changes.
- It gives callers a clear snapshot after each command.
- It lets the caller decide how to save or compare state.
- It fits a functional-core / imperative-shell split cleanly.

## Shape of a good CLI
- Separate state-changing commands from read-only queries.
- Make the noninteractive path obvious.
- Keep stdout for successful JSON only.
- Keep stderr for errors and diagnostics.
- Prefer a small set of query shapes that still lets both people and agents understand what is going on.
- Make help match the command structure.
- Use examples that show piping and composition.
- Keep the output stable enough for scripts.

## Notes
- This pattern works well with Cliffy.
- It works well for Deno-first tools.
- It also works in other runtimes and shells.
