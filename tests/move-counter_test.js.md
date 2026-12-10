# Move Counter Tests

## Coverage

World `moves` starts at zero, increases from its stored value on successful movement, and is unaffected by wall presses. Undo/redo restore the field, compaction preserves it, and reset/level selection return it to zero. Replay preserves world/counter consistency. A world with an existing counter and empty history proves the value is not derived from event-history length.

## Validation

`deno task test`. Exploratory Chrome checks under `.work/` verify the displayed counter, wall presses, history/reset changes, matching Level font, and stationary label when the count gains digits.
