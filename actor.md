# Actor Model for Sokoban

## Lead
Sokoban moved from a **simple shell component** to a **message-aware actor**.
The key progression was:
1. start with plain functions that mutate state through the shell,
2. move to an `IActor` stage where `act` vets commands, `actuate` records events and applies them, and the shell keeps an internal event record,
3. keep replay available from the initial snapshot plus the event record.

This is now part of the repo’s **functional core, imperative shell** shape:
- the core stays pure and rules-focused,
- the shell handles messages, state changes, and event storage.

## What the API means

The actor API has two parts:

### 1. `act(command)`
The command-facing entry point.
It vets the message before anything changes.

- checks the command type
- checks that required details are present
- rejects invalid commands early
- keeps command handling separate from state mutation

### 2. `actuate(event)`
The event-facing transition step.
It applies a verified event to state and records it.

- converts a valid message into a past-tense event
- appends that event to the internal record
- rebuilds current state from the initial snapshot plus the event list

## Event record

The shell keeps an in-memory event list.
That list is the story of play.
It is what makes replay possible without replaying commands.

For Sokoban, the first MVP events are past tense:
- `moved`
- `resetted`

The record is intentionally simple:
- start with the initial world
- append events as they happen
- replay by reducing the events over the initial state

## How we got here

### Stage 1: plain shell wiring
The shell only needed to keep a live world and answer the UI.
This was the simpler approach:
- direct function calls
- mutable shell state
- no actor vocabulary yet

That stage is useful because it keeps the game small and testable.
It also gives a clear starting point before adding structure.

### Stage 2: `IActor`
This is the main message-aware stage.
Commands and events belong together here.
The shell exposes the actor API:
- `act(command)` vets the incoming message
- `actuate(event)` records the event and applies it

A command is still a request, and an event is still a recorded fact, but they are both part of the same actor protocol stage.

### Stage 3: replay
The shell keeps an event history.
That gives a clean recovery path:
- initial snapshot + event record = current world
- no command history needed for replay

That is the riper stage of the same pattern.

## Why this fits functional core / imperative shell

This API is key to the repo’s design.
It preserves the split:

- **Functional core**
  - game rules
  - move logic
  - replay logic
  - event-to-state transforms
  - the initial world shape via `init`

- **Imperative shell**
  - message receipt
  - event recording
  - current state ownership
  - browser and CLI wiring
  - no shape invention; `state` comes from `core.init(...)`

The shell is still small, but it now speaks in actor terms.
That gives a clean path from simple state changes to message-driven behavior.

## Baby steps mindset

The work should stay incremental.
Do the smallest useful slice first, then verify it.
For Sokoban, that means:

1. get the simple shell working,
2. add `act`,
3. add `actuate`,
4. store events,
5. replay from events,
6. keep browser and CLI front ends working.

That is the tracer-bullet shape.
Each step should still run and teach something.

## Style note: prefer destructuring over `_.get`

For the actor surface, prefer direct destructuring when the shape is already known.
It is easier to read and more obvious to future readers.

Prefer destructuring local fields over ad hoc property access when the shape is already known.
For example, `const { board } = state;` is clearer than reaching into `state.board` repeatedly.

Prefer:
```js
const { type } = command;
const { direction } = details;
const { initial: seeded = current, events: priorEvents = [] } = current ?? {};
```

Over:
```js
const type = _.get(command, "type");
const direction = _.get(details, "direction");
```

Use `_.get` when the path is genuinely uncertain.
Otherwise, destructure for clarity.

## Memory jog

If we return to this later, remember the shape:

- the shell was upgraded in steps,
- messages became the actor protocol,
- commands and events lived together in `IActor`,
- events became replayable history,
- `core.init(...)` seeds the full world state,
- `state` is the convention for that comprehensive atom value,
- `boot` owns startup fetching and returns raw source for later loading,
- the browser and CLI still share the same actor surface,
- the shell is still a single-session headless component; a future multi-session daemon belongs in [`daemon.md`](./daemon.md),
- and the code should stay readable by favoring destructuring over helper noise.

That is the whole move in miniature.
