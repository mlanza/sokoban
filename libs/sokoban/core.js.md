# Core

Responsibilities, specification, design decisions, validation, and remaining development work for the functional core in [core.js](./core.js).

## Responsibilities and boundaries

The functional core is the home of the application's domain logic. All of its functions must be pure: given the same input data, they produce the same result without observable side effects or mutation of caller-owned data.
It defines game data, tile semantics, movement rules, level selection, reset behavior, domain validation, and state-inspecting queries. Domain logic is married to the `act`/`actuate` pair — the whole actor surface: `act(state, command)` validates a command against the current world and translates it into its past-tense event (or `null` for an accepted no-op), and `actuate(state, event)` is the single fold realizing every world event into a new world and recording it. There is no separate replay API; folding a record sequence is `events.reduce(actuate, seed)` at the call site. Domain algorithms may live in focused pure helpers, such as [solve.js](./solve.js), which the core exposes through its public surface.

The atom contains the application's world state. The core is the layer of logic that makes changing that state possible: it receives ordinary data and computes the replacement world value. The [shell](./shell.js.md) owns the atom and performs the swap; the core never owns, dereferences, or updates an atom.
The shell's private Journal does not change this boundary. The shell maps a pure world transformation over Journal, while the core sees only the current world data and an event.

The core has no DOM, browser state, file reading, network access, process wiring, or event-listener dispatch. Random identifiers and timestamps must not be generated here; any such facts needed by a domain transformation must arrive as input data.
Source loading belongs to the injected [load adapter](./load.js). Browser rendering belongs to [main.js](../../main.js), CLI I/O to [sokoban.js](../../bin/sokoban.js) following [[Atomic CLIs]], and mutable coordination/history to [shell.js](./shell.js).

## World-state contract

`init` creates the seed world from supplied configuration. It performs no I/O and produces no corresponding event.
The current seed contains `file`, `level`, `from`, `to`, `prev`, `next`, `source`, `levels`, `board`, and `events`. The file is configuration data, not a request for the core to read it.
A world distinguishes the loaded level collection (`levels`), the active puzzle (`board`), its selected level and navigation facts, and the recorded progression (`events`).

There is no separate `initial` board field. Recorded levels supply the starting board for load, selection, and reset.
Snapshots, HTTP envelopes, concurrency tokens, and client identity are transport concerns outside the core. In particular, the daemon's removal of top-level `levels` from a snapshot is not a change to the core's world model or event record.

## Pure transformations

### Structuring levels

`structureLevel` and `structureSok` transform already-parsed input into game data. Tile and layout helpers make fixtures, worker/crate coordinates, destinations, and board structure explicit. The collection-level `source` and `skin` attributes (top-level `:: Source:` / `:: Skin:` lines) propagate to levels that do not declare their own, and are lifted onto the structured level as `source` / `skin` fields.
`levelAt` obtains a structured, validated starting board. `selection` computes the selected board and previous/next facts within the configured range, returning `null` when no selection is available.
`levelsOf` uses top-level levels when present; a compacted world can recover them from its intact `loaded` record without source-file access.

### World reduction

`actuate(world, event)` is the one fold for every world event; board stepping (whether the worker can walk or push a crate, preserving the board when blocked) is private machinery inside the `moved` realization. It does not own Journal or notifications. `actuate` computes a new world and appends the supplied event to its record:

- `loaded` installs parsed levels and establishes the configured level's board
- `selected` changes the selected level and establishes its starting board
- `moved` advances the active board
- Historical `resetted` records restore the selected level's starting board from levels for compatibility; new shell resets rewind to the Journal checkpoint rather than producing this event
- `compacted` removes the top-level source/level/navigation fields while preserving the event record

