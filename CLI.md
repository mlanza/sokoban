# CLI

These concepts are not fully baked.

## Overview

CLIs:
- Stateless CLI: world state lives separately from the CLI and is passed in and out per operation
- Stateful CLI: operations are anchored to a session id so the same state can be resumed over time
- Integrated CLI: already deprecated, but historically useful

CLIs are treated as a universal and simple interface that allow agents to inspect and drive work.

The stateless CLI requires world state but makes no effort internally to keep or recall it. The stateful CLI does keep that anchor, but the storage and transport details are a separate concern.

### Headless Session Manager

It is good to keep the core headless and portable, a headless server surrounding the functional core. It can be a single-session process (e.g. a unique session itself, supporting multiple instances) or it can manage multiple sessions.

It can be
- live
- turn based

Whichever approach, a server may still offer a good way to secure key data.

For a simple app like Sokoban persistence can be the file system.  For a serious app like a CMS that will probably entail a database.

#### Live

The live process can have subscribers and make real-time views possible.  Simple apps won't usually require this.

#### Turn Based

I am trying to write something more akin to serverless, turn-based, where there is no need for a long-running process. It can be on demand just like a serverless function.  This is simpler.

### Adapter Choice

The core libraries stay the same. This is a classic Ports & Adapters question: which edge best suits the mode of interaction?

Ask:

- Is this request-response or background work?
- Is this destined to run in a certain environment (e.g., a harness)?
- Are mutliple actors (front ends) interacting with the same state?
  - If so, how is each kept abreast of change?
- Is the caller human, CLI, browser, other service, or scheduler?
- Who owns the state?
  - client
  - server
  - shared store
- Does state need to survive process death?
- Is the work short-lived or long-running?
- How often will it be called?
- What latency is acceptable?
- Do we need HTTP, CLI, queue, job, or session semantics?
- Do we need a live service or a turn-based run?

If the answers point to:
- immediate response → HTTP server / function
- one-off execution → job / task
- persistent interaction → service / session server
- human or script control → CLI

Regardless, in this model the controls wrap a functional core housing a long-lived or reconstituted, in-memory store.  The interaction use case shapes the adapter and mechanics of the port being implemented.

### Concurrency Checks

Session and app state can be persisted somewhere.  The agent client glimpse can track data becomes stale, something typical of all client-server apps.  Thus, a concurrency model is used to checks whether data has become stale.

Consider that the Atomic CLI returns a single blob of world state. That state is persisted somewhere and can be recreated on subsequent invocations.  From that blob a hash is generated.  It is appended to the state and is grabbed and kept to faciliate concurrency checks.  That hash is sent along with with requests (like an etag) so it can be checked before an operation is applied.  This is a simple concurrency model.

## Stateless CLI

The Stateless CLI works on full world state JSON. While it seeds world state (via `init`), it makes no effort to keep it.

The state is kept outside the CLI and is piped into queries and commands. Queries return facts to inform decisions. Commands return replacement world state. Persistence is an external concern managed by the operator and/or the environment itself. In other words, this is BYOD: bring your own data and manage it yourself.

This is also a loose alias for what I was calling the Atomic CLI: the emphasis is on atomic operations, like `swap`-style updates over a whole value.

The CLI help lists the `init` function and `command` and `query` subcommands which are further divided into the actual commands and queries. This revolves around Command-Query Separation (CQS), a design principle for programs.

Queries are not part of `cmds`. They are always viable, so they do not need to be included in that list.

The categorical split for ops is:
- `init`: begin the world
- `command`: change the world
- `query`: inspect the world

### Sample `--help` Tree

The categorical split around command-query segregation is kept visible:

```text
sokoban
├─ init <n>
├─ command
│  └─ move <direction...>
└─ query
   ├─ status
   ├─ moves
   ├─ reachable
   ├─ path <x> <y>
   ├─ pushes [x] [y]
   ├─ deadlocks
   └─ solve
```

### Persistence Layer

This layer is optional. It may persist world state separately, but that is not what makes the CLI stateless. Server backing is also optional; either CLI can be file-backed, process-backed, or served over the network. The backing model is a separate concern from whether the CLI is stateful or stateless.

## Integrated CLI

I further considered a running app whether desktop or web and allowing an agent inside that app to interact with it.  I was thinking I'd have to model a CLI that it could operate inside the running app.  I've since thought better of that idea, but for the record I want to talk about what it did, in theory.

### `ICommandLine` Protocol

These functions are a necessary part of orchestration layer design, a harness that is integrated into the runtime env:

