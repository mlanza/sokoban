# Daemon Plan

This repo is **not** designing the shell as the daemon.

The intended shape is:

- the Sokoban **shell** remains a good single-session headless component
- a future **daemon** manages multiple shell instances
- the **session id** lives outside each shell instance
- the daemon is a POC/demo boundary, not a security boundary
- the eventual agent-facing control surface will be a **new CLI**, not the existing one

## Shared picture

This document is the place where we lock the picture down before implementation.
We are **not** working out every detail right now.
We are collecting the outstanding items and answering them before work begins.

The demo story is:

- one shell, many front ends
- agents steer the game(s) through a text client
- humans watch and intervene through a browser client
- the browser can optionally attach to the daemon as an alternate shell via query string or similar
- the shell itself stays uniform and does not care which client is talking to it

## Design intent

Keep the shell small and dependable for one session.
The shell should not care about session management concerns.
Let the daemon own:

- session lookup
- instance lifecycle
- multiplexing across sessions
- any process-level coordination
- the HTTP API and SSE feed that clients attach to

Do not push daemon concerns back into the shell unless they are needed for a single session to work well.
The daemon is expected to support everything required to manage sessions well.

## Startup contract ideas

The daemon is expected to be configured on invocation.
Open questions to settle before implementation:

- how the daemon is launched
  - host / port / base URL
  - whether config comes from args, env, or file
- how sessions are created and named
  - who mints the session id
  - whether the daemon can start with zero sessions
- how the level file is handled at startup
  - current thought: lock in the level file at startup
  - keep the shell focused on the active session, not on catalog discovery for the daemon
- how much browser support belongs in the daemon
  - a browser-facing entry point is required
  - the browser may use query string flags to opt into daemon mode
- whether multiple daemons are allowed
  - likely yes, if they are separately configured and do not collide on ports or storage

## Concerns and ideas

- Keep the daemon a wrapper/orchestrator, not a second engine.
- Keep the shell ignorant of session management.
- Keep the browser client and CLI client both speaking the same shell API through the daemon.
- Preserve the demo value: show a human UI and an agent UI attached to the same contract.
- If persistence is needed later, make it a daemon concern, not a shell concern.
- If the daemon needs shared state or concurrency controls later, those should live at the daemon layer.

## Practical rule

If a change improves one-session correctness, it belongs here or in the shell.
If a change exists mainly because multiple sessions must be managed, it belongs in the daemon layer.
