# Browser Client Tests

## Coverage

Config defaults and explicit dynamic selection, historical level/range behavior, partial/conflicting input rejection, ready state/subscriptions, async command completion, current/prior identity, and cleanup.

The embedded adapter is compared to a directly hosted shell through move, undo/redo, reset, and navigation. A clearly injected read-only daemon fixture validates the same public shape and rejects unsupported writes. Normal daemon selection rejects as not yet implemented, never silently falling back to embedded play.

## Validation

`deno task test` runs these tests. Real browser keystroke/rendering evidence is exploratory and kept under ignored `.work/`.

## TODOs

- TODO [#A] Cover daemon SSE frame parsing, event application, eventId deduplication, snapshot replacement, and cleanup with fake fetch
- TODO [#A] Assert real daemon attachment starts from the existing session snapshot without loading or resetting it
- TODO [#B] Prove a CLI move updates the attached browser mirror while another session remains unchanged
- TODO [#B] Prove a browser move updates daemon snapshots and admin atom inspection agrees
