# Atomic CLI

This note describes a family of related protocols for tools that treat state as a buffer and divide the surface into three categories:
- `init`
- `command`
- `query`

The same model works at the command line proper and inside a virtual command line in a JS runtime or browser shell.

What changes is the carrier:
- the CLI speaks in text
- the virtual command line speaks in objects, usually JSON-serializable ones

What stays the same is the shape of the API:
- a way to begin
- a way to transform state
- a way to inspect state

The protocol has three verbs:
- `defs`
- `messages`
- `validate`

Both forms are meant to be introspectible by agents so the agent can absorb its options before acting. Progressive docs and skills can help disclose the surface over time, not just the immediate command list.
A system one model can take the choice list, pick a full item when one is available, and route a partial item to another model for completion before validate-and-execute.

## Shared model
- Keep world or session state in an atom or similar state holder.
- Treat state as a buffer that can be read, transformed, and replaced.
- `init` creates the starting world or session state.
- `command` changes that state.
- `query` inspects that state without pretending to be the world itself.
- In a CLI, `init` is a top-level constructor surface, while `command` and `query` live under nested subcommands.
- In the virtual form, the same three categories show up as inspectable message types.

## Command line proper
This is the original Atomic CLI shape.

The structure is deliberate:
- `init` is top level
- `legend` is also top level
- `command` is a top-level subcommand for state-changing commands
- `query` is a top-level subcommand for state-inspecting queries

In Cliffy, the tree looks like this in spirit:

```text
sokoban
├─ init <n>
├─ legend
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

That is the Cliffy shape used in `sokoban/cli.js --help`.
It keeps Command-Query Segregation visible in the command tree itself.

- The current state lives in an atom or similar container.
- At any point, `_.deref(atom)` yields the current state.
- A CLI may expose more than one constructor.
- Constructors may use dependency injection.
- This is the CLI version of creating and manipulating objects.
- A command may replace that state, then print the new state as JSON.
- A query may inspect state and print JSON facts.
- The CLI itself does not write files or manage persistence.
- Commands are meant to be piped, captured, or stored by the caller.
- If a command is rejected or any other failure occurs, write the error text to stderr and return a nonzero exit code.
- Use one exit code for usage or validation failures and another for unexpected internal failures.

### Why this shape
- It keeps the program honest about state changes.
- It gives callers a clear snapshot after each command.
- It lets the caller decide how to save or compare state.
- It fits a functional-core / imperative-shell split cleanly.

### Shape of a good CLI
- Separate state-changing commands from read-only queries.
- Make the noninteractive path obvious.
- Keep stdout for successful JSON only.
- Keep stderr for errors and diagnostics.
- Prefer a small set of query shapes that still lets both people and agents understand what is going on.
- Make help match the command structure.
- Keep the segregation visible in the top-level command tree.
- Use examples that show piping and composition.
- Keep the output stable enough for scripts.

## Virtual command line
This is the same model rendered as an inspectable API inside a JS runtime or browser shell.

It is a spiritual sibling of the CLI shape: the same split of concerns, the same state-first view, and the same idea of a top-level constructor surface with nested command and query surfaces. The carrier is different, though, so the layout is object-shaped rather than text-shaped.

### The model
- The shell exposes an inspectable API of message schemas.
- The virtual protocol has three categories:
  - `init`
  - `command`
  - `query`
- The virtual protocol has three verbs:
  - `defs`
  - `messages`
  - `validate`
- A message may be full or partial.
- A partial message is a proper hint, but not yet complete.
- `defs` lists what is available now, with descriptions and schemas.
- `messages` lists the same surface for selection and filtering.
- `validate` checks semantic correctness.
- `$.dispatch` runs a command, but `dispatch` lives in another protocol.
- `_.query` reads a query, but `query` also lives in another protocol.
- Both belong here conceptually, even when their execution lives elsewhere.

### Message protocol
This protocol names the things the system can answer to.
It does not promise a complete plan or option tree.
It gives a useful view of the current surface so an actor can decide what to do next.
The list is a schema of available messages, not just a set of actions.
That fits both humans and agents.

### Message shapes
A message is a JSON object with a stable shape, for example:

```json
{ "type": "move", "details": { "direction": "up" } }
```

A partial message is a real message shape that is not yet ready because it lacks required parts:

```json
{ "type": "move", "details": { "piece": "bishop", "from": "B3" } }
```

In that case, the missing `to` value means the message is partial.

A full message is one that is not partial.
You can derive that by comparing a message to its template.

Examples:
- Sokoban: `direction` may be enough for a full move
- Chess: `from` and `to` may both be required
- Other apps: a message may need several fields, options, or later resolution

### Defs and messages
`defs` and `messages` take the same filters.

Useful filters include:
- `--category init`
- `--category command`
- `--category query`
- `--type move`

`defs` returns the schemas and descriptions of the available messages.
`messages` returns the available messages themselves, grouped or filtered the same way.

The schema that `defs` offers is comparable to a Pi tool call schema: it tells you what kinds of inputs exist, what shape they take, and how to narrow or inspect them before choosing one. It is the structured version of `--help`.
A system one model can read that list as a choice set. If it picks a full message, the shell can validate and dispatch it. If it picks a partial message, another model can flesh it out first.

### Validation
The shell should support a `validate` operation that checks a message without dispatching it.

Recommended shape:
- return `null` when the message is valid
- return an array of issues when it is not

This is semantic validation.
It checks the meaning and fit of the message in the current app state.

Example:

```json
null
```

or

```json
[
  { "path": ["details", "to"], "message": "required" }
]
```

### Harness
The virtual shell often needs a harness that propels the current actor.

The actor may run in one of two broad modes:
- a loop with autonomy, moving toward a version of done that it can detect, either deterministically or probabilistically
- a trigger-driven turn, where one nudge produces one action and may lead to the next turn

The program needs to know who the current actor is.
It also needs to know whether that actor is an agent or may use agentic supports.
That choice shapes whether the shell keeps looping, waits for a nudge, or stops.

### Full check
A cheap check can answer whether a message is full before deeper validation runs.

Recommended name:
- `full`

This check returns a boolean. It only answers whether the message is not partial. It confirms that all required parts are present. It goes no farther than that.

That can be derived from the message template and does not need to be a separate protocol verb.

### Cheap shape check vs deeper validation
A useful split is:
- **shape validation** or **structural validation**: is this JSON shaped like a message?
- **semantic validation**: does this message make sense in the current app state?

If you want a cheap check, `shape validation` or `structural validation` is the usual name.
If you want the richer check that reasons about state and rules, that is semantic validation.

You may also call the cheap check **schema validation** if it is driven by a schema.

## Notes
- The CLI and virtual halves are related, but not the same.
- The CLI half speaks in text and JSON output.
- The virtual half speaks in object schemas and inspectable messages.
- Both divide the surface into `init`, `command`, and `query`.
- Both make the current state the main lens for what is available now.
- Both can feed a system one model first, then a second model when a partial item needs completion.
- `defs` is the structured analogue of `--help`.
- `dispatch` and `query` belong conceptually here, even though each has its own protocol.
