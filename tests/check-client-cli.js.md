# Client CLI Integration Checks

## Responsibilities

Runs the real platform wrapper, not imported mocks. First verifies all three CLI root help screens and admin subcommand help with `--agent`. Selects a free loopback port, launches a cold client, checks exit under one second, then invokes it again to prove the same daemon survives and is reused. A two-second kill guard detects hanging clients. Then runs the platform daemon-admin inspect wrapper to prove all three programs agree on identity and administration exits under one second. Uses the admin stop wrapper for cleanup, then proves the listener is unreachable. OS-level process killing is an emergency fallback only and does not turn a failed admin shutdown into a passing check.

## Validation

`deno task check-client-cli`; prints measured startup/reuse times and daemon identity. Unix branch verified on Mac. Windows branch requires a Windows run.

## TODOs

- TODO Extend three-program checks to daemon-admin list with two live daemons
- TODO Exercise retained session credentials across separate invocations
