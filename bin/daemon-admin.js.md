# Daemon Admin

## Responsibilities

Fire-and-exit Deno/Cliffy operator client. Never launches a daemon or attaches a game client. [daemon.md](../daemon.md) owns the cross-program design.

## Current contract

`daemon-admin inspect --endpoint <endpoint>` prints daemon metadata and minimal session/client summaries as JSON. Default endpoint: `http://127.0.0.1:4317`. Client summaries include clientId, kind, mode, and status, never API keys.

`daemon-admin inspect --atom` additionally reveals each session shell's dereferenced world under `atom`, plus concurrency and `compact: false`. This is the plain component state, not the private Journal.

`daemon-admin inspect --atom --compact` suppresses `levels` collections throughout the diagnostic atom, including inside historical loaded-event payloads. It keeps the board and other metadata/event fields, with `compact: true`. This view is **not replayable**. No shell operation is dispatched: canonical game state and recorded events remain unchanged. `--compact` without `--atom` is an error.

`daemon-admin stop --endpoint <endpoint>` verifies health identity, then POSTs `/shutdown`. Success is silent, exit 0. All session state is lost on shutdown.

Requests time out after 750ms. Timeout diagnostics identify the endpoint, explain that the daemon may be stopped, unreachable, or unresponsive, and ask the operator to verify the endpoint and running daemon; they do not assert daemon absence. Failure leaves stdout empty, prints a JSON diagnostic to stderr, and exits 1. These POC administrative endpoints are unauthenticated and must not be exposed to untrusted networks.

## Validation

[Wrapper integration checks](../tests/check-client-cli.js) prove help with `--agent`, two-session summaries, full/compact atom views, no mutation from inspection, matching game/admin boards, and graceful shutdown. [Handler tests](../tests/daemon-shell_test.js) check projection and unchanged game history.

## TODOs

- TODO Add local registry-backed daemon listing at priority C
- TODO Refine argument, transport, and incompatible-service error classifications
- TODO Define authenticated debug inspection before use outside the local POC
