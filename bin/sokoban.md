# Sokoban Atomic CLI Wrappers

This document also covers the sibling `.cmd` pass-through wrapper: it resolves paths with `%~dp0`, forwards `%*`, and returns `%ERRORLEVEL%`. No separate CMD companion is needed. Windows execution remains unverified on the current Mac.

## Contract

Executable POSIX shell launcher for macOS/Linux. Resolves `sokoban.js` relative to itself, preserves the caller's working directory, forwards quoted arguments, and uses exec to preserve exit status. Runs the program through Deno (read/network permissions only). Requires Deno on PATH. Add `bin/` to PATH to invoke `sokoban` directly. This wrapper replaces the former `sokoban/sokoban` shim inside the source folder, which exec'd a non-executable `atomic-cli.js` and failed with "Permission denied".

## Validation

`deno task check-cli-agent` exercises the program directly (`bin/sokoban.js`); wrapper help works the same way as the other `bin/` launchers. [Atomic CLI companion](./sokoban.js.md) owns application behavior.

## TODOs

- TODO Verify invocation from a path containing spaces
