# Actor Model for Sokoban

## Lead
Sokoban moved from a **simple shell component** to a **message-aware actor**.
The key progression was:
1. start with plain functions that mutate state through the shell,
2. add `act` as the public message gate,
3. add `actuate` as the state-transition step,
4. keep an internal **event record** so the game can be replayed from the initial snapshot.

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

### Stage 2: command messages
The next step was to let the shell accept messages.
Commands became the visible input surface.
The shell began to distinguish between:
- a message being received,
- a message being accepted,
- a message producing a state change.

### Stage 3: event actuation
Once commands were vetted, they were turned into events.
That is where the actor idea became real.
A command is not the same thing as an event:
- command = request
- event = recorded fact

### Stage 4: replay
The shell now keeps an event history.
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

- **Imperative shell**
  - message receipt
  - event recording
  - current state ownership
  - browser and CLI wiring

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
- messages became commands,
- commands became events,
- events became replayable history,
- the browser and CLI still share the same actor surface,
- and the code should stay readable by favoring destructuring over helper noise.

That is the whole move in miniature.
