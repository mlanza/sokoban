# Daemon Unit Tests

## Coverage

Endpoint formatting, health envelopes, session creation and join, retained-session inspection, and shutdown acknowledgement. These tests exercise the HTTP handler directly; they do not launch the wrapper. The retained-session summary now records each client’s `kind` and `mode` alongside `status`. [Daemon contract](../bin/sokoban-daemon.js.md).

## Validation

`deno test tests/daemon_test.js`

## TODOs

- TODO Cover session-not-found and future session mutation error envelopes
