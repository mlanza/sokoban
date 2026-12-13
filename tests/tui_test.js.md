# TUI Tests

## Coverage

Pure view rendering (board glyphs, status facts, last-event description, missing board), command-line parsing for the same command shapes the browser issues, and the terminal shell driven by a fake client and fake key stream (arrow moves, typed commands, bottom-pinned input, redraw on state change, alternate-screen restore). A shared-transport test proves the daemon client mints a `cli/interactive` identity when configured for the CLI instead of `browser/interactive`.

## Validation

`deno task test` runs these tests. Real-terminal behavior is exercised manually against a live daemon session; exploratory receipts live in ignored `.work/`.

## TODOs

- TODO Exercise the real terminal path (Cliffy keypress over a TTY) against a spawned daemon in manual checks
