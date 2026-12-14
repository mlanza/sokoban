# Atomic CLI

A specific API pattern for operating on application world state, wherever that state is held. This is not a definition of all CLIs.

The center of the pattern is the shape of the API itself: domain capabilities are exposed only as **commands**, which mutate the world, and **queries**, which report facts about it — command/query separation (CQS). Who holds the world is a separate, secondary choice with two bindings:

- **Stateless:** the caller holds the world value and pipes it into each invocation, capturing the replacement afterward.
- **Stateful:** a daemon holds the world in a session; clients address it by session identity and version token.

The idea is identical in both. A world is held somewhere — you hold it, or a daemon does — and you query it or modify it by command, through the same domain command/query grammar. This repository implements both bindings for Sokoban: [the stateless Atomic CLI](./bin/sokoban.js.md) and [the stateful daemon client](./bin/client-cli.js.md) over [the daemon](./daemon.md).

A CLI that merely runs a one-off task is not necessarily an Atomic CLI, and neither is one that promotes domain verbs into CLI options (see [entry formation](#how-commands-and-queries-are-formed)).

## Defining requirements

An Atomic CLI, in either binding:

- Exposes its domain only as commands that mutate the held world and queries that return facts about it, with that separation visible in its discoverable control surface
- Applies each command to the whole world through the application's atom/component model (`swap`-style), never as partial in-place edits smuggled past the model
- Returns the new whole world after a successful command: the complete replacement value in the stateless binding; in the stateful binding, the recorded events that realize it plus the new version token (or a snapshot, for meta commands)
- Returns facts after a query, never a replacement world, and a query never mutates
- Begins a world by initialization that returns the begun, loaded world (stateless; loading is part of initialization, still recording its loaded event where the model has events) or creates and loads a held session (stateful)
- Makes the identity and version of the world being operated on explicit: the supplied world value itself (stateless), or session id plus credentials plus concurrency token (stateful). Neither binding silently resumes an ambiguous previous world
- Leaves domain logic with the holder of the world: adapters and clients supply command/query data and do not duplicate the application's rules or validation

## Two bindings, one idea

Conceptually, in both bindings:

```text
init                    → begun world (loaded at initialization)
command(world, intent)  → new world          (mutations only)
query(world, question)  → facts              (never mutates)
state(world)            → world + version    (meta-level read, not a query)
```

| | Stateless (caller-held) | Stateful (daemon-held) |
|---|---|---|
| Who holds the world | The caller, between invocations | A daemon session, across invocations |
| How an operation addresses it | The complete world value is the input | Session id + API key address it; a concurrency token names its version |
| Command result | The complete replacement world | Recorded events + new token realizing the new world (snapshot + token for meta commands) |
| Initialization | `init` returns the begun, loaded world | `session new` creates and loads a held session; `session join` joins one bare |
| Concurrency | None inherent; independently supplied worlds are simply separate branches | Optimistic: compare-and-dispatch against the token; a stale command is rejected without mutation |
| Clients | One-shot invocations | Intermittent one-shot clients and long-lived interactive clients share the same session, commands, and events |

Ownership, capture, and persistence remain caller choices in the stateless binding (pipe, file, database, orchestration environment). In the stateful binding the daemon is the holder by design, while durable persistence across daemon restarts is still external to the pattern.

## How commands and queries are formed

Entry is data. A command or query is entered as a verb-first command line whose immediate parameters follow it — `move up right`, `path 3 4`, `status` — and that one grammar is the API in every binding and host:

```sh
# Stateless: the world is piped, the subcommand path carries the words
app command move up right < world.json > world2.json
app query status              < world.json

# Stateful: the same words travel as one quoted string argument to the daemon-held world
client command "move up right" --session-id <id> --api-key <key> --concurrency <tok>
client query "status"          --session-id <id> --api-key <key>

# Interactive: the same words typed at a live session's entry line
move up right
```

Formation rules:

- **The verb leads and its immediate parameters follow it.** `command "move up right"` promotes the verb and its directions to first-order values; in the stateless binding the same words are the subcommand path (`command move up right`).
- **Flags are modifiers or tagalongs, never the driver of the main action.** `--concurrency`, `--session-id`, `--api-key`, `--agent`, and inner modifiers such as a query's own flags modify an action; they do not name it. `--help` is just a flag. A surface that drives domain actions with options (`--move up`, `--status`, `--new`) is the anti-pattern this pattern replaces: it promotes domain concepts into the CLI's option space, making actions more than command data and forking the grammar per host.
- **One canonical grammar per operation.** Legacy alternate spellings (a bare direction, a `--`-prefixed verb typed at an interactive line) are not a second grammar; both bindings and the interactive host accept the same entered forms.
- **The client supplies raw data; the holder validates.** Adapters tokenize and classify at most. Parsing into structured command/query data and validating arity, values, and flags belong to the boundary that holds the world (the reconstituted component statelessly, the daemon statefully), so domain rules exist in exactly one place. This repository keeps one shared canonical parser for the entered grammar (`libs/sokoban/command-line.js`); every host (stateless subcommand path, daemon string, interactive line) accepts the same entered forms through it or its typed equivalent, and validation happens once at the holder.
- **Configure the function, then let it await only the payload.** This is the preferred execution shape, especially for queries. A query's own flags and arguments (`moves --info --illegal`, `path 3 4`, `solve --cache-bust`) and a command's immediate parameters (`move up right`) are configuration: entered once, they *partially apply* the pure domain function, leaving a configured function that awaits only the common input — the dereferenced held world (statelessly the supplied world, statefully the session board). Running a query is therefore deliberately uncomplicated: deref the world, apply the configured function, return its JSON facts. Adapters stop at parsing and configuration; they do not re-implement, wrap, or post-process domain logic. (In `libs/sokoban/command-line.js` this is `configuredQuery(query)(board)`.)
- **`--agent` is a standard flag, accepted even when it currently does nothing.** Every CLI in this repository accepts `--agent` as a reserved invocation marker. A binding whose agent behaviour is presently identical to its human behaviour (the intermittent client: one JSON result, no prompts) still accepts it, because the flag is the agreed pivot point where a binding *may* later diverge — agent-only commands, quieter diagnostics, different defaults — without changing the command/query grammar or the JSON result contract. Accepting a flag with no operative difference today is intentional, not vestigial; removing it would force a breaking surface change the day a binding needs the pivot.
- **Commands divide by what they mutate, and meta commands are still commands.** Ordinary commands change domain state and record events. Meta commands (`undo`, `redo`) operate over the abstraction that holds the world — its history or Journal — rather than the domain event stack; they are commands because they mutate the held world (its cursor), emit no new domain events, and return the resulting snapshot form. `reset` sits with the snapshot-returning forms in current implementations.
- **Queries return facts, including command-shaped facts.** A query may return viable command descriptions or solutions (for example, the move sequence that solves from the current position) without executing them. Query discovery is separate from any state-dependent list of possible commands.
- **Reading the whole held world is meta-level, not a query.** A `state` read returns the world plus its version token, generically across domains; in the stateless binding the caller already holds it. It is not a domain query and consumes no token.
- **Not everything is a domain command or query.** Session and connection lifecycle (`session` create/join, `disconnect`, `ping`, `close`), initialization, help, and interactive-local acts such as `quit` are operational commands. They live apart from the domain model, however the binding's surface presents them; forcing them through `command`/`query` would corrupt the divide.

Keep initialization, commands, and queries visibly separate in the control surface (aliases such as `c`/`q` are welcome):

```text
Stateless                          Stateful
app                                client
├─ init <n>                        ├─ session new                   (create and load)
├─ command (c)                     ├─ command (c) "<command>"       (operational: connect/disconnect…)
│  ├─ move <direction...>          ├─ query (q) "<question>"
│  ├─ reset / next / prev          ├─ state                          (meta-level)
│  │  (undo / redo: see below)     ├─ session join --session-id <id> (join bare)
│  │                               ├─ disconnect / ping / close      (operational)
│  │                               └─ session -i                     (interactive host, same grammar)
└─ query (q)
   ├─ status
   ├─ moves / reachable / path
   └─ pushes / deadlocks / solve
```

`undo`/`redo` appear only where the holder retains the history they move over. The stateful holder retains its Journal, so both bindings' interactive and intermittent stateful surfaces expose them. The stateless holder is reconstituted per invocation from the caller-held world, which carries no Journal between invocations; exposing undo/redo there would require serializing history into the piped world, which is overkill for now — in the stateless binding the caller's own retained previous world values *are* the history (re-piping an earlier capture is the undo). The tree therefore omits them statelessly; this is a holder-capability difference, not a grammar difference.

Application-specific arguments and the complete operation surface belong in each implementation's specification, not in these defining requirements.

## Atom model and functional core

The atom represents the application's world state at the holder. Domain logic computes a replacement whole value; the imperative boundary applies it and dereferences the resulting world (or the events that realize it) for output.
The CLI/daemon is an adapter around those domain operations, not a second implementation of the application rules.
An internal wrapper such as a Journal may coordinate the holder — reconstructed per invocation statelessly, retained across operations statefully — but it does not appear in the world output beyond the history operations that expose its effects.

“Atomic” emphasizes atom/whole-value, `swap`-style operations. The name does not itself promise ACID transactions, durable writes, locking, or atomic updates to a caller's external store. (In the stateful binding, token compare-and-dispatch is atomic relative to other clients of the same session by the holder's contract, not by the name.)

## Output and failure contract

World values, events, and query facts must be machine-readable JSON in this repository's implementations.
A successful no-op command still succeeds as a command: statelessly it returns the complete unchanged world; statefully it is reported as an informational no-change with no events. A failed invocation reports failure and must not offer a successful replacement world or events; the held world is unchanged — the caller retains its previous captured value statelessly, and statefully a stale-token rejection returns a compensating current snapshot and token without applying anything, for reconsideration rather than automatic retry.
Diagnostics must not corrupt the machine-readable result stream. Exact error shapes and exit-code choices belong in each binding's contract.

Adopted failure contract: one JSON diagnostic shape on stderr in both bindings — `{status, code, message}` as the daemon envelope already uses — with stdout reserved for results alone. CLI *parser* errors (unknown option, missing argument, bad value type) normalize into that same diagnostic (`400 invalid-arguments`) rather than a usage wall on a separate exit path, because for agent callers a parse error is an ordinary failure, not a help request; explicit `--help` remains the one human-text path (stdout, exit 0), including combined `--agent --help` at any command level — entry points register help non-standalone for that combination and resolve a help-flagged parse failure to the targeted command's help instead of an error. Process exit codes stay binding-specific inside the shared shape (stateful: `1`; stateless: `64` usage/validation, `70` other) until a single scheme is chosen deliberately — the shape has converged, the codes remain second.

The stateless CLI does not make shell redirection safe automatically. The caller is responsible for avoiding destructive capture patterns and deciding when to replace its stored value.

## Persistence and concurrency

Persistence is optional and external in both bindings. File-backed or database-backed orchestration can use the stateless binding without changing who owns state; a stateful daemon may likewise persist or lose sessions across restarts without changing the command/query API.

Concurrency semantics differ by binding, by design. Stateless worlds may simply be separate branches. A stateful session is a single authoritative held world shared by several clients, so its holder must define stale-state detection and commit semantics: the version token is compared and the command dispatched as one step relative to other clients, and a token alone (like a returned blob or hash) does not prevent lost updates unless the holder enforces that comparison.

Session identity, transport, streaming, and registry concerns of the stateful binding belong in [daemon.md](./daemon.md), not in the defining requirements above. The genuinely shared core — command/query formation, the atom model, and the output/failure divide — is what this document defines.

## Repository implementation

- Stateless: [Sokoban's Atomic CLI](./bin/sokoban.js.md) in [sokoban.js](./bin/sokoban.js), piping world JSON over stdin/stdout.
- Stateful: [the daemon client CLI](./bin/client-cli.js.md) in [client-cli.js](./bin/client-cli.js) over [the daemon](./bin/sokoban-daemon.js) and [its specification](./daemon.md); the interactive TUI in the same entry point is a second host for the identical grammar.

Each companion owns its exact commands, arguments, output, validation, and exit codes. The generic concept does not require every other CLI in this repository to adopt this model.
