# Browser Reset Transition

## Responsibilities

Presentation-only orchestration for reset, used by [main.js](./main.js.md). Receives slump/hide/reset/show/cleanup effects; no DOM, game rules, or state ownership. Delays live at the UI edge rather than in either client or the game shell.

## Sequence

1. Play the CSS 500ms slump and hold its final frame for another 250ms
2. Fade the board out over 200ms
3. Invoke and await reset through the selected client
4. Stay hidden for 350ms so the existing 300ms position transitions finish
5. Fade back in over 200ms

Undoing a recorded reset uses the inverse presentation: fade out, dispatch and await undo while hidden, settle restored positions, prepare the reversed slump's first frame paused, fade in, then unpause the CSS animation as revival. It uses `animation-direction: reverse`, not JavaScript frame animation. Ordinary move undo retains reverse walking.

Cleanup always runs, including on rejection, so the board is not left hidden. Errors propagate to UI handling. `main.js` suppresses walking and ignores new input during the sequence; it never reloads the page or replaces the client.

`resetTiming` must stay aligned with slump, opacity, and position durations in `main.css`. An injected wait function makes sequencing testable without real animation delays.

## Validation

[Reset tests](./tests/browser-reset_test.js) verify ordering, command completion before settling/fade-in, timing margins, and failure cleanup. Real headless Chrome checks computed animation/opacity, state before/after reset, and suppression of keys pressed during the transition.
