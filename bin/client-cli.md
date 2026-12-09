# Client CLI Unix Wrapper

## Contract

Executable POSIX shell launcher for macOS/Linux. Resolves the JS entry point relative to itself, preserves the caller's working directory, forwards quoted arguments, and uses exec to preserve exit status. Requires Deno on PATH. Add `bin/` to PATH to invoke `client-cli` directly.

## Validation

`deno task check-client-cli` exercises this wrapper on Unix, including fire-and-exit startup and daemon reuse. [Client companion](../sokoban/client-cli.js.md) owns application behavior.

## TODOs

- TODO Verify invocation from a path containing spaces
