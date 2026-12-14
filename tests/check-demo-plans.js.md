# Demo Plan Check

## Responsibilities

Verify the cached `:: Solution:` plans the demo depends on: the first six levels of `level-data/boxxle.sok`, the first of `level-data/levels.sok`, and the first three of `level-data/sokoban-jd.sok`. Each cached plan is replayed through the functional core one move at a time; a no-change move or a final board that is not solved fails the check, as does a missing cache. `tests/demo.js` obtains the same plans through the Atomic CLI `query solve` (cached, `explored: 0`), so this check proves the demo's plans before any daemon, browser, or speech is involved.

## Validation

`deno task check-demo-plans` from the repository root; also part of `deno task check`
