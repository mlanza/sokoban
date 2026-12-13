# Sokoban Daemon Wrappers

This document also covers the sibling `.cmd` pass-through wrapper: it resolves paths with `%~dp0`, forwards `%*`, and returns `%ERRORLEVEL%`. No separate CMD companion is needed. Windows execution remains unverified on the current Mac.

## Contract

POSIX launcher for Mac/Linux. Resolves sokoban-daemon.js relative to itself, preserves cwd and quoted arguments, and execs Deno. Unlike client/admin, this command intentionally remains running. Grants network and read permissions so each session shell can load the default source. Requires Deno on PATH.

## Validation

`sokoban-daemon --agent --help` displays launch guidance without starting a server. Daemon behavior is owned by [Daemon](../bin/sokoban-daemon.js.md).

## TODOs

- TODO Verify invocation from paths containing spaces
