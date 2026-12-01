# Command Line Protocol

This note describes `ICommandLine`: a structured, state-aware command protocol for a browser shell or other runtime shell. It is not a text CLI. It exposes a JSON-friendly, command-like surface for humans and agents.

## The model
- Keep world or session state in a core or state holder.
- The shell asks the core what can happen now.
- The shell returns an array of command-shaped objects.
- Those objects may be fully formed or partial.
- The shell validates commands without executing them.
- The shell dispatches only commands that pass validation.

## Command protocol
The word `commands` names a protocol, not a guarantee of completeness.
It means:
- give me a useful sense of what is possible now
- narrow the choice space as much as the current state allows
- return what the app can presently suggest
- include both full commands and partial commands if needed

This is not a promise that the list is exhaustive.
It is a best-effort view of the current action space.

## Full and partial commands
A command is a JSON object with a stable shape, for example:

```json
{ "type": "move", "details": { "direction": "up" } }
```

A partial command is a real command shape that is not yet actionable because it lacks required details:

```json
{ "type": "move", "details": { "piece": "bishop", "from": "B3" } }
```

In that case, the missing `to` value means the command is not ready.

The partial command should still be useful. It should point toward a valid command without pretending to be complete.

Examples:
- Sokoban: `direction` may be enough for a full move
- Chess: `from` and `to` may both be required
- Other apps: a command may need several fields, options, or later resolution

## Validation
The shell should support a `validate` operation that checks a command without dispatching it.

Recommended shape:
- return `null` when the command is valid
- return an array of issues when it is not

## Full check
A cheap check can answer whether the command is full before deeper validation runs.

Recommended name:
- `full`

This check returns a boolean. It only answers whether the command is not partial. It confirms that all required parts are present. It goes no farther than that.

That keeps the contract small and easy to use.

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

## Cheap shape check vs deeper validation
A useful split is:
- **shape validation** or **structural validation**: is this JSON shaped like a command?
- **semantic validation**: does this command make sense in the current app state?

If you want a cheap check, `shape validation` or `structural validation` is the usual name.
If you want the richer check that reasons about state and rules, that is semantic validation.

You may also call the cheap check **schema validation** if it is driven by a schema.

## Dispatch
`dispatch` executes a command after validation passes.

Suggested behavior:
- if validation fails, do not execute
- return the new state or resulting world data on success
- throw or return an error on failure, depending on the runtime style

## AI use
This protocol is meant to help an AI decide what to do next.

A useful flow is:
1. ask for `commands`
2. choose a full command or a partial command
3. if partial, complete it with help from a model or skill
4. run `validate`
5. if valid, run `dispatch`

This makes the protocol useful for both a small model and a larger one.

## Browser shell shape
Inside the browser, the shell can present the protocol in a few ways:
- a single action button
- a guided loop of actions
- an exit state that says the turn is done

The protocol itself does not need to decide that UI. It only needs to describe what can be done, whether it is valid, and how to run it.

## Harness
The harness that runs the protocol needs a trigger.
An actor does not act for no reason; it responds to a nudge.
That nudge may come from a human, a timer, a state change, an event, or another agent.

A trigger starts a turn.
A turn may take one step or several steps.
A turn may use one model or a chain of models.
A turn may end the actor's work, or it may produce another turn later.

In a more free-form program, the harness may run a loop that keeps asking whether more action is needed.
The loop needs a way to decide when the work is done.
That end check may be deterministic or probabilistic.

## Notes
- This is a command discovery protocol, not a full planner.
- It should help reduce the choice set without pretending to solve every case up front.
- It works best when the core keeps the rules pure and the shell handles dispatch and validation.
- It can be used by a browser UI, a CLI-like shell, or an AI loop.
- `commands`, `full`, and `validate` form the prep layer before dispatch happens elsewhere.
