# Atomic CLI

A specific CLI pattern for operating on externally held application world state. This is not a definition of all CLIs.

## Defining requirements

An Atomic CLI:

- Has no retained world state of its own between invocations
- Provides initialization that returns a seed world value
- Accepts a complete world-state value as input to each subsequent command or query
- Reconstitutes that world for the duration of the operation, using the application's atom/component model
- Returns the complete replacement world value after a successful command
- Returns facts after a query, not a replacement world
- Leaves ownership, capture, persistence, and selection of the next input world to the caller
- Does not silently resume a previous world, manage session identities, or persist world state on the caller's behalf
- Preserves command/query separation in its discoverable control surface

A CLI that relies on an internally retained game or a session ID instead of accepting the world value is not this pattern. A CLI that merely runs a one-off task is not necessarily an Atomic CLI either.

## State ownership

The caller brings the world state and keeps the result. The CLI makes no effort to keep or recall it after the operation ends.
The caller may pipe values directly, capture them in files, place them in a database, or pass them through an orchestration environment. Those are caller-owned storage choices, not CLI-managed persistence.
The CLI may read other inputs needed for an operation, such as source files. That does not make it the owner of persisted world state.

Conceptually:

```text
init                    → seed world
command(world, intent)  → replacement world
query(world, question)  → facts
```

The caller must distinguish a command result from a query result: facts cannot be passed on as though they were the next world.

## Atom model and functional core

The atom represents the application's world state during an invocation. Domain logic computes a replacement whole value; the imperative boundary applies it and dereferences the resulting world for output.
The CLI is an adapter around those domain operations, not a second implementation of the application rules.
An internal wrapper such as a Journal may coordinate an invocation, but it does not become persistent CLI-owned state or appear in the world output.

“Atomic” emphasizes atom/whole-value, `swap`-style operations. The name does not itself promise ACID transactions, durable writes, locking, or atomic updates to a caller's external store.

## Control surface

Keep initialization, commands, and queries visibly separate:

- `init`: begin a world
- `command`: change a supplied world
- `query`: inspect a supplied world

For example, a generic help tree could be:

```text
app
├─ init
├─ command
│  └─ <operation>
└─ query
   └─ <question>
```

### Example: Sokoban help tree

An implementation-specific example makes the command/query split concrete. This is illustrative, not a requirement that every Atomic CLI provide these operations:

```text
sokoban
├─ init <n>
├─ command
│  ├─ load
│  ├─ move <direction...>
│  ├─ reset
│  ├─ next
│  └─ prev
└─ query
   ├─ status
   ├─ moves
   ├─ reachable
   ├─ path <x> <y>
   ├─ pushes [x] [y]
   ├─ deadlocks
   └─ solve
```

Application-specific arguments and the complete operation surface belong in the implementation's specification, not the defining requirements of this generic pattern.
A query may return viable command descriptions or planning hints without executing them. Query discovery is separate from a state-dependent list of possible commands.

## Output and failure contract

World values and query facts must be machine-readable; JSON on stdin/stdout is the pattern used in this repository.
A successful no-op command still returns the complete world so the state-piping contract remains intact.
A failed invocation reports failure and must not offer a successful replacement world. The caller retains the previous captured world unless it explicitly chooses otherwise.
Diagnostics must not corrupt the machine-readable result stream. Exact error shapes and exit-code choices belong in each implementation's contract.

The CLI does not make shell redirection safe automatically. The caller is responsible for avoiding destructive capture patterns and deciding when to replace its stored value.

## Persistence and concurrency

Persistence is optional and external. File-backed or database-backed orchestration can use this pattern without changing who owns state.
Concurrency checking is not inherent to the Atomic CLI: independently supplied worlds may simply be separate branches.
If several callers share an authoritative external store, that store or its coordinating boundary must define stale-state detection and commit semantics. A hash/ETag-like token may help, but returning a blob or hash alone does not prevent lost updates.

A daemon that owns live session state is a different boundary. Its specification belongs in [daemon.md](./daemon.md), not in the defining requirements above.

## Repository implementation

[Sokoban's Atomic CLI](./sokoban/atomic-cli.js.md) implements this pattern in [atomic-cli.js](./sokoban/atomic-cli.js). Its exact commands, arguments, output, validation, and exit codes are documented in that companion.
The generic concept does not require other CLI clients in this repository to adopt this model.
