# Client CLI Integration Checks

## Responsibilities

Run the real POSIX/CMD wrappers, not imported CLI entrypoints. Check root/subcommand help with `--agent`, choose a free port, self-start the daemon, and prove retained identity across separate client processes.

Create two sessions backed by independent shells. Perform two legal moves in the first, inspect successive snapshots, reject stale commands with compensating snapshots, and prove the second board remains unchanged. Pure core move discovery chooses legal fixture moves; all daemon interactions use the wrappers.

Reject a wrong-session API key without creating a new client. Verify minimal admin inspection, full `--atom`, diagnostic `--atom --compact`, and that inspection does not mutate game history. Startup, retained reuse, and minimal admin inspection are checked below one second, with a two-second client kill guard.

Cleanup uses daemon-admin stop and proves the endpoint unreachable. OS killing is emergency fallback only and still fails the check.

## Validation

`deno task check-client-cli`. Unix wrappers verified on Mac; Windows wrappers require a Windows run.

## TODOs

- TODO Exercise local daemon listing with two daemons at priority C
- TODO Extend checks as command/query operations are added