`act` owns command intent: moves always carry `details.directions` as an array (often of one; there is no singular form), and `act` trial-composes them against the board reducer (any blocked step rejects a multi-step move whole; a single blocked step is an accepted no-op), decides navigation/compaction no-ops, and rejects unknown commands. `moved` events mirror that array shape. Meta-commands (`undo`/`redo`/`reset`) are Journal operations, not domain commands, and `act` rejects them. Effects arrive as facts inside the command — `load` carries adapter-supplied `levels` — so `act` is pure apart from throwing on rejection.
Invalid domain inputs can be rejected by the pure functions without modifying their inputs. Error-to-HTTP or CLI-output translation belongs outside the core.

### Folding records

Any sequence of recorded events folds through `actuate` (`events.reduce(actuate, seed)`); there is no dedicated replay function. The seed can be the original initialized world or a later captured world followed by only its subsequent events. The invariant is that a seed plus its subsequent perfect event records reproduces the complete resulting world, including its event record, without file access.
Events are not filtered or rewritten to make folding convenient. They contain the facts necessary to reproduce their transitions. Journal reset restores an earlier world together with its matching event record; it does not append a forward reset event.

`checkpointWorld(state)` reconstructs the latest loaded/selected baseline from a transported world's level-entry event prefix, using only pure reduction. It preserves configuration and historical records, restores the entry board/metadata, and performs no I/O. Seeds without a level-entry record remain their own baseline. The shell uses this for externally held world state; live Journal reset simply restores its retained revision.

## Stored move counter

World state contains numeric `moves`, initialized to zero. Successful movement increments its existing value by one; blocked movement leaves it unchanged. No event-history counting is used. Load/selection sets it to zero; Journal undo/redo restores the revision's counter, and checkpoint reset restores zero. Compaction preserves it. The same pure world transition updates the stored counter whether live or folded from records, so both agree.

## Pure queries and domain validation

Queries inspect game data without changing it. The current surface includes `status`, `solved`, `moves`, `reachable`, `path`, `pushes`, `deadlocks`, and `solve`, together with tile, destination, and layout helpers.
Queries return facts or possible command descriptions; returning a command description does not execute it.
`verify` and related domain predicates make game constraints explicit. Process exit codes, authentication, permissions, and transport validation remain outside this layer.

## Design decisions

- Functional core / imperative shell separates calculating a replacement world from committing it to mutable state
- The one pure `actuate` fold serves live event application and folding recorded sequences alike, keeping game behavior independent of browser, CLI, daemon, or other hosting contexts
- The functional core is the pure domain layer, not the stateful reusable component sometimes called a core; the latter's portability contract is described in [Shell](../../shell.md)
- Parsed levels are recorded in `loaded`, so folding records needs neither the source file nor a catalog service
- Loaded levels replace the redundant `initial` board and support reset and navigation consistently
- Navigation preserves progression instead of clearing earlier events
- Undo/redo belong to the shell's Journal, not to domain-event reduction; restored worlds still obey the folding invariant
- `checkpoint(event)` (loaded/selected level entries) is the single source for the history-boundary policy the shell applies when swapping actuated worlds over its Journal
- Purity is about observable behavior: temporary local working data is acceptable, but caller-owned inputs must remain unchanged

## Validation

Run `deno task check` from the repository root. It checks the source, exercises the pure core through folding and shell integration, and verifies the existing CLI contract.

- [Actuate tests](../../tests/actuate_test.js) compare complete worlds after load, moves, selection, reset, and compaction; serialize records; fold from later seeds; and check no-op/rejected-operation behavior
- [Journal tests](../../tests/journal_test.js) verify that restored revisions retain world/event consistency and fold back to themselves
- [Undo-boundary tests](../../tests/undo-boundary_test.js) verify shell policy without adding undo flags to core event records
- [CLI contract checks](../../tests/check-cli-agent.js) exercise the core through the command/query boundary

These checks substantiate current behavior; they are not an exhaustive proof of purity or coverage of every domain query.

## TODOs

- TODO Expand direct core tests for deterministic results and preservation of caller-owned inputs
- TODO Expand focused domain-query coverage beyond existing folding and CLI integration checks
