# Client CLI Integration Checks

## Responsibilities

Runs the real platform wrapper, not imported mocks. Selects a free loopback port, launches a cold client, checks exit under one second, then invokes it again to prove the same daemon survives and is reused. A two-second kill guard detects hanging clients. Cleans up its spawned daemon after verification.

## Validation

`deno task check-client-cli`; prints measured startup/reuse times and daemon identity. Unix branch verified on Mac. Windows branch requires a Windows run.

## TODOs

- TODO Add three-program administration checks when daemon-admin exists
- TODO Exercise retained session credentials across separate invocations
