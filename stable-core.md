# Stable Core

This project is aiming for a **stable core** with **thin wrappers**.

## Goal

The game logic should live in the core and feel universal:

- the core is the brains of the operation
- it owns the rules, transformations, validation, and move logic
- it should not care whether it is driven by a browser, CLI, daemon, or future session manager

The shell is a **universal component** around that core:

- it owns live state
- it applies commands and emits events
- it can accept injected behavior, config, or small hooks
- it can do a little orchestration in response to events or callbacks
- but it should not become a second game engine

The UI layer is separate:

- it configures the component
- it wires input/output
- it may use dependency injection or data to specialize behavior
- it may coordinate small steps around the component lifecycle
- but it should stay light and mostly defer to the core and shell
- for the future multi-session daemon shape, see [`daemon.md`](./daemon.md)
  - the shell stays ignorant of session management; the daemon owns that burden

## What “stable” means here

“Stable” does not mean frozen.
It means the core has a clear identity and the wrappers do not keep reinventing it.

A good sign is:

- core owns the rules
- shell owns the live actor state
- wrappers mostly adapt presentation and timing
- each layer has one job

## Design intent

We want the runtime to feel like this:

- the **core** decides what is true
- the **shell** decides what happens next
- the **wrapper** decides how the outside world talks to it

That keeps the component reusable while still allowing small differences at the edges.

## Shell contract

The shell should stay universal and stateful, but its responsibilities should be explicit:

- `boot` may acquire source and seed the actor state, but it should not parse levels or choose a board
- `catalog` is a separate lookup concern: it can resolve the current level and its neighbors from source or another backing store
- `from` / `to` are init-time range controls that let wrappers keep only a level window from source
- `load` installs one level into play and may resolve the current level, neighbors, and any audit/event chronicle through an injected catalog resolver rather than through hardcoded wrapper logic
- `move` mutates only the live board state through the core rules
- `next` / `prev` navigate through the injected resolver when available, with state-based lookup as a fallback
- `compact` is an aid for conserving agent context by dropping bulky catalog metadata when a wrapper wants a smaller live payload; it is not a real-world play command

Wrappers may inject small pieces of behavior, but the shell remains the shared engine they all talk to.

The `events` list is a perfect chronicle for audit and reconstruction; replay is an available capability, not the primary reason the chronicle exists.

## Current bias

Prefer:

- universal core logic
- a reusable shell component
- thin browser/CLI adapters
- config or injection over duplicated branching
- event-driven tweaks over hardcoded wrapper policy

Avoid:

- duplicating level logic in wrappers
- letting UI code become a second rules engine
- making the shell so specialized that it only fits one front end
- hiding important behavior outside the component contract

## Practical rule of thumb

If a concern feels like:

- game rules -> core
- state lifecycle -> shell
- wiring, presentation, transport, or small adaptation -> wrapper

then it is probably in the right place.
