# Client CLI Unit Tests

## Coverage

URL normalization, launch intent validation, health-envelope extraction, session request wiring, and dependency-injected local startup. No real daemon is launched here. Session responses are expected to carry the CLI client model as `kind: "cli"` and `mode: "intermittent"`. [Client contract](../sokoban/client-cli.js.md).

## Validation

`deno test tests/client-cli_test.js`

## TODOs

- TODO Cover incompatible endpoints and exhausted startup readiness
- TODO Cover retained api-key joins and request error parsing
