# Shell

## Responsibilities and boundaries

One-session headless component owning an atom holding the core Journal (via `aggregate(seed)`), command dispatch, subscriptions, and lifecycle notifications. The shell never operates on the Journal directly — only core `act` does. [Shell](../../shell.md) owns the generic component contract. Pure transformations belong in [Core](./core.js.md), file I/O in the injected [load adapter](./load.js), browser presentation in [main.js](../../main.js.md), and session/transport management in the daemon. CLI and daemon hosts expose this component under [[Atomic CLIs]]; their companions own the binding specifics.

## Commands and events

`load` reads/structures levels and their collection title through its adapter and actuates one `loaded` event that also installs the active board. `next`/`prev` record `selected` and establish the chosen level's starting board. Moves record `moved`; compaction records `compacted`. No-op moves/navigation/compaction add no revisions or events. Rejected operations leave state/history unchanged. Recorded events carry no generated ids — they are the record, identified by position; transport-level dedupe uses frame sequence numbers (see the daemon), not event identity.

Recorded events reproduce their world transitions without file access. Worlds retain the loaded collections inside event payloads, even after top-level compaction. There is no separate `initial` board or boot step. Lifecycle notifications are distinct from recorded events.

`reset` (a core `act` case) rewinds the Journal to its oldest revision — the entire level-entry world, including its event record — clears the abandoned attempt, and produces no new `resetted` record. The shell emits the reset lifecycle notification. The core still folds historical `resetted` events for compatibility.

## Act / actuate protocol

Following the Meeplitis backgammon table, `act`/`actuate` are pure functions in [Core](./core.js.md), used internally over the Journal for swaps. They are not the shell's client surface: the shell exposes only `IDeref`, `ISubscribe`, `IEvented`, and `IDispatch`. Commands arrive via `$.dispatch`; state leaves via `_.deref`. `IActor`, `ICompactible`, and `IRevertible` are not implemented on the shell — exposing them would mirror the internals the shell exists to hide (undo/redo/compact are dispatched commands, not protocol verbs here).

- Core `act(journal, command)` validates against the current world, actuates the built event (each domain case ends by calling core `actuate` over the Journal), and returns the new Journal (the unchanged Journal for an accepted no-op: single blocked move, boundary navigation, repeated compaction). Dispatch is command-agnostic: it performs the `load` effect and otherwise swaps any command — undo/redo/reset included — through core `act` over the Journal; a multi-step move with any blocked step rejects whole in core before anything is recorded. Dispatch returns no state (the `load` case returns a completion promise); produced events are visible in the dispatched world's record, appended by actuation.
- `load` is the one effectful command: the shell fetches levels through its adapter and issues the enriched command through the same core `act` path, mirroring backgammon's dice enrichment. Lifecycle notifications (`load`/`loaded`/`selected`/`reset`) are shell concerns emitted around actuation.
- `undo`/`redo`/`reset` are commands, not events: core `act` folds them as Journal cursor moves/rewind with no recorded event (reset records none; see below).

One deliberate deviation from backgammon's generic actuate: undo policy at a level change is checked dynamically by `undone` against the level-change list instead of being recorded on the event as an `undoable` flag.

## Level-entry checkpoints and Journal

The private atom contains the Journal (concealed in the core; the shell only swaps it through `act`); dereferencing the component or subscribing exposes plain current/prior worlds, never Journal internals.

In the core fold, actuating `loaded` or `selected` creates a new world then flushes the Journal to that world as its sole revision; dispatch swaps the resulting Journal in one step. Successful level entry therefore discards prior undo/redo revisions while retaining the game records preceding entry. Invalid or boundary navigation does not establish a new checkpoint.

Moves and compaction advance revisions using `fmap`. Undo/redo restore complete revisions and event records within the current attempt, without new game events. Unavailable history throws `RangeError` without mutation. The shell's internal undo policy disallows reversing level-entry records; no policy flags are added to events.

Core `act`'s reset case applies `flush(revert(journal))`: revert to the oldest retained revision (level entry), then retain only that revision. It clears **both undo and redo**, even if the board was already pristine after undo. Reset is not undoable, and redo cannot resurrect the abandoned attempt. A subsequent move starts a new attempt.

Compaction remains undoable within an attempt; resetting after compaction restores the entire checkpoint, including its levels and metadata. New state-changing operations after undo discard redo; rejected and no-op game operations preserve it. Reset is an explicit history operation rather than a no-op merely because the board is pristine.

## Transported world seeds

A shell constructed from a transported world starts its Journal at that world as the sole revision — no baseline is reconstructed from its records. Undo cannot cross construction, and reset has no earlier revision to revert to, so a transported world's selection and records are unchanged by reset. Externally held state (the Atomic CLI) thereby loses live-shell reset-to-level-entry semantics across invocations, while a live shell retains its exact entry revision and reset does not perform loading or folding. Folding from a later captured seed requires a history-consistent suffix; a reset that discards records after that capture requires the restored entry snapshot rather than pretending it appended a forward reset event.

## Browser behavior

Browser reset plays CSS death/hold/fade-out, invokes reset while hidden, waits for position slides, then fades back in. These delays belong to the UI, not the shell. Undo after reset is unavailable and silent; the revival path is no longer used. Ordinary move undo still animates reverse walking. Level selection starts fresh history and the browser's automatic progression follows the same rule.

## Validation

- [Journal tests](../../tests/journal_test.js) verify within-level undo/redo, exact checkpoint reset, both histories flushed, pristine reset, compaction restoration, transported-state recovery, and plain subscriptions
- [Boundary tests](../../tests/undo-boundary_test.js) verify load/reload/selection baselines and preserved game records without policy decorations
- [Actuate tests](../../tests/actuate_test.js) verify complete worlds, restored level-entry records, id-less recorded events, and exact reproduction under direct actuation without file I/O
- [Web adapter tests](../../tests/web-client_test.js) compare embedded behavior to the same shell
- Real headless Chrome checks CSS reset, inability to undo/redo reset, new-level boundaries, ordinary history, complete level-1 play, and automatic progression; receipts live in ignored `.work/`

Run `deno task test` and `deno task check-client-cli` from the repo root. The full `check` task also invokes the separate Atomic CLI contract runner.

## TODOs

- TODO Decide what the shell should expose for event/history inspection
- TODO Revisit browser-wrapper requirements only when single-session needs justify shell changes
