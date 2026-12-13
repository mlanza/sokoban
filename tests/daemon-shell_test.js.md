# Daemon Shell Tests

## Coverage

HTTP handler tests for actual shell loading, two independent sessions, two successive moves and snapshots, board-derived tokens, permanently bound keys, stale-token rejection, required tokens, and unchanged state after rejection. API-key checks take precedence over concurrency checks.

Admin full/compact atom projections reveal the same board without mutating canonical shell state or event history. Metadata does not influence concurrency; top-level snapshot projection leaves historical loaded-event collections intact.

## Validation

`deno task test`; real-wrapper coverage is in [check-client-cli.js](./check-client-cli.js.md).

## TODOs

- TODO [#A] Cover SSE initial snapshot, appended events, snapshot fallback, authentication failure, and stream cleanup
- TODO [#A] Cover distinct browser identity minting and cross-origin preflight
