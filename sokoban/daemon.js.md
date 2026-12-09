# Daemon

## Responsibilities

Long-running Deno/Cliffy HTTP process. Session management belongs here, not in the headless shell. [daemon.md](../daemon.md) owns the cross-program protocol and development plan.

## Current contract

`--host` defaults to `127.0.0.1`; `--port` defaults to `4317`. Starts with no sessions. `GET /health` and `/` return an `{ error, data }` envelope containing endpoint, daemonId, and listening status. Unknown routes return 404. This is transport scaffolding, not a game service yet.

## Validation

[Unit tests](../tests/daemon_test.js) cover handler responses. [Wrapper integration checks](../tests/check-client-cli.js) prove client-started process survival and reuse.

## TODOs

- TODO Add session creation and join through the existing shell
- TODO Add bounded administrative inspection and local discovery registration
