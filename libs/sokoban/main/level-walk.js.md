# Level Walk

## Responsibilities

The level-change walk routine used by [main.js](../../../main.js.md) through the [Web Transition](./reset.js.md): fade the outgoing board out around the worker, carry him across the level swap, walk him orthogonally to the incoming board's start tile, and fade the new board in around him. Presentation only — it owns no world state, reads no game rules, and records no events. The caller supplies the outgoing and incoming worker tiles plus the level command to perform.

## Plan

`planWalk(from, to)` is pure: an L-shaped orthogonal route, horizontal leg first, then vertical, with signed directions and a Manhattan tile count. Walls are irrelevant because the board is faded out during the walk. `walkDurationMs` prices the walk at `walkTiming.stepMs` (150ms) per tile, capped at `walkTiming.maxMs` (1800ms) so far-apart start tiles on large boards do not stall the transition; `legDurationsMs` partitions that total across legs.

## Effects

`levelWalkEffects({ board, worker, from, to, perform })` returns the effect set `levelTransition` sequences:

1. `hide` records the worker's screen centre and adds `.level-fading` (tiles/crates fade, worker stays — the final-level fade, at transition speed)
2. `perform` detaches the worker node as a `.traveler`, runs the command (the render rebuilds the board without it), reattaches it over the new board at its pre-swap screen spot converted to board-local pixels, and leaves the new board's real worker `visibility: hidden` via `.level-walking`
3. `walk` animates the traveler along the planned legs with inline `left`/`top` transitions and the walk sprite (`animateWalk`), facing horizontal travel, then settles it onto the destination tile's CSS position
4. `show` swaps `.level-walking` for `.level-fading-in` so the new board fades in around the standing traveler
5. `cleanup` removes the traveler, revealing the real worker it exactly coincides with, and clears the phase classes; if `perform` failed before a new worker rendered, cleanup instead restores the traveler as `#worker`

Pixel positions come from bounding rects measured at perform time, so differing board sizes or centring between levels do not offset the walk. The `.traveler` sprite rules in `main.css` mirror `#worker` (the traveler has no id while crossing).

## Validation

[Walk tests](../../../tests/web-level-walk_test.js) cover the plan, timing, and leg animation; [transition tests](../../../tests/web-reset_test.js) cover sequencing inside `levelTransition`. A headless Chrome run sampled a manual `next` and confirmed the traveler crosses with the real worker hidden, the board stays faded until arrival, and the traveler lands pixel-exactly on the real worker before cleanup.