- `help` - comparable to sending `--help` into a CLI to see what you can do
- `cmds` - returns a list of viable commands given the current state (e.g., legitimate next moves)
- `look` - returns the world state or, potentially, a condensed view of it
- `complete` - is a command complete or, otherwise, partial?
- `validate` - determines whether a command message (e.g. `{"type": "move", "details": {"direction": "up}}`) is valid

#### help

Just like a Cliffy Help provides progressively disclosed info. You can delve further into individual commands.

#### cmds

It is not always reasonable to provide a comprehensive command list. It depends on the option space. In Sokoban, you have 4 directions and so it can be complete.  But in a game like Mexica, the viable moves are massive. This list sometimes returns partial (as hints) along with complete commands.

#### validate

Returns `null` if valid.  Otherwise an array of validation issues.  This is the check that internally happens before a `dispatch`.

The shell should still support a `validate` operation that checks a message without dispatching it.

```json
[
  { "path": ["details", "to"], "message": "required" }
]
```

#### look

One can `deref` an atom. If small, that state can be shared with an agent. If large, it can flood the context window. So think of `look` as a way to condense the world state so the agent can conserve memory.

For example, a human interacting with a screen with a grid might only see 20 rows out of 1000.  If a screen has thousands of related rows, no human can absorb that. They navigate it, filter it, page, etc. before deciding.  The agent needs a lesser view as well.

### Orchestration

There is a clean split between orchestration and the model deciding.  The dev orchestrates some things on behalf of the user (a model).

He initially presents the `help`, a `look`, and the `cmds` available.  As things change, the `look` and `cmds` change too. In effect, the dev facilitates having the model play Zork.  So some of the necessary functions are there for orchestration not for agent command selection.  Take `cmds`.  That command list is both comprehensive (possibilities) and incomplete (some of the commands are partial).  A command list is presented to a system one model like Jev, for example.  Jev, aware some commands are partial, chooses.  If it chooses a complete command, the orchestration layer executes it.  If it choose a partial command, that command is sent to another model which is asked to complete it and that command is validated then executed.

The problem with this layer is that I quickly understood it needed memory (a session list), all of the things build into a harness.  That realization, that one had to build a full harness into the runtime, was a wake up call.  That lead me to rethink the integrated CLI and to turn away from building it into the app.

### Keep It External

I realized keeping the agent outside the app would be better.  It would operate over a headess server api, one that allows a GUI and/or a CLI to introspect and interact with it.  This means a standard external harness (like pi) can run it.  That externality alleviates the serious project and makes the harness a commodity again.  One chooses and uses whatever one makes sense.

The user would still need some way to operate that harness. The user could communicate over a channel that reaches and drives that harness.  That has trade offs.  The user would not get to see the full thought process and actions of the model, unless the user chose to drive the harness directly.  Both are possible.

The reality is the app is now a headless server that both the GUI and CLI interact with. The GUI, however, what the user sees would have to subscribe to updates coming from the CLI.  The user could not be left to looking at stale data.

### Manual Transmission

Memory is the part I have not fully solved yet.  Agents that keep chugging along need memory reclaimed over time. Compaction is not optional; it is part of the work.  This is not usually something a user wants to manage.

It can be automated, like an automatic transmission.  But a manual transmission affords better control.  It can be useful to understand things more deeply to get the better control.

### Following Along

Letting the agent drive the CLI does not mean the human GUI must mirror every move on its own.  It is possible to animate the agent's actions, make the work feel collaborative, but that animation layer will be complex to build.  This is nice to have, but something to initially defer.  The only necessity is the GUI keeps the data current.

## Stateful CLI

The Stateful CLI sits on top of an identifiable session.

It does not stay live. It is turn based. It is persistent in the sense that the same state can be resumed and advanced over time. That makes it a good fit for keeping state that develops over turns. It implies the data management is already provided; this is not BYOD.

A stateful CLI requires a session id. That id is the anchor that identifies which state is being worked on.

Since state can change while someone is looking at it, it can become stale. In a shared session, updates may come from a human, an agent, or both. Without some way to subscribe to changes, a view can go stale. That is not a corner case. It's normal.

It can be useful to keep a separate admin tool (CLI) for managing sessions.

### Session State

The idea behind an integrated CLI was that collaboration was orchestrated inside the same runtime environment, inside the app itself. So it brought the CLI API into that space instead of a separate text shell. It spoke in objects instead of text. But that was before I understood the need for the full harness. The better way of sharing is tracking a session and persisting and recalling app state.

Agents were meant to operate turn-based, non-blocking CLIs. Thus, the CLI is not a real-time view, but a glimpse. It is possible to write processes that subscribe to state change and allow operations to be hooked into these triggers. Keeping real-time views is a harder problem. It is cheaper to use concurrency hashes. This approach requires no subscription layer, no events.
