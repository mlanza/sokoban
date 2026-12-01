# TODO

This note is the planning stub for the next cut of the Sokoban app shell.

It is intentionally not broken into detailed tasks yet. The point here is to name the shape of the work and the reason for it.

## Goal

Build front end options that share the same basic shape:

- one `index.html` path that can run the core directly, without a headless service
- one path that uses a headless service

The app should still feel like the same system in both cases, not like a massive infrastructural fork.

The front end should support:

- a browser UI
- a CLI client
- multiple simultaneous viewers
- replayable change history for animation
- a thin adapter layer at the edge

## Why

Sokoban is the demo, but it is not the real target.

This is a proof of concept for a more serious app where:

- the core stays stable
- the UI is only one front end
- the same core can run directly in the browser or behind a service
- a CLI can also drive changes
- the server publishes change notices to keep clients honest
- the front end can animate discrete moves, not just snap to final state
- the shape stays familiar even when the deployment model changes

## Shape

The intended shape is:

- **many sessions**
- **one direct-browser mode**
- **one headless-server mode**
- **many clients**
- **stateful core**
- **event log / replayable events**
- **SSE for client notifications** when a service is in play
- **normal HTTP for commands** when a service is in play

## Design note

This is more than a plain request-response API.

A client needs to know about each meaningful side effect so it can:

- animate the move
- stay in sync after a pause
- reconcile if it falls behind
- let both browser and CLI participate without special cases

That implies a replayable event stream, not just a final state snapshot.

## Relation to Atomic

This follows the same general instinct as Atomic:

- keep the core small and direct
- let the browser act like a cheap CLI when possible
- avoid fat adapters

The difference is that this version is a full implementation with a real headless server and SSE-based fan-out to clients.

## Caution

For Sokoban this is likely overkill.

That is fine. The point is to build a miniature version of the communication model that can later be reused in a more serious system.

## Later TODOs

Break this into concrete tasks later:

- server shape
- session state model
- event log
- command handling
- snapshot + replay flow
- SSE subscription
- browser client sync
- CLI client sync
- validation and recovery
