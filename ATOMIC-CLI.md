# Atomic CLI

## TODO

[ ] Create a headless sokoban api
[ ] Build a CLI around that (the other CLI is Atomic because state lives externally)

## Overview

This note describes a small family of protocols for apps that keep state in one place and expose it through short-lived turns.

The core split is still:
- begin the world
- change the world
- inspect the world

But the verbs have shifted.

## Current verb set
The user-facing protocol now has three verbs:
- `help` — help, in the usual `--help` sense
- `cmds` — the viable commands, meaning the side-effecting moves the app can take right now
- `validate` — check whether a proposed message fits the current app rules

Queries are not part of `cmds`.
Queries are always viable, so they do not need to be advertised as candidates for action.
That was the wrong turn before. It blurred the line between things the app can do and things the app can answer.

## Shared model
- Keep the current world or session in an atom or similar state holder.
- Treat state as something that can be read, transformed, and replaced.
- `init` creates the starting state.
- `command` changes that state.
- `query` reads it without pretending to be the world itself.
- In a CLI, `init` is a top-level constructor surface, while `command` and `query` live under nested subcommands.
- In the headless form, the same split shows up as inspectable commands and requests.

## Help and command surface
`help` is the help surface.
It maps to the kind of thing a human expects from `--help`: what exists, what it means, and how to call it.

`cmds` is the command surface.
It presents the currently viable commands — the ones that change state or cause other side effects.

That leaves queries out of the candidate list.
They are always there, so they do not need to be discovered as if they were conditional actions.

That separation feels cleaner and closer to real CLIs:
- help tells you what the tool is
- commands tell you what it can do
- queries tell you what it knows

## Look as a dense peek
I used to think I needed `look` as a raw dump of current world state, basically a `_.deref` of the atom.
That is too blunt for larger worlds.

`look` should mean a compact view, not a full mirror.
It should show the most useful facts and leave the rest behind.

Examples:
- if the world has many tables, `look` might show the first 10 rows from each table
- each table could carry metadata like `{ "displayed": 10, "of": 1000 }`
- large collections could be summarized, sliced, or grouped into a useful scan

The point is a quick, dense peek.
It gives the model a workable view without flooding the context window.
Then the model can use queries to navigate and ask for more detail where needed.

Think of it like a grid on a screen.
A screen does not show everything. It shows enough to steer by.
The model should get that kind of reduction: a useful frame, not the whole warehouse.

## Who does what
There is a clean split between orchestration and model choice.

The dev or shell layer controls things like:
- session state
- the current frame or look
- how help is rendered
- how command candidates are presented
- when a new look is built after a turn

The model controls the next move from what it is handed.
It does not own the loop.
It gets a frame, reads it, chooses, and returns.

A practical first turn might be:
- `look`
- `help`
- `cmds`

That gives the model enough to know:
- what the world looks like in compact form
- what the tool means
- what side-effecting steps are viable now

## Keep It External
The headless turn solved the virtual CLI dilemma.

If the CLI lived inside the running program, it would need a full harness of its own:
- memory
- loop control
- session state
- message routing
- turn management

That is a lot of machinery to bury inside the app itself.
So instead, keep the app headless and let an external agent run beside it in its own harness, whether that harness is pi or something custom.
This separate harness is better than embedding the harness inside the app.

The app becomes the thing being steered.
The harness becomes the thing doing the steering.

The user of the GUI sends messages over a channel.
The harness catches them and passes them along to the external agent.
The agent responds back through the same path.
That keeps the model outside the app runtime, where it can keep its own memory and turn loop without polluting the program.

There is a tradeoff, though.
If the agent is off to the side, the user can lose sight of what it is doing.
That matters.
A user should still have a good sense of the operations the agent ran, not just the final result.

So the system should surface the agent's path in a visible way:
- show the current look
- show the commands it chose
- show the queries it ran
- show the result of each turn

It may even make sense to let the user drive the CLI directly.
That gives a human a straight path when they want it and a mediated path when they do not.

The app is written so it can be steered and monitored from the outside.
That is the point.

## Manual Transmission
Memory is the part I have not fully solved yet.

Agents that keep chugging along need memory reclaimed over time.
Compaction is not optional; it is part of the work.
Usually the user is the one who has to think about it, and that is awkward but real.

One path is to automate it with a trampoline that trims memory as it goes.
That is a fair goal.
But it is a bit like an automatic transmission.
Nice when it works, but not the only sane way to drive.

The manual version is to make memory management visible and deliberate.
The user decides when to compact, what to keep, and what to drop.
That keeps the memory layer honest and gives the operator control when the model starts to get crowded.

So this belongs in the memory management layer, not buried in the app logic.
It is part of the harness work.

## Following Along
Letting the agent drive the CLI does not mean the human GUI must mirror every move on its own.

Without hooks, the agent can page through a large table, jump across screens, or do a run of quiet work without the GUI animating each step.
That is not a bug in the first cut.
It is just the thinness of the outer layer.

If the right hooks exist, the GUI can follow along more closely.
It can show page turns, screen changes, or other visible signs that something happened.
But that is a second layer, not the first job.

The important part now is not full visual replay.
It is that the app can be steered externally at all.

But the GUI cannot go stale.
At minimum it must visibly surface changes so the user is not staring at old data and thinking it is current.
That means basic signs of movement are required, even if the follow-along layer is thin.

In the beginning, the GUI may only need to show that new screens opened or that some background state changed.
That is enough to keep the user oriented.
The rest can stay thin and minimal until there is a real need for more.

Following along in the GUI is a nice enhancement for later.
It is useful, but low priority.

## Session model
A short-lived CLI can still work over a long-lived headless instance.
The CLI call gets a session id for the instance and passes it in on each invocation.

So the shape becomes:
- create or resume a session
- ask for a compact `look`
- ask for `help` when you need help
- ask for `cmds` when you need viable commands
- issue one command per turn
- exit

That fits the Atomic CLI idea better than an interactive loop does.
Agents should not have to cede control of their loop to a TTY.
They need a glimpse, a choice, and a clean end.

## What this buys us
- The app stays headless and portable.
- The model stays outside the app runtime.
- The session object can be managed by the harness, not improvised in the app.
- `look` can stay compact instead of dumping everything.
- `help` stays aligned with help.
- `cmds` stays aligned with side effects.
- Queries stay always available, so they do not clutter the command list.

## CLI shape
The original CLI pattern still makes sense.

A representative tree looks like this:

```text
sokoban
├─ init <n>
├─ help
├─ cmds
├─ look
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

That shape keeps command-query segregation visible.
The command side is the part that matters for `cmds`.
The query side remains available, but not mixed into the command surface.

## Validation
The shell should still support a `validate` operation that checks a message without dispatching it.

Recommended shape:
- return `null` when the message is valid
- return an array of issues when it is not

This is semantic validation.
It checks whether the message makes sense in the current app state.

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

## Notes
- `help` is help.
- `cmds` is viable commands.
- Queries are always viable and should not be smuggled into the command list.
- `look` is a compact peek, not a raw state dump.
- The app should be headless first, then wrapped.
- The model lives outside the app runtime, ideally in a harness like pi.
- The harness owns the loop and memory; the app owns the world.
