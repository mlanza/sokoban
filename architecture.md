# Architecture

This repo is in a pretty good place architecturally.

The design goal is a **universal, pure core** with a **universal headless shell** and **thin wrappers**.
The wrappers should configure and orchestrate lightly; they should not become second engines.

## What is working well

- `sokoban/core.js` is the brains.
  - It is the domain logic, full stop.
  - It is 100% pure.
  - It owns the rules, transforms, and validation.
  - It is the part I would want to reuse elsewhere.
- `sokoban/shell.js` is the universal headless component.
  - It owns live actor state.
  - It applies commands.
  - It emits events.
  - It can run in multiple environments: browser UI, CLI, or future session/service wrappers.
  - It can accept injected behavior without losing its identity.
- `sokoban/catalog.js` is a clean adapter.
  - It resolves level data from source.
  - It keeps lookup concerns out of the shell and out of the wrappers.
- `main.js` and `sokoban/atomic-cli.js` are thin enough to feel like drivers.
  - They wire input/output.
  - They supply configuration.
  - They react to events.
- [`daemon.md`](./daemon.md) captures the planned future multi-session wrapper shape.
  - The shell remains a single-session headless component and should not care about session management.
  - A daemon can manage many shell instances later and is expected to provide the session support that work requires.

## What we clarified

A few ideas are now better separated:

- `boot` is startup/lifecycle.
- `catalog` is lookup.
- `load` is level installation.
- `from` / `to` let init-time callers keep only a level window from the source.
- `compact` is an agent aid for conserving context, not a real game action.
- `events` are a perfect audit trail: they show how the state came to be and let us inspect provenance.
  - They are not being treated as the primary replay mechanism right now.
  - `init` seeds the log empty, and `load` can reset it for a fresh level.
- `--agent` is the universal machine-run flag for the CLI.

That separation makes the system easier to read and reason about.

## What still deserves attention

I do not think these are defects, but they are the places I would keep an eye on:

- `sokoban/shell.js` still has a fairly rich lifecycle contract.
  - That is acceptable.
  - But it should stay readable and not accrete more special cases.
- The CLI has an agent-only compact surface.
  - That is intentional.
  - It should remain clearly tooling-oriented, not gameplay-oriented.
- The browser and CLI both rely on the same shell, but their orchestration still differs a little.
  - That is fine as long as the divergence stays light.
- Some of the docs were drifting with the implementation.
  - They are in better shape now, but they should keep pace with the code.

## Notes and references

- [`shell.md`](./shell.md) explains the design intent: a portable shell component with a stable API, a distinct pure functional core, and thin wrappers.
- [`README.md`](./README.md) shows the intended CLI usage and the agent-facing shorthand.
- [`actor.md`](./actor.md) preserves the memory of the shell/actor shape and the rationale behind the current direction.
- [`tests/check-cli-agent.js`](./tests/check-cli-agent.js) is the contract check for the CLI agent shape.

## My read

If this were a college exam, I would call the architecture a strong **A** now.

It is not perfect, but it is coherent:

- the center is stable,
- the edges are light,
- the roles are understandable,
- and the system is still easy to verify.

## Caution

The main thing to watch is not confusion but accidental layer drift:

- do not let convenience logic creep into the wrong layer
- keep the shell readable even as its lifecycle contract stays rich
- keep wrappers thin so they do not become second engines

That is a good place to stop and let the design breathe.
