# TUI

## Responsibilities

Interactive terminal front-end for a daemon session: the browser-client model (snapshot attach, live SSE mirror, tracked-concurrency commands) rendered as text views with a fixed bottom entry line. No animation — the whole frame redraws on each state change. The intermittent CLI in [client-cli.js](./client-cli.js.md) is a separate approach and shares only the core commands and daemon transport.

- `tui-views.js` — pure views: world state in, lines out. `boardView` maps fixtures/crates/destinations/worker to glyphs with color; `spriteBoardView` renders the same board as hazmat half-block sprites (see Views are the plug-in point); `statusView` reports level/moves/worker/crate progress; `eventView` describes the latest recorded event. `interactiveViews(env)` composes the standard stack. No I/O.
- `tui.js` — the shell: alternate-screen lifecycle, raw stdin chunk parsing via Cliffy `@cliffy/keycode` (injected key streams in tests), frame composition (views above, entry line pinned to the terminal bottom row), redraw on client change, terminal restore on exit. It knows only the injected client callbacks (`getState`, `onChange`, `act`) and the injected views. Cliffy `@cliffy/ansi` supplies erase/cursor sequences; the alternate-screen and home sequences Cliffy core lacks are the only literal escapes.

Typing never blocks rendering: change notifications schedule redraws independently of key processing, so external moves appear mid-edit with the partial buffer intact; only command dispatch itself is serialized (one in-flight `act` at a time, in key order). Input is command-driven by default, like the intermittent CLI: typed lines parse via `parseCommandLine` into the same command shapes the browser issues (`move <direction>`, bare directions, `next`, `prev`, `reset`, `undo`, `redo`, `quit`; intermittent flag spellings such as `--move up` are accepted too). Arrow-key moves are opt-in via the shell’s `kbd` option (the CLI’s `--kbd` flag) so keypress play never fights typed entry. Reading whole stdin chunks and parsing every key with keycode keeps fast typing and pasted commands intact; a key-event iterator that emits one key per chunk was observed dropping burst input under a real PTY. The entry cursor is an explicit reverse-video block toggled every 530ms (`CURSOR_BLINK_MS`, disable with `blinkMs: null`); the terminal cursor is left visible at the same position and is never hidden.

There are deliberately no raster images and no animation. Pixel graphics in terminals mean incompatible protocols (Sixel, Kitty, iTerm2) plus image decoding/scaling per frame — disproportionate complexity for a grid board. The glyph board (one colored cell per tile) is the portable rendering; updates appear cell-for-cell on redraw.

## Views are the plug-in point

The TUI is a redrawn view composition, not a widget tree. A **view** is a pure, synchronous function `state → string[]` (lines without trailing newlines; color escapes allowed, cursor positioning is the shell’s job). The shell renders an ordered array of views top-to-bottom, appends its notice and pinned entry line, and redraws the whole frame on every state change — there is no per-view updating, diffing, or layout engine. This is deliberate: whole-frame redraw at board scale is cheap, deterministic, and keeps every view trivially testable as snapshot-in/lines-out.

Plugging in another view is therefore a two-touch change: write the pure function in `tui-views.js`, then insert it into a composition array (`interactiveViews(env)` in the same module is the standard stack: board, status, event). Nothing in the shell, transport, client, or command handling changes when a view is added, removed, or reordered. A view must tolerate a missing board (render a placeholder) and must not mutate state or perform I/O.

The board view has two interchangeable implementations behind that same plug: `boardView` (colored glyphs, always available) and `spriteBoardView` (hazmat half-block sprites from [tui-sprites.js](./tui-sprites.js), selected when the host environment signals truecolor, overridable via `SOKOBAN_TUI_SPRITES=0|1`). The sprite experiment compared half-blocks with quadrant blocks; half-blocks won because quadrants looked horizontally squashed at terminal aspect ratios, and only the hazmat skin is supported (other skins would add generated tables, not new machinery). Raster image protocols (Sixel/Kitty/iTerm2) remain rejected: terminal-specific, and they fight the whole-frame redraw model.

The shared interactive client ([daemon-client.js](../clients/daemon-client.js) over the [interactive-client.js](../clients/interactive-client.js) facade) is reused unchanged: each host configures its identity kind at connect time — browser attachments declare `browser/interactive`, the interactive CLI declares `cli/interactive`.

Journey: this layer was designed after the browser interactive client existed, by asking whether that client was tied to browsers enough to block CLI reuse. It was not — facade and transport are host-generic, so the TUI became a second host (terminal instead of DOM) rather than a second client implementation, and the shared modules were renamed accordingly (see [Client Adapters](../clients/interactive-client.js.md)). `client-cli -i` is the only composition point that knows both the CLI flags and this shell; intermittent CLI logic is not shared with it.

## Validation

[TUI tests](../tests/tui_test.js) cover view rendering, command parsing, the shell with a fake client/key stream (redraw, pinned input, restore), and cli/interactive minting through the shared transport. Browser and intermittent CLI suites guard the shared pieces; a spawned-daemon smoke with injected keys proved arrow moves landing through the real transport, and a real-PTY canary in ignored `.work/` spawns the actual `client-cli -i` under a pseudo-terminal and proves on-screen rendering and restore — frame lines must end with erase-to-end-of-line (`ESC[0K`), never whole-line erase after writing, which blanked the screen.

## TODOs

