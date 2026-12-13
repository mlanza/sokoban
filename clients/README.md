# Browser Client Adapters

Interchangeable browser-facing clients selected by [browser-client.js](../browser-client.js.md). They adapt state ownership and communication without changing the game core or shell.

## Contents

- `client.js` — common Atomic protocol facade, capabilities, and subscription cleanup
- `embedded.js` — browser-owned shell, loaded before connect resolves
- `daemon.js` — read-only mirror of daemon-owned state over HTTP snapshot plus SSE; fixture injection retained for tests
- [Client adapters](./client.js.md) — implementation contracts, validation, and remaining work

## Try embedded play

From the repo root, run `deno task serve`, then open `http://localhost:8080/?backend=embedded`. Omitting backend preserves the default embedded game.

Run checks from the root: `deno task test`. [Browser selection contract](../browser-client.js.md) owns configuration and the shared public interface; [daemon.md](../daemon.md) owns the ordered tracer plan.
