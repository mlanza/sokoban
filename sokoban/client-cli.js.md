# Client CLI

## Responsibilities

Intermittent Deno/Cliffy client: one request, one JSON result, then exit. It passes future session credentials and concurrency between invocations; it does not retain a live client connection. [daemon.md](../daemon.md) owns the wire design.

## Current contract

Launch through [bin/client-cli](../bin/client-cli.md) on Mac or `bin/client-cli.cmd` on Windows. Require exactly one of `--new` or `--session`. These flags currently validate intent only; no session is created yet. The tracer calls `/health` and prints its unwrapped data.

Without `--daemon`, probe the configured local host/port and start a daemon if unreachable. Reuse a reachable daemon. Explicit endpoints currently require an existing daemon. Startup readiness is retried for up to five seconds; successful warmed runs are checked against a one-second limit.

The spawned child is unreferenced and has null stdout/stderr. Unreferencing alone does not prevent inherited pipes from holding output collectors open. Daemon script paths use file-URL conversion for spaces and Windows paths.

All three CLIs accept `--agent`; help remains available with that flag. Root help explains defaults, examples, output/exit behavior, and tracer limitations.

## Validation

[Unit tests](../tests/client-cli_test.js) exercise intent and injected transport. [Wrapper checks](../tests/check-client-cli.js) measure cold launch, reuse, identity continuity, and child survival, then clean up.

## TODOs

- TODO Replace health-only invocation with create/join and retained identity operations
- TODO Normalize CLI failures to the agreed JSON error contract
- TODO Define self-start behavior for explicitly supplied local endpoints
