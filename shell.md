# Shell

The idea of a reusable, portable headless component—the brains of the operation—with a stable command/query/event contract and composable wrappers. This is a generic design note, not the specification of one application's commands.
Sokoban's implementation is [libs/sokoban/shell.js](./libs/sokoban/shell.js), with its concrete contract and development work in [libs/sokoban/shell.js.md](./libs/sokoban/shell.js.md).

## Two meanings of core

Use explicit names rather than overloading “core”:

- **Functional core**: pure domain rules, transformations, validation, and facts. It decides what is true and computes state transitions
- **Reusable shell component**: the headless operational center that owns live state, coordinates commands, and exposes results/events. It is the basis of operations, but is not itself the pure functional core

The former “stable core” wording referred partly to each. The architectural goal is both a universal functional core and a stable, portable shell API—not a requirement that the stateful component be pure.

## Goal: portability through a stable component contract

The component should survive different hosting contexts and still do its job. Browser, CLI, daemon, job runner, or future front end should not require a different game engine or reinvention of the state lifecycle.
The host may keep the component alive or reconstruct it around a supplied world. Persistence, transport, presentation, and scheduling can differ without changing the meaning of its domain operations.
The headless shell is the operational brain: it provides the dependable component through which callers get work done. The functional core remains the pure domain brain inside that architecture; neither phrase licenses UI wrappers to invent a separate engine.

“Stable” does not mean frozen. It means the component has a clear identity, explicit responsibilities, and a dependable contract, so wrappers do not keep reinventing it.
A good sign is that each layer has one job:

- Functional core owns the rules and computes domain outcomes
- Shell owns live actor state and coordinates its lifecycle
- Wrappers adapt presentation, timing, and how the outside world communicates

## Stable command/query/event model

The component's operational contract follows command/query separation (CQS):

- Commands request changes through the component's defined operations
- Queries inspect state and return facts without changing it
- Recorded events describe what happened; notifications and transport envelopes remain distinct from those records

Different callers should get the same operation meanings and dependable state/event behavior. Configuration and injected dependencies may specialize a use case without making its command model inconsistent or requiring duplicated rules.
Stable means reliable and explicit, not frozen: the contract can evolve deliberately, but a hosting change alone should not reinvent it.
When a wrapper exposes the component through a CLI — especially to agents — follow [[Atomic CLIs]]: one verb-first command/query grammar across hosts, flags as modifiers rather than drivers, holder-side validation, and each binding's specifics kept in its own companion.

## Turtles all the way down

The design aspiration is that all components follow this discipline, not just the innermost game component.
A component can be injected into and wrapped by another component. That outer component can itself expose a stable command/query/event contract, be further configured or dependency injected, and become the basis of another layer.

```text
pure domain logic
  → headless shell component
    → configured/wrapping component
      → UI or communication adapter
```

Each layer has explicit responsibilities and remains stable and reliable for its callers. The principle is compositional; it does not require every layer to expose identical command names or to add unnecessary layers.
The desired result is one reusable engine with multiple compositions, rather than a different engine for every use case.

## Functional core

The functional core is the brains of the domain: it owns rules, transformations, validation, and movement or other business logic.
It should not care whether a browser, CLI, daemon, or session manager is driving the application.
Its functions receive data and return data; state mutation and I/O belong outside it.
For the concrete Sokoban domain, see [Core](./libs/sokoban/core.js.md).

## Reusable shell component

The shell is a universal component around that functional core. Its responsibilities should be explicit:

- Own the live world state
- Accept commands, coordinate validation, and apply pure domain transformations
- Expose state, recorded events, and lifecycle notifications through defined interfaces
- Accept injected behavior, configuration, or small hooks where a hosting concern genuinely varies
- Perform limited orchestration in response to events or callbacks without becoming a second domain engine

Its public contract should not depend on a particular GUI, transport, or harness. Important behavior must not be hidden in wrapper-specific branches.
Private implementation details, such as an undo/redo wrapper, need not leak into the public world-state shape.

State acquisition, level/catalog lookup, selection, and navigation must have an explicit owner. Injection can accommodate different backing stores, but it is a means of portability—not a reason to split one logical operation into unnecessary steps.
The current Sokoban loading and navigation decisions belong in its [Shell companion](./libs/sokoban/shell.js.md), not in a universal list of shell method names.

## Thin wrappers and composition

The UI or other outer adapter configures the component, wires input/output, and specializes edge behavior through data or dependency injection.
It may coordinate small lifecycle steps and presentation timing, but should remain light and defer domain work to the functional core and shell.

The intended division is:

- Functional core decides what is true
- Shell coordinates the next operation and the resulting state lifecycle
- Wrapper decides how the outside world talks to the component

This allows small differences at the edges while keeping the component reusable.
Different UI layers and communication patterns wrap the same operational component. They may be components in their own right, but should adapt the interaction rather than replace the shared engine.
For a multi-session service, the daemon owns session management; the single-session shell stays ignorant of that burden. Sokoban's service design is in [daemon.md](./daemon.md).

## Communication choices and trade-offs

[Communication](./communication.md) explores how software communicates: caller needs, state ownership, request/response versus background work, snapshots versus events, live subscriptions, and the optimizations and trade-offs behind implementation choices.
Those choices shape the adapter and its mechanics. They do not automatically require a different domain engine or a GUI-specific shell.
A stable component contract gives hosts room to choose a suitable communication strategy without silently changing what its operations mean.

## Events, audit, and reconstruction

Recorded events form a perfect chronicle of what happened. Audit and explanation matter in their own right; replay is not the only reason to keep a record.
When replay is promised, the record must contain enough facts to reproduce state from its seed without consulting mutable external sources.
Domain records, lifecycle notifications, and transport messages are different things; adapters may envelope or announce a record without rewriting its meaning.

## Design bias

Prefer universal domain logic, a reusable shell component, thin adapters, configuration/injection over duplicated branching, and small event-driven adjustments over hardcoded wrapper policy.
Avoid duplicating level or business logic in wrappers, letting UI code become a second rules engine, specializing the shell for only one front end, or hiding important behavior outside its contract.

Practical placement rule:

- Game/business rules → functional core
- Live state lifecycle and command coordination → shell
- Wiring, presentation, transport, and small hosting adaptations → wrapper
