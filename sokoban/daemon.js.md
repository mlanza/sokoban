# Daemon

## Responsibilities

Long-running Deno/Cliffy HTTP process. Session management belongs here, not in the headless shell. [daemon.md](../daemon.md) owns the cross-program protocol and development plan.

## Current contract

Launch with `sokoban-daemon` through the [platform wrappers](../bin/sokoban-daemon.md), or let client-cli self-start it. `--agent --help` explains launch examples, lifecycle, and POC limits without starting a server.

`--host` defaults to `127.0.0.1`; `--port` defaults to `4317`. Starts with no sessions. `GET /health` and `/` return an `{ error, data }` envelope containing endpoint, daemonId, and listening status. Unknown routes return 404. This is transport scaffolding, not a game service yet. `POST /shutdown` acknowledges with empty 204, then gracefully closes the server. Administrative shutdown is a POC control with no authentication; do not expose this service as a security boundary.

## Validation

[Unit tests](../tests/daemon_test.js) cover handler responses. [Wrapper integration checks](../tests/check-client-cli.js) prove client-started process survival and reuse.

## TODOs

- TODO Add session creation and join through the existing shell
- TODO Add bounded administrative inspection and local discovery registration
