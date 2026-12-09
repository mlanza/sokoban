# Daemon Admin

## Responsibilities

Fire-and-exit Deno/Cliffy administrative client, separate from game session attachment. Never launches a daemon or creates a game client. [daemon.md](../daemon.md) owns the three-program design.

## Current contract

`daemon-admin inspect --daemon http://127.0.0.1:4317` prints endpoint, daemonId, and listening status as one JSON object. Default endpoint is loopback port 4317. Transport times out after 750ms. Failure leaves stdout empty, prints a JSON diagnostic to stderr, and exits 1. The health projection is minimal monitoring scaffolding, not full session inspection.

`daemon-admin stop --daemon <endpoint>` first confirms daemon identity, then POSTs `/shutdown`. Success is silent with exit 0. This stops the whole daemon, not just a game session. The daemon responds 204 before gracefully shutting down. Tests use this operation for normal cleanup.

## Validation

[Integration checks](../tests/check-client-cli.js) verify root/subcommand help with `--agent`, invoke the platform admin wrapper after a client-started daemon, verify matching identity and exit below one second, then stop the daemon through admin and prove the endpoint is unreachable.

## TODOs

- TODO Add list backed by a per-user local daemon registry and live identity probes
- TODO Add session/client monitoring as registries become available
- TODO Distinguish argument, transport, and incompatible-service error classifications
