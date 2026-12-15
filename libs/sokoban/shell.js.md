# Shell

## Responsibilities and boundaries

One-session headless component owning mutable world state, command coordination, event recording, subscriptions, and private Journal history. [Shell](../../shell.md) owns the generic component contract. Pure transformations belong in [Core](./core.js.md), file I/O in the injected [load adapter](./load.js), browser presentation in [main.js](../../main.js.md), and session/transport management in the daemon. CLI and daemon hosts expose this component under [[Atomic CLIs]]; their companions own the binding specifics.

## Commands and events

`load` reads/structures levels through its adapter and actuates one `loaded` event that also installs the active board. `next`/`prev` record `selected` and establish the chosen level's starting board. Moves record `moved`; compaction records `compacted`. No-op moves/navigation/compaction add no revisions or events. Rejected operations leave state/history unchanged. The shell's single world-event funnel stamps each newly recorded event with a five-character string `eventId` from Atomic's `uid` helper; an event that already carries an ID, such as during direct actuation or transported-world reconstruction, keeps that ID.

Recorded events reproduce their world transitions without file access. Worlds retain the loaded collections inside event payloads, even after top-level compaction. There is no separate `initial` board or boot step. Lifecycle notifications are distinct from recorded events.

`reset` is a Journal-level restart, not an ordinary undoable event. It restores the entire level-entry checkpoint, including its event record, and clears the abandoned attempt. It emits the existing reset lifecycle notification but no new `resetted` record. The core still folds historical `resetted` events for compatibility.

## Act / actuate protocol

Following the Meeplitis backgammon table, `act`/`actuate` are pure functions in [Core](./core.js.md); the shell only holds the world in its atom and operates on it via `swap`. Only an accepted command is actuated.

- Core `act(state, command)` validates against the current world and returns the past-tense event, or `null` for an accepted no-op (singular blocked move, boundary navigation, repeated compaction). The shell's `issue` helper passes accepted events to `_.actuate` and returns the current world unchanged for no-ops; a plural move with any blocked step rejects whole in core before anything is recorded.
- The shell's `actuate(self, event)` is Journal mechanics around the one core `actuate`: it stamps a short `eventId` on newly recorded events (directly actuated events keep theirs; random IDs are a shell fact, not a core one), swaps the pure fold over the Journal in a single step so a reducer rejection records nothing, and flushes when core `checkpoint(event)` is true. Direct `_.actuate` uses this same path, without adapter or file access. There is no replay API; folding records is `actuate` reduced over a seed at the call site.
- `load` is the one effectful command: the shell fetches levels through its adapter and issues the enriched command through the same core `act` path, mirroring backgammon's dice enrichment. Lifecycle notifications (`load`/`loaded`/`selected`/`reset`) are shell concerns emitted around actuation.
- Internal callers use the public protocol verbs (`_.act`, `_.actuate`, `_.undo`, `_.redo`, `_.undone`) rather than private implementations, so protocol dispatch stays the one road in. `ICompactible.compact` delegates to the same `issue` path as the `compact` command rather than routing `act` back through `_.compact`.
- Meta-commands are not events and never actuate: `undo`/`redo` move the Journal cursor through their IRevertible verbs, and `reset` is a Journal restart with no protocol verb and no recorded event (see below).

Two deliberate deviations from backgammon's generic actuate: the shell stamps `eventId` rather than an `undoable` flag, and undo policy at a checkpoint is checked dynamically by `undone` against core's `checkpoint` predicate instead of being recorded on the event.

## Level-entry checkpoints and Journal

The private atom contains Atomic's Journal; dereferencing the component or subscribing exposes plain current/prior worlds, never the Journal.

Actuating `loaded` or `selected` creates a new world then flushes Journal to that world as its sole revision. This applies to command dispatch and direct event actuation. Successful level entry therefore discards prior undo/redo revisions while retaining the game records preceding entry. Invalid or boundary navigation does not establish a new checkpoint.

Moves and compaction advance revisions using `fmap`. Undo/redo restore complete revisions and event records within the current attempt, without new game events. Unavailable history throws `RangeError` without mutation. `IActor.undone` disallows reversing level-entry records; no policy flags are added to events.

Reset applies `flush(revert(journal))`: revert to the oldest retained revision (level entry), then retain only that revision. It clears **both undo and redo**, even if the board was already pristine after undo. Reset is not undoable, and redo cannot resurrect the abandoned attempt. A subsequent move starts a new attempt.

Compaction remains undoable within an attempt; resetting after compaction restores the entire checkpoint, including its levels and metadata. New state-changing operations after undo discard redo; rejected and no-op game operations preserve it. Reset is an explicit history operation rather than a no-op merely because the board is pristine.

## Transported world seeds

A shell constructed from a transported world uses the pure `checkpointWorld` transform to reconstruct the most recent loaded/selected baseline from its records. The transported current world is retained as a later revision when it differs. This preserves reset semantics for the externally state-held Atomic CLI without serializing private Journal history. It does not recreate each lost intermediate undo revision. A seed without level-entry records is itself the baseline.

Live shells retain their exact checkpoint revision; reset does not perform loading or folding. Reconstructed baselines and restored live checkpoints retain world/event consistency under folding. Folding from a later captured seed requires a history-consistent suffix; a reset that discards records after that capture requires the restored checkpoint snapshot rather than pretending it appended a forward reset event.

## Browser behavior

Browser reset plays CSS death/hold/fade-out, invokes reset while hidden, waits for position slides, then fades back in. These delays belong to the UI, not the shell. Undo after reset is unavailable and silent; the revival path is no longer used. Ordinary move undo still animates reverse walking. Level selection starts fresh history and the browser's automatic progression follows the same rule.

## Validation

- [Journal tests](../../tests/journal_test.js) verify within-level undo/redo, exact checkpoint reset, both histories flushed, pristine reset, compaction restoration, transported-state recovery, and plain subscriptions
- [Boundary tests](../../tests/undo-boundary_test.js) verify load/reload/selection baselines and preserved game records without policy decorations
- [Actuate tests](../../tests/actuate_test.js) verify complete worlds, restored checkpoint records, short eventIds on newly recorded events, and ID preservation under direct actuation without file I/O
- [Web adapter tests](../../tests/web-client_test.js) compare embedded behavior to the same shell
- Real headless Chrome checks CSS reset, inability to undo/redo reset, new-level boundaries, ordinary history, complete level-1 play, and automatic progression; receipts live in ignored `.work/`

Run `deno task test` and `deno task check-client-cli` from the repo root. The full `check` task also invokes the separate Atomic CLI contract runner.

## TODOs

- TODO Decide what the shell should expose for event/history inspection
- TODO Revisit browser-wrapper requirements only when single-session needs justify shell changes
