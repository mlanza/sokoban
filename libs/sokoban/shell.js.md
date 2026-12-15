# Shell

## Responsibilities and boundaries

One-session headless component owning mutable world state, command coordination, event recording, subscriptions, and private Journal history. [Shell](../../shell.md) owns the generic component contract. Pure transformations belong in [Core](./core.js.md), file I/O in the injected [load adapter](./load.js), browser presentation in [main.js](../../main.js.md), and session/transport management in the daemon. CLI and daemon hosts expose this component under [[Atomic CLIs]]; their companions own the binding specifics.

## Commands and events

`load` reads/structures levels through its adapter and actuates one `loaded` event that also installs the active board. `next`/`prev` record `selected` and establish the chosen level's starting board. Moves record `moved`; compaction records `compacted`. No-op moves/navigation/compaction add no revisions or events. Rejected operations leave state/history unchanged. The shell's single world-event funnel stamps each newly recorded event with a five-character string `eventId` from Atomic's `uid` helper; an event that already carries an ID, such as during replay or transported-world reconstruction, keeps that ID.

Recorded events reproduce their world transitions without file access. Worlds retain the loaded collections inside event payloads, even after top-level compaction. There is no separate `initial` board or boot step. Lifecycle notifications are distinct from recorded events.

`reset` is a Journal-level restart, not an ordinary undoable event. It restores the entire level-entry checkpoint, including its event record, and clears the abandoned attempt. It emits the existing reset lifecycle notification but no new `resetted` record. The core still reduces historical `resetted` events for replay compatibility.

## Act / actuate protocol

The shell follows the IActor pattern of the Meeplitis backgammon table: `act` issues a command, and only an accepted command is actuated.

- `act(self, command)` validates and translates; it never folds state itself. Event commands (`load`, `move`, `compact`, `next`, `prev`) build a past-tense event — enriching it from effects where needed, as when `load` obtains levels through its adapter — and pass it to `_.actuate`. A no-op singular move, boundary navigation, or repeated compaction returns the current world without actuating; a plural move with any blocked step rejects whole before actuating.
- `actuate(self, event)` trusts the event. It stamps a short `eventId` on newly recorded events (replayed events keep theirs), folds the event through the pure core reducer `actuateWorld` into the Journal in a single swap so a reducer rejection records nothing, and flushes the Journal when the event is a level entry. Direct `_.actuate` replay uses this same path, without adapter or file access.
- Internal callers use the public protocol verbs (`_.act`, `_.actuate`, `_.compact`, `_.undo`, `_.redo`, `_.undone`) rather than the private implementations, so protocol dispatch stays the one road in.
- Meta-commands are not events and never actuate: `undo`/`redo` move the Journal cursor through their IRevertible verbs, and `reset` is a Journal restart with no protocol verb and no recorded event (see below).

Two deliberate deviations from backgammon's generic actuate: the shell stamps `eventId` rather than an `undoable` flag, and undo policy at a checkpoint is checked dynamically by `undone` against the checkpoint event types instead of being recorded on the event. That single `checkpointTypes` list drives both the flush in `actuate` and `undone`, so the boundary lives in one place.

## Level-entry checkpoints and Journal

The private atom contains Atomic's Journal; dereferencing the component or subscribing exposes plain current/prior worlds, never the Journal.

Actuating `loaded` or `selected` creates a new world then flushes Journal to that world as its sole revision. This applies to command dispatch and direct event replay. Successful level entry therefore discards prior undo/redo revisions while retaining the game records preceding entry. Invalid or boundary navigation does not establish a new checkpoint.

Moves and compaction advance revisions using `fmap`. Undo/redo restore complete revisions and event records within the current attempt, without new game events. Unavailable history throws `RangeError` without mutation. `IActor.undone` disallows reversing level-entry records; no policy flags are added to events.

Reset applies `flush(revert(journal))`: revert to the oldest retained revision (level entry), then retain only that revision. It clears **both undo and redo**, even if the board was already pristine after undo. Reset is not undoable, and redo cannot resurrect the abandoned attempt. A subsequent move starts a new attempt.

Compaction remains undoable within an attempt; resetting after compaction restores the entire checkpoint, including its levels and metadata. New state-changing operations after undo discard redo; rejected and no-op game operations preserve it. Reset is an explicit history operation rather than a no-op merely because the board is pristine.

## Transported world seeds

A shell constructed from a transported world uses the pure `checkpointWorld` transform to reconstruct the most recent loaded/selected baseline from its records. The transported current world is retained as a later revision when it differs. This preserves reset semantics for the externally state-held Atomic CLI without serializing private Journal history. It does not recreate each lost intermediate undo revision. A seed without level-entry records is itself the baseline.

Live shells retain their exact checkpoint revision; reset does not perform loading or replay. Reconstructed baselines and restored live checkpoints retain replayable world/event consistency. Replay from a later captured seed requires a history-consistent suffix; a reset that discards records after that capture requires the restored checkpoint snapshot rather than pretending it appended a forward reset event.

## Browser behavior

Browser reset plays CSS death/hold/fade-out, invokes reset while hidden, waits for position slides, then fades back in. These delays belong to the UI, not the shell. Undo after reset is unavailable and silent; the revival path is no longer used. Ordinary move undo still animates reverse walking. Level selection starts fresh history and the browser's automatic progression follows the same rule.

## Validation

- [Journal tests](../../tests/journal_test.js) verify within-level undo/redo, exact checkpoint reset, both histories flushed, pristine reset, compaction restoration, transported-state recovery, and plain subscriptions
- [Boundary tests](../../tests/undo-boundary_test.js) verify load/reload/selection baselines and preserved game records without policy decorations
- [Replay tests](../../tests/replay_test.js) verify complete worlds, restored checkpoint records, short eventIds on newly recorded events, and ID preservation during replay without file I/O
- [Web adapter tests](../../tests/web-client_test.js) compare embedded behavior to the same shell
- Real headless Chrome checks CSS reset, inability to undo/redo reset, new-level boundaries, ordinary history, complete level-1 play, and automatic progression; receipts live in ignored `.work/`

Run `deno task test` and `deno task check-client-cli` from the repo root. The full `check` task also invokes the separate Atomic CLI contract runner.

## TODOs

- TODO Decide what the shell should expose for event/history inspection
- TODO Revisit browser-wrapper requirements only when single-session needs justify shell changes
