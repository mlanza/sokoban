# Sokoban Libraries

Game core, headless shell, loaders, TUI views, and interactive clients. Interchangeable interactive clients: the facade and daemon transport are host-generic (browser page and interactive CLI), selected for the browser by [client-selection.js](./main/client-selection.js.md) in [`main/`](./main/README.md). They adapt state ownership and communication without changing the game core or shell. Each host configures its own identity kind (`browser` or `cli`) at connect time. A new host or CLI surface over these clients should follow [[Atomic CLIs]] rather than fork the command/query grammar.

## Contents

- `interactive-client.js` — common Atomic protocol facade, capabilities, and subscription cleanup
- `embedded-client.js` — browser-owned shell, loaded before connect resolves
- `core.js`, `shell.js`, `load.js`, `catalog.js`, `solve.js`, `tui.js`, `tui-views.js` — game libraries imported by the web program and the executables in `bin/`
- `daemon-client.js` — mirror of daemon-owned state over HTTP snapshot plus SSE, with tracked-concurrency writes; fixture injection retained for tests
- [Client adapters](./interactive-client.js.md) — implementation contracts, validation, and remaining work
- [`main/`](./main/README.md) — web-page host layer for the root `main.js` only: client selection, DOM history shortcuts, reset transitions

## Try embedded play

From the repo root, run `deno task serve`, then open `http://localhost:8080/?backend=embedded`. Omitting backend preserves the default embedded game.

Run checks from the root: `deno task test`. [Web selection contract](./main/client-selection.js.md) owns configuration and the shared public interface; [daemon.md](../../daemon.md) owns the ordered tracer plan.
