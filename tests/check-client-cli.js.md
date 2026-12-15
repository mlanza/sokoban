# Client CLI Integration Checks

## Responsibilities

Run the real POSIX/CMD wrappers, not imported CLI entrypoints. Check root/subcommand help with `--agent`, choose a free port, self-start the daemon, and prove retained identity across separate client processes.

Create two sessions backed by independent shells. Perform two legal moves in the first, inspect successive snapshots, reject stale commands with compensating snapshots, and prove the second board remains unchanged. Pure core move discovery chooses legal fixture moves; all daemon interactions use the wrappers.

Reject a wrong-session API key without creating a new client. Verify minimal admin inspection, full `--atom`, diagnostic `--atom --compact`, and that inspection does not mutate game history. Startup, retained reuse, and minimal admin inspection are checked below one second, with a two-second client kill guard.

Midway, attach the real browser daemon adapter to the first session: prove it starts at the existing snapshot, receives a CLI move over SSE (matched by the recorded event itself), writes a move that lands in the next CLI snapshot and in admin `--atom` inspection, and leaves the second session unchanged (closing the adapter explicitly disconnects its minted identity). Then exercise the added lifecycle surface over the wrappers: source-selected creation (`--from/--to/--level`) and its soft close, silent `--ping`, `--undo`/`--redo` snapshots matching the shell, a soft close blocked by an extra joined client (blockers listed on stdout, `session-in-use` on stderr), `--disconnect` invalidating the extra key, and a successful silent soft close. Cleanup uses daemon-admin stop and proves the endpoint unreachable. OS killing is emergency fallback only and still fails the check.

## Validation

`deno task check-client-cli`. Unix wrappers verified on Mac; Windows wrappers require a Windows run.

## TODOs

- TODO Exercise local daemon listing with two daemons at priority C
- TODO Extend checks as query operations are added
