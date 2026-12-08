# Daemon Plan

This repo is **not** designing the shell as the daemon.

The intended shape is:

- the Sokoban **shell** remains a good single-session headless component
- a future **daemon** manages multiple shell instances
- the **session id** lives outside each shell instance
- the daemon is a POC/demo boundary, not a security boundary
- the eventual agent-facing control surface will be a **new CLI**, not the existing one

## Design intent

Keep the shell small and dependable for one session.
The shell should not care about session management concerns.
Let the daemon own:

- session lookup
- instance lifecycle
- multiplexing across sessions
- any process-level coordination

Do not push daemon concerns back into the shell unless they are needed for a single session to work well.
The daemon is expected to support everything required to manage sessions well.

## Practical rule

If a change improves one-session correctness, it belongs here or in the shell.
If a change exists mainly because multiple sessions must be managed, it belongs in the daemon layer.
