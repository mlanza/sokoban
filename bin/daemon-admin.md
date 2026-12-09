# Daemon Admin Wrappers

This document also covers the sibling `.cmd` pass-through wrapper: it resolves paths with `%~dp0`, forwards `%*`, and returns `%ERRORLEVEL%`. No separate CMD companion is needed. Windows execution remains unverified on the current Mac.

## Contract

POSIX launcher for Mac/Linux. Resolves the admin source relative to itself, forwards quoted arguments, preserves cwd, and execs Deno to preserve the exit status. Requires Deno on PATH. Add bin/ to PATH for `daemon-admin`.

## Validation

`deno task check-client-cli` invokes this wrapper on Unix. [Admin companion](../sokoban/daemon-admin.js.md) owns command behavior.

## TODOs

- TODO Verify wrapper invocation from a path containing spaces
