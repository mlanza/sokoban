# Level Walk

## Responsibilities

The level-change walk routine used by [main.js](../../../main.js.md) through the [Web Transition](./reset.js.md): fade the outgoing board out around the worker, load the next board ghosted, walk him to its start tile, and fade it in around him. Presentation only — it owns no world state, reads no game rules, and records no events. The caller supplies the outgoing and incoming worker tiles plus the level command to perform.

## Model

The character walking is the incoming board's real `#worker`, driven exactly as a keypress drives him: one tile at a time along `left`/`top` (the existing CSS transitions), the `walk` sprite class, and `data-facing`, settling onto `data-x`/`data-y` at the destination tile. The only difference from play is that the board is faded (`.fade`), so every object is ghosted and collision is impossible — no move is ever submitted to the shell. The route is a plain orthogonal L from `planWalk`: horizontal leg first, then vertical, expanded to tile-sized pixel steps by `walkPxSteps`. Steps pause `walkTiming.stepMs` (250ms), shortened toward `walkTiming.maxMs` (1800ms) total on long walks; the final step gets the remainder of its 300ms CSS glide before fade-in. Two `walkTiming.holdMs` (500ms) standstills bookend the walk: one after the board finishes fading out, while he stands on the faded board before the load, and one after he arrives and stops, before fade-in.

## Sequence

`levelWalkEffects({ board, worker, from, to, perform })` returns the effect set `levelTransition` sequences. Both phase classes live on `#board`, whose class list survives the innerHTML rebuild a level load performs:

1. `hide` records the worker's screen centre and adds `.fade` (tiles/crates fade out, the worker stays standing where he solved/finished) plus `.level-walk`, which snaps the board's own `zoom`/`transform` transitions for the duration of the walk — the incoming board may render at a different size tier, and an animating board zoom (or a `fitBoard` re-measure of its transient rect) would visibly shift the board under the walking worker. The snap lands at load, while faded and hidden, so it is never seen; cleanup removes the class once values are final
2. `perform` first holds for 500ms (the post-fade standstill), then adds `.no-dude` *before* running the command, so the old worker vanishes and the new board's worker is born hidden at his start tile (he can never flash at the destination). Immediately after the load, still hidden, he is moved to the exact pixel spot he faded out from (`entryPx` — fractional board-local px, not snapped to a tile, since a tile snap on a different-sized board would displace him by up to half a tile) with transitions suppressed for that one reposition, and `.no-dude` is removed — he appears where he just stood, on the still-faded board
3. `walk` steps him tile by tile to the destination, settles his final glide, and holds for 500ms
4. `show` plucks `.fade` for `.fade-in` — the board fades in around the standing worker
5. `cleanup` clears the phase classes

Entry placement uses bounding rects measured at perform time, so differing board sizes or centring between levels do not offset his reappearance; pixel stepping keeps that exactness until he settles onto the destination tile, where the px position and the `data-x`/`data-y` position coincide. If no worker renders, `walk` is a no-op and cleanup still restores a visible board.

## Validation

[Walk tests](../../../tests/web-level-walk_test.js) cover the plan/steps, step timing, entry placement, and the effect sequence against fake elements (500ms holds bookending the walk, worker hidden before load, repositioned hidden, stepped to the destination). [Transition tests](../../../tests/web-reset_test.js) cover sequencing inside `levelTransition`. Headless Chrome runs sampled manual `next` and `prev` every 80ms: one worker, continuous tile-by-tile motion, board at opacity 0 until arrival, fade-in only once he stands on the start tile — and reset behavior unchanged.
