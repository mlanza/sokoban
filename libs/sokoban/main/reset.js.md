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

## Level-change walk

When the incoming board's worker start tile is known before the command runs (pure selection data in the world snapshot, via core `selection`), `main.js` hands `levelTransition` the walk effects from [level-walk.js](./level-walk.js.md) instead of the plain fade, for `next` and `prev` alike — including automatic progression after a solve. The sequence is: fade the outgoing board's tiles and crates out around the still-visible worker (150ms, as in the final-level fade but quicker), detach the worker node and run the level command, reattach it as a hidden-board traveler over the new board at the screen spot it occupied before the swap (the new board's real worker stays visibility-hidden), walk it orthogonally — horizontal leg, then vertical — to the incoming start tile (`150ms` per tile, capped at `1800ms`), then fade the new board in. Cleanup removes the traveler, revealing the real worker it exactly coincides with, so the hand-off is seamless. If the destination tile cannot be known ahead, level changes fall back to the plain whole-board fade above. The walk is presentation choreography only; no traveler position enters world state or the event record.

Cleanup always runs, including on rejection, so the board is not left hidden. Errors propagate to UI handling. `main.js` suppresses walking and ignores new input during the sequence; it never reloads the page or replaces the client.

`resetTiming` must stay aligned with slump, opacity, and position durations in `main.css`; the walk's per-tile timing lives in `level-walk.js` (`walkTiming`) and its phase classes in `main.css` (`.level-fading`, `.level-walking`, `.level-fading-in`, `.traveler`). An injected wait function makes sequencing testable without real animation delays.

## Validation

[Transition tests](../../../tests/web-reset_test.js) verify reset and level-change ordering, command completion before settling/fade-in, timing margins, and failure cleanup, including that a walk replaces the fixed settle. [Walk tests](../../../tests/web-level-walk_test.js) verify the orthogonal plan, duration scaling/cap, and leg animation against a fake element. Real headless Chrome checks computed animation/opacity, state before/after reset, suppression of keys pressed during the transition, and — for the walk — the traveler crossing between boards with the real worker hidden, landing exactly on its tile before cleanup.
