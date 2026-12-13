# Web Transition

## Responsibilities

Presentation-only orchestration for board transitions, used by [main.js](../../../main.js.md). Receives slump/hide/perform/show/cleanup effects for reset and level changes; no DOM, game rules, or state ownership. Delays live at the UI edge rather than in either client or the game shell.

## Sequence

1. Play the CSS 500ms slump and hold its final frame for another 1s
2. Fade the board out over 150ms
3. Invoke and await reset through the selected client
4. Stay hidden for 500ms so the existing 300ms position transitions finish
5. Fade back in over 150ms

Reset restores the shell's level-entry checkpoint and flushes both undo/redo history. Level changes reuse the same fade-out/fade-in sequence without the reset slump. Reset is not undoable, so there is no reset-revival animation. Ordinary move undo retains reverse walking.

Cleanup always runs, including on rejection, so the board is not left hidden. Errors propagate to UI handling. `main.js` suppresses walking and ignores new input during the sequence; it never reloads the page or replaces the client.

`resetTiming` must stay aligned with slump, opacity, and position durations in `main.css`. An injected wait function makes sequencing testable without real animation delays.

## Validation

[Transition tests](../../../tests/web-reset_test.js) verify reset and level-change ordering, command completion before settling/fade-in, timing margins, and failure cleanup. Real headless Chrome checks computed animation/opacity, state before/after reset, and suppression of keys pressed during the transition.
