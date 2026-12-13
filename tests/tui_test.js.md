# TUI Tests

## Coverage

Pure view rendering (board glyphs, status facts, last-event description, missing board), command-line parsing for the same command shapes the browser issues, and the terminal shell driven by a fake client and fake key stream (arrow moves, typed commands, bottom-pinned input, redraw on state change, alternate-screen restore). A shared-transport test proves the daemon client mints a `cli/interactive` identity when configured for the CLI instead of `browser/interactive`.

## Validation

`deno task test` runs these tests. A real-PTY canary ([check-tui-pty.py](./check-tui-pty.py)) spawns the actual `client-cli -i` under a pseudo-terminal against a spawned daemon and proves rendered board/status, an arrow move landing in the daemon, and clean terminal restore on Ctrl-C — the check that caught a whole-line-eraseafter-write bug invisible to fake-output assertions.

## TODOs

