# TUI

## Responsibilities

Interactive terminal front-end for a daemon session: the browser-client model (snapshot attach, live SSE mirror, tracked-concurrency commands) rendered as text views with a fixed bottom entry line. No animation — the whole frame redraws on each state change. The intermittent CLI in [client-cli.js](./client-cli.js.md) is a separate approach and shares only the core commands and daemon transport.

- `tui-views.js` — pure views: world state in, lines out. `boardView` maps fixtures/crates/destinations/worker to glyphs with color, `statusView` reports level/moves/worker/crate progress, `eventView` describes the latest recorded event. No I/O.
- `tui.js` — the shell: alternate-screen lifecycle, Cliffy keypress input (injected in tests), frame composition (views above, entry line pinned to the terminal bottom row), redraw on client change, terminal restore on exit. It knows only the injected client callbacks (`getState`, `onChange`, `act`) and the injected views; arrow keys issue moves immediately and typed lines parse via `parseCommandLine` into the same command shapes the browser issues. Cliffy `@cliffy/ansi` supplies erase/cursor sequences; the alternate-screen and home sequences Cliffy core lacks are the only literal escapes.

The shared interactive client ([daemon-client.js](../clients/daemon-client.js) over the [interactive-client.js](../clients/interactive-client.js) facade) is reused unchanged: each host configures its identity kind at connect time — browser attachments declare `browser/interactive`, the interactive CLI declares `cli/interactive`.

## Validation

[TUI tests](../tests/tui_test.js) cover view rendering, command parsing, the shell with a fake client/key stream (redraw, pinned input, restore), and cli/interactive minting through the shared transport. Browser and intermittent CLI suites guard the shared pieces.

## TODOs

- TODO Wire `client-cli -i` to this shell as a separate composition path
- TODO Exercise the real TTY path manually against a live daemon and record receipts in ignored `.work/`
