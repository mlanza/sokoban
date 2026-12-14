# Client CLI Wrappers

This document also covers the sibling `.cmd` pass-through wrapper: it resolves paths with `%~dp0`, forwards `%*`, and returns `%ERRORLEVEL%`. No separate CMD companion is needed. Windows execution remains unverified on the current Mac.

## Contract

Executable POSIX shell launcher for macOS/Linux. Resolves the JS entry point relative to itself, preserves the caller's working directory, forwards quoted arguments, and uses exec to preserve exit status. Requires Deno on PATH. Add `bin/` to PATH to invoke `client-cli` directly.

The wrapper forwards arguments verbatim—including quoted domain command strings such as `command "move up"`—and changes no application behavior. The specced replacement of operation flags with command/query strings, and its correction story, live in the [Client companion](./client-cli.js.md); this file owns only the launcher boundary.

## Validation

`deno task check-client-cli` exercises this wrapper on Unix, including fire-and-exit startup and daemon reuse. [Client companion](../bin/client-cli.js.md) owns application behavior.

## TODOs

- TODO Verify invocation from a path containing spaces
