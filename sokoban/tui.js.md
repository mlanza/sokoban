# TUI

## Responsibilities

Interactive terminal front-end for a daemon session: the browser-client model (snapshot attach, live SSE mirror, tracked-concurrency commands) rendered as text views with a fixed bottom entry line. No animation — the whole frame redraws on each state change. The intermittent CLI in [client-cli.js](./client-cli.js.md) is a separate approach and shares only the core commands and daemon transport.

- `tui-views.js` — pure views: world state in, lines out. `boardView` maps fixtures/crates/destinations/worker to glyphs with color, `statusView` reports level/moves/worker/crate progress, `eventView` describes the latest recorded event. No I/O.
- `tui.js` — the shell: alternate-screen lifecycle, Cliffy keypress input (injected in tests), frame composition (views above, entry line pinned to the terminal bottom row), redraw on client change, terminal restore on exit. It knows only the injected client callbacks (`getState`, `onChange`, `act`) and the injected views; arrow keys issue moves immediately and typed lines parse via `parseCommandLine` into the same command shapes the browser issues. Cliffy `@cliffy/ansi` supplies erase/cursor sequences; the alternate-screen and home sequences Cliffy core lacks are the only literal escapes.

The shared interactive client ([daemon-client.js](../clients/daemon-client.js) over the [interactive-client.js](../clients/interactive-client.js) facade) is reused unchanged: each host configures its identity kind at connect time — browser attachments declare `browser/interactive`, the interactive CLI declares `cli/interactive`.

Journey: this layer was designed after the browser interactive client existed, by asking whether that client was tied to browsers enough to block CLI reuse. It was not — facade and transport are host-generic, so the TUI became a second host (terminal instead of DOM) rather than a second client implementation, and the shared modules were renamed accordingly (see [Client Adapters](../clients/interactive-client.js.md)). `client-cli -i` is the only composition point that knows both the CLI flags and this shell; intermittent CLI logic is not shared with it.

## Validation

[TUI tests](../tests/tui_test.js) cover view rendering, command parsing, the shell with a fake client/key stream (redraw, pinned input, restore), and cli/interactive minting through the shared transport. Browser and intermittent CLI suites guard the shared pieces; a spawned-daemon smoke with injected keys proved arrow moves landing through the real transport, and a real-PTY canary in ignored `.work/` spawns the actual `client-cli -i` under a pseudo-terminal and proves on-screen rendering and restore — frame lines must end with erase-to-end-of-line (`ESC[0K`), never whole-line erase after writing, which blanked the screen.

## TODOs

