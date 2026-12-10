# Browser Reset Tests

## Coverage

Injected effects and waits prove death/hold precedes fade-out, the reset command is delayed until hidden and awaited, position settling precedes fade-in, and cleanup runs on success or failure. The inverse undo-reset sequence restores state while hidden, fades in on a paused revival frame, then runs the reversed CSS slump. Timing allows existing CSS animation/transition durations to finish.

## Validation

`deno task test`. Actual CSS/DOM behavior is also checked in the exploratory headless Chrome script under ignored `.work/`.
