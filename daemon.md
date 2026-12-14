# Daemon Plan

This repo is **not** designing the shell as the daemon.

The intended shape is:

- the Sokoban **shell** [libs/sokoban/shell.js](./libs/sokoban/shell.js) remains a good single-session headless component and may not need changes for this daemon work
- a future **daemon** [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) manages multiple shell instances
- a future **CLI client** [bin/client-cli.js](./bin/client-cli.js) talks to the daemon
- a future **browser client** [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) talks to the daemon later
- the **session id** lives outside each shell instance
- the daemon is a POC/demo boundary, not a security boundary
- the eventual agent-facing control surface will be a **new CLI file**, not the existing one

## Shared picture

This document is the place where we lock the picture down before implementation.
We are **not** working out every detail right now.
We are collecting the outstanding items and answering them before work begins.

## File map

Use file names as the primary addresses in this spec.
That removes ambiguity about where each responsibility lives.

### Existing files

- [libs/sokoban/shell.js](./libs/sokoban/shell.js) — the headless shell component
- [libs/sokoban/core.js](./libs/sokoban/core.js) — the pure game core
- [main.js](./main.js) — the browser UI wrapper
- [bin/sokoban.js](./bin/sokoban.js) — the existing CLI with externally held world state

### Planned files

- [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) — the daemon entry point
- [bin/client-cli.js](./bin/client-cli.js) — the intermittent CLI client entry point that connects to a daemon and exits after emitting JSON
- [bin/daemon-admin.js](./bin/daemon-admin.js) — the fire-and-forget daemon admin CLI entry point, to be added with the tracer bullet
- `libs/sokoban/main/client-selection.js` — planned browser client selection/composition module used by main.js; embedded and daemon implementations share its client contract
- `daemon-info.md` — optional future protocol notes, if we need them

When this spec says “daemon,” it means [bin/sokoban-daemon.js](./bin/sokoban-daemon.js).
When this spec says “cli client,” it means [bin/client-cli.js](./bin/client-cli.js).
When this spec says “daemon admin,” it means [bin/daemon-admin.js](./bin/daemon-admin.js).
When this spec says “browser client,” it means [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js).
When this spec says “shell,” it means [libs/sokoban/shell.js](./libs/sokoban/shell.js).

## MVP rule

Make the easy, right choice first.

The first version should get traction with a small number of clear choices.
Anything that is not required for the first working path belongs in a deferred section.
Do not broaden the surface area just because it might be useful later.

The demo story is:

- one shell [libs/sokoban/shell.js](./libs/sokoban/shell.js), many front ends
- agents steer the game(s) through [bin/client-cli.js](./bin/client-cli.js)
- operators monitor daemons through [bin/daemon-admin.js](./bin/daemon-admin.js)
- humans watch and intervene through [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) later
- [main.js](./main.js) remains the browser UI entry point and will select a drop-in embedded or daemon client at the composition edge
- [libs/sokoban/shell.js](./libs/sokoban/shell.js) itself stays uniform and does not care which client is talking to it

## Design intent

Keep [libs/sokoban/shell.js](./libs/sokoban/shell.js) small and dependable for one session.
[libs/sokoban/shell.js](./libs/sokoban/shell.js) should not care about session management concerns.
[libs/sokoban/shell.js](./libs/sokoban/shell.js) may not require any changes at all for the first daemon/client cut.
Let [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) own:

- session lookup
- instance lifecycle
- multiplexing across sessions
- any process-level coordination
- the HTTP API and SSE feed that clients attach to
- daemon identity advertisement
- permissions on a session join later; initially all clients have full permissions

Do not push daemon concerns back into [libs/sokoban/shell.js](./libs/sokoban/shell.js) unless they are needed for a single session to work well.
[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) is expected to support everything required to manage sessions well.

### Initial permissions rule

For the MVP, assume every client has full `read`, `write`, and `close` permissions.
No permission-passkeys, permission negotiation, or permission-based restrictions are required initially.
Client identity (`clientId` / `apiKey`) remains separate from permissions.
The passkey-based permissions model is deferred to priority C in the backlog.
Permission flags, passkey fields, restricted observer/writer lifecycles, and permission checks shown below describe that deferred design, not MVP requirements.

## Startup contract

[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) is configured on invocation.
For the MVP, configuration comes from CLI args.
Other config sources may be added later, but they are deferred for now.

### Launch inputs

The initial launch contract should accept CLI flags for the daemon only:

- host
- port

The client owns source choices such as:

- level file
- starting level
- level range (`from` / `to`)

These are not daemon launch args.
They are client-side session inputs that the client sends when it asks for a session.
The client is responsible for deciding which source window to request from the daemon.
The daemon is responsible for loading and running the requested source.
For now, the daemon is assumed to own all source files. Source paths resolve on the daemon's machine: a relative `file` resolves against the working directory unless the session request names `levelDataDir` (the client's `--level-data-dir`), against which it resolves instead; absolute paths and URLs are used as given. Omitting both keeps the default `./level-data/boxxle.sok` resolution.
A files API for listing available source-file choices is deferred until multiple source files exist. The MVP uses the single known source file by default; clients do not upload files.

### Example daemon launch

A realistic MVP launch for [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) could look like:

```sh
deno run -A ./bin/sokoban-daemon.js --host 127.0.0.1 --port 4317
```

Another example for [bin/sokoban-daemon.js](./bin/sokoban-daemon.js), binding a different port:

```sh
deno run -A ./bin/sokoban-daemon.js --host 127.0.0.1 --port 4318
```

These examples show the intended bias:

- a small number of direct flags
- CLI args first
- no config file required for the first working path

### Core startup rule

[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) should be able to start with zero sessions.
Session creation happens after [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) is reachable.
A locally started daemon remains running after the CLI invocation exits. Later invocations connect using its configured address/endpoint.
The daemon manages its own lifetime; CLI process exit does not stop it.
If no daemon address is supplied, the CLI uses the default endpoint `http://127.0.0.1:4317`.
Reuse is based on the configured daemon address/endpoint, including its port.
If a compatible Sokoban daemon is already running at that endpoint, the CLI reuses it rather than starting another.
The CLI confirms daemon identity and compatibility through the initial session connection handshake, not a standalone daemon-info request. If the endpoint is occupied by something else, it reports an error rather than reusing it or silently choosing another port.
Starting through the CLI always returns JSON information that aids future requests, whether the endpoint was explicitly supplied or defaulted, and whether the daemon was newly started or reused.
That information includes the resolved daemon endpoint and daemon identity. The exact startup response shape remains to be defined.
The game CLI does not provide a standalone operation to get daemon info without session attachment. Its initial connection must create or join a session.
Standalone monitoring belongs to [bin/daemon-admin.js](./bin/daemon-admin.js), a separate Deno/Cliffy fire-and-exit CLI. The tracer bullet develops daemon, intermittent client, and admin together. The admin will inspect one endpoint and list running daemons known locally; network-wide discovery remains deferred.
The initial connection response still returns daemon information needed for future requests.
Automatic daemon shutdown after a period of long-term idleness is deferred to the backlog.

### Session creation rule

[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) mints session ids.
Clients do not invent them.
Session ids should be short opaque ids: UUID-like in uniqueness, but small and human-friendly in form.

### Level handling rule

The client decides which level file and window to request.
There is currently only one source file. If the source file is omitted when opening a session, the daemon uses that file as the default.
Requiring an explicit file or returning an error when multiple source files exist is deferred to the backlog.
Omitted range bounds use the selected file's appropriate minimum or maximum level: `from` defaults to the first level and `to` defaults to the last level.
If both are omitted, the requested range is the entire selected file.
The client may also supply `level` to choose the starting level. If `level` is omitted, the starting level is inferred as the first level in the requested range.
Invalid ranges or a starting `level` outside the selected range return an error; the daemon does not silently adjust the values.
That choice belongs to [bin/client-cli.js](./bin/client-cli.js) or [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js), not [bin/sokoban-daemon.js](./bin/sokoban-daemon.js).
[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) should keep [libs/sokoban/shell.js](./libs/sokoban/shell.js) focused on the active session and not on catalog discovery.
When source-file discovery is introduced, it belongs to the daemon's files API, not to the shell.

### Browser support

A browser-facing entry point is required later.
That entry point is [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js).
[main.js](./main.js) remains the UI entry point; the next browser tracer bullets introduce client selection there while preserving embedded behavior.
[libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) may opt into daemon mode through the URL later, but the initial shape should stay simple.

### Example browser/client startup

A browser-attached [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) might be configured like this later:

```sh
deno run -A ./libs/sokoban/main/client-selection.js --endpoint http://127.0.0.1:4317 --permissions read
```

A write-capable [bin/client-cli.js](./bin/client-cli.js) might look like this:

```sh
deno run -A ./bin/client-cli.js session --endpoint http://127.0.0.1:4317 --permissions write --file ./level-data/sokoban-jd.sok --from 1 --to 32
```

If [bin/client-cli.js](./bin/client-cli.js) starts its own local [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) first, the shape is still the same after [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) is up: it connects by URL and then asks for a session.

Notice that [bin/client-cli.js](./bin/client-cli.js) owns the source-window choice (`--file`, `--from`, `--to`).
Those are client decisions, not daemon config.

### Multiple daemons

Multiple daemons are allowed.
For the MVP, each daemon should bind its own port.
Do not plan on shared-port routing yet.

### Discovery rule

[bin/client-cli.js](./bin/client-cli.js) locates [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) by URL.
[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) advertises its identity after connection.

## Interaction Models

### Model declaration

The daemon must know each client's connection model: `interactive` or `intermittent`.
The connection-model handshake field remains to be defined.
Client identity and session attachment are distinct from whether a client process is currently running.
A client identity belongs to one daemon and one session for its lifetime. Once linked, it cannot swap sessions or attach to additional sessions.
Using another session requires a new client identity.
Initial CLI connection requires explicit intent: `session --session-id <id>` to join an existing session or bare `session` to create one.
Neither is inferred by default. The two options are mutually exclusive; supplying neither or both returns an error.
The initial connection request specifies the corresponding existing-session join or new-session creation.
The daemon creates the client identity, permanently binds it to that daemon/session, and returns its API key in the connection response.
The exact handshake endpoint and request/response fields remain to be defined.

### Terminology and design context

This spec keeps the terms **intermittent** and **interactive** for the two connection models.
They correspond to common daemon/API patterns:

- **intermittent** — request–response with optimistic concurrency control
- **interactive** — an initial snapshot followed by a streaming event subscription (server-pushed updates)

These terms describe connection behavior, not whether the caller is a human or an agent. An agent could subscribe to events; a browser could make isolated requests.
The retained client identity is a logical attachment that outlives individual transport connections. Ending a CLI process therefore need not end its daemon-side attachment.

The concurrency SHA is a **concurrency token**, also commonly described as a state version or ETag. Requiring the previous token before accepting a command is a **conditional write**; HTTP's `If-Match` header is a standard example of this pattern, not a chosen wire contract for this spec.

SSE delivery does not itself prevent stale writes. An interactive client can issue a command before receiving another client's latest event.
Concurrency checks are required for intermittent clients initially; extending them to interactive clients is a possible future improvement, not an additional MVP requirement.
The token comparison and state mutation must be atomic relative to other commands, as specified under Intermittent concurrency checks below.

### Incremental implementation order

The first implemented client is the intermittent CLI. The next browser work first establishes interchangeable embedded/daemon adapters and preserves embedded play; full interactive daemon behavior follows in the ordered browser tracer bullets under TODOs.
The existing [bin/sokoban.js](./bin/sokoban.js) is a basis for development, not a firm requirement to copy every command and query.
Build the new CLI incrementally around the next logical operation. Defer deciding its complete command/query surface until those steps make it clear.
Interactive model descriptions and SSE contracts express the intended later design, not requirements for the first intermittent-client slice.

### Intermittent clients: agent-first CLI

[bin/client-cli.js](./bin/client-cli.js) is an agent-first CLI.
Its primary MVP use is to run one operation and exit, not to remain attached as an interactive process.
This supports agents issuing non-blocking CLI operations without keeping a CLI process running.
Intermittent clients do not subscribe to SSE or run a background ping process.
They use snapshots and concurrency-checked commands.

### Interactive clients: long-running connections

Interactive clients remain running and use SSE to receive session updates.
They receive an initial snapshot on open or join, then apply events to their local `state`.
The initial snapshot and subsequent events are sufficient to reconstruct state; normal operation does not require repeated snapshots.
Clients may explicitly request a fresh snapshot at any time. Automatic recovery/resync is deferred to priority C.
The future browser client uses this model. CLI interactive mode will be available through `-i` later and is deferred to the backlog.
SSE applies only to interactive clients; its transport details and event examples appear below.

### Retained identity across CLI invocations

For run-and-exit operation, each invocation supplies `--session-id <id>` to identify the session it will use.
Client identity is retained across invocations. When the CLI initially connects to the daemon, it receives an `apiKey`.
Subsequent invocations supply that `apiKey` along with `--session-id <id>` to use the same client identity; they do not join as a fresh client each time.
Subsequent CLI invocations supply the retained identity token using `--api-key <key>`, together with `--session-id <id>`.
Exiting a run-and-exit CLI invocation does not explicitly disconnect the client. Its identity remains attached to the session and may become idle between invocations.

### Presence, idle status, and reclamation

Any client activity refreshes its presence and reactivates an idle client.
Long-running clients ping the daemon every 30s to indicate they are still present when otherwise inactive.
If the latest client activity (including a ping) is more than 45s old, the client is `idle`.
Between run-and-exit CLI invocations, the retained client becomes idle.
Idle is primarily a signal to the operator listing or monitoring the daemon, not a forced shutdown mechanism.
An idle client does not cause immediate session reclamation. The daemon decides when to reclaim a session, which may be many minutes later; the reclamation policy remains to be defined.

### Explicit disconnect and session close

Process exit is not explicit disconnect for an intermittent client.
Closing or disconnecting requires an explicit operation. A failed request does not automatically disconnect the client or close its session.
Explicit disconnect invalidates the client's `apiKey`; the client must join again before issuing further authenticated requests.
Successful explicit disconnect follows the Unix convention of silence on success: the CLI emits no output and exits `0`; HTTP returns `204 No Content` with no response body.
Idle clients remain attached and block soft session close.
Explicitly disconnected clients do not block soft close, even if their records remain in the registry.
Hard close may close the session regardless of other attached clients.
Closing a session invalidates every client API key attached to that session.
Successful session close is silent in the CLI, with exit code `0`; HTTP returns `204 No Content` with no response body.
The CLI favors quiet success for operations with no result data to report.
Automatic cleanup of stale sessions by the daemon is deferred to the backlog.

### Intermittent concurrency checks

An intermittent client's initial connection returns a snapshot containing full `state`, plus a board-based SHA in the JSON field `concurrency`.
JSON responses use `concurrency` consistently for this token, matching the CLI flag `--concurrency <sha>`.
Snapshot responses, including successful undo/redo, use this shape:

```json
{
  "state": {},
  "concurrency": "abc123"
}
```

The initial connection response also includes daemon, session, and client identity information alongside `state` and `concurrency`.
The same response shape applies whether the daemon was started or reused and whether the session was created or joined.
Successful initial connection returns HTTP `200` for both creation and join.
The initial `state` may be `null`; it does not have to contain an initialized world.

Example initial connection HTTP response (the CLI prints the unwrapped `data` object to stdout):

```json
{
  "error": null,
  "data": {
    "endpoint": "http://127.0.0.1:4317",
    "daemonId": "d3k9p2",
    "sessionId": "s7h1q8",
    "clientId": "c4m8z1",
    "apiKey": "ak_3n9p4",
    "kind": "cli",
    "mode": "intermittent",
    "state": {},
    "concurrency": "74234e"
  }
}
```

When non-null, `state` stands for the dereferenced component state with only its top-level `levels` field removed; event records remain intact.
The concurrency algorithm produces a token even when the initial state is `null`; `concurrency` is not null merely because no board is initialized.
In intermittent mode, the SHA is required for commands that operate the game. The CLI supplies it using `--concurrency <sha>`: the board concurrency token returned by the last snapshot or command.
Such a command that omits it is rejected without applying anything, using HTTP `400 Bad Request` and error code `concurrency-required`.
Queries and session close do not require a SHA.
Only a query that returns the current world-state snapshot includes `concurrency` in its response. Other queries omit it.
The future undo/redo operations are meta commands, but they do require an incoming SHA. On success, they return a full state snapshot plus SHA, not events.
Undo/redo use the same SHA-mismatch behavior as game commands: return an error with a compensating current snapshot and SHA, without applying the operation.
A successful ordinary game command returns an `events` array and `concurrency`, rather than a full snapshot. In most cases the array contains resulting events; it may be empty.

```json
{
  "events": [],
  "concurrency": "abc123"
}
```
A valid no-diff game operation is accepted, not rejected. The core engine detects that nothing changes and does nothing; no events are emitted or returned.
No change is informational error-code messaging, not app-state data. Return no `state`, `concurrency`, or events; HTTP uses `data: null` and an informational error object.
The CLI writes that information to stderr, leaves stdout empty, and exits `0` because the operation was accepted.
Use HTTP status `200` and informational code `no-change`.
The daemon derives the SHA by dereferencing the session atom (`_.deref`) and hashing only its board snapshot, not the full state.
The SHA represents the board, not the atom object, client identity, or event id.
The full loaded level collection held in memory by existing browser/CLI logic is internal runtime data. It must not be included in client snapshots or factored into the concurrency SHA.
The snapshot retains its historical definition: everything inside the component's atom, obtained through `_.deref`.
The daemon massages that dereferenced value for transport: it removes the top-level `levels` field (the loaded level collection) and appends the board-based concurrency token.
The field name is confirmed in [libs/sokoban/shell.js](./libs/sokoban/shell.js), where load actuates the `loaded` record into the atom's `levels` field. If that field is absent, snapshot projection simply leaves it absent.
In the agreed response shape, the remaining dereferenced state is carried under `state`, with the token alongside it as `concurrency`. Other atom fields remain part of the snapshot; the daemon does not invent a separately curated world-state model.
These transport edits do not alter the component's atom.
Preserve command/event response parity with the component: when an operation produces recorded game events, the daemon returns those events rather than substituting a snapshot or inventing replacements, except for explicitly agreed snapshot-returning operations such as undo/redo.
Events must remain replayable and capable of recreating world state. If recorded events cannot reproduce a state change, that is a shell flaw to address, not a reason for the daemon to substitute a snapshot.
Component lifecycle notifications are distinct from recorded game events. `load` records `{ type: "loaded", details: { levels } }` containing parsed levels, and seeded replay reproduces its world-state change without file I/O. Load/loaded lifecycle notifications remain.
Load also establishes the configured level's active board in the same operation. Next/prev produce `selected` records with `details: { level }`. Load and selection establish fresh Journal baselines; reset restores the complete level-entry checkpoint and flushes both undo/redo history, including the abandoned attempt's event suffix. Reset produces no new game event. There is no `initial` field or separate boot step.
Full-world replay covers load, moves, selection, and compaction, with restored checkpoints retaining their matching replayable event records and requiring no file I/O. The tests and shell-owned work are tracked in [shell.js.md](./libs/sokoban/shell.js.md); the daemon preserves these records rather than fabricating events.
Events are historically a perfect record of state and must not be filtered or rewritten to remove level data. Snapshot projection removes only the top-level `levels` field; event payloads remain intact, even if they contain loaded level data.
This also applies to historical records inside the snapshot's `events` field: do not filter or rewrite them. Events are the perfect record wherever they appear.
The daemon may add transport-envelope metadata, such as `sessionId`, without changing the event record.
Level identity is not included in the SHA. Duplicate boards across levels are not a concern for this design.
Before applying a command, the daemon compares the supplied SHA with the SHA of the current board snapshot.
A stale SHA produces an explicit error without applying the command. That error includes a compensating message carrying the current full `state` snapshot and its new board-based SHA, so the client does not need a separate snapshot request.
The returned snapshot and SHA must be captured together so they describe the same point in time.
The client must reconsider the command against the refreshed state rather than automatically retry it with the new SHA.
### Validations

This section collects validation edge cases and reserves their response shapes.
Choose the most specific applicable validation before a generic one. For example, a supplied nonmatching concurrency token uses `concurrency-mismatch`, not generic `invalid-arguments`.
For authenticated requests, API-key validation takes precedence over concurrency validation. If both are invalid, return `401` / `invalid-api-key`, without a compensating snapshot.
A rejected command did not happen: it leaves the board, other game state, and undo/redo history unchanged.
Examples show HTTP envelopes. The CLI prints non-null `data` to stdout, the error portion to stderr, and exits `1` on failure. With `data: null`, stdout is empty.

#### Required concurrency token omitted

Reject the command without applying it.

```json
{
  "error": {
    "status": 400,
    "code": "concurrency-required",
    "message": "A concurrency token is required."
  },
  "data": null
}
```

#### Missing, invalid, invalidated, or wrong-session API key

Reject the authenticated operation. A valid API key supplied with a different session ID than its permanent binding also returns `401` / `invalid-api-key`.

```json
{
  "error": {
    "status": 401,
    "code": "invalid-api-key",
    "message": "A valid API key is required."
  },
  "data": null
}
```

#### Unknown session

```json
{
  "error": {
    "status": 404,
    "code": "session-not-found",
    "message": "The session was not found."
  },
  "data": null
}
```

#### Board concurrency mismatch

A supplied token that does not match, including a malformed token, uses `409` / `concurrency-mismatch`. No separate malformed-token error is required. An omitted required token remains `400` / `concurrency-required`.
Concurrency validation wins over no-change detection: a stale token is rejected before attempting the operation, even if that operation would have been a no-op.
Do not apply the operation. Return a compensating snapshot and its board-based token, captured together. This applies to ordinary game commands and future undo/redo.

```json
{
  "error": {
    "status": 409,
    "code": "concurrency-mismatch",
    "message": "The board has changed."
  },
  "data": {
    "events": null,
    "state": {},
    "concurrency": "abc123"
  }
}
```

#### Soft close blocked by attached clients

Do not close the session. Recovery data lists the other attached clients blocking close, including idle clients but excluding explicitly disconnected clients.

```json
{
  "error": {
    "status": 409,
    "code": "session-in-use",
    "message": "Other clients are still attached."
  },
  "data": {
    "clients": [
      { "clientId": "c8r2p4", "status": "idle" }
    ]
  }
}
```

#### Failed session creation or join

If opening or joining a session fails, report the applicable error and leave state unchanged.
Do not leave a new session or client identity behind, issue an API key, or alter existing session attachments.
Return the applicable validation error rather than introducing a separate creation/join-failure code.

#### Source file not found

A requested source file that does not exist returns HTTP `404 Not Found` with error code `source-not-found`. Failed session creation leaves no session or client identity behind.

```json
{
  "error": {
    "status": 404,
    "code": "source-not-found",
    "message": "The requested source file was not found."
  },
  "data": null
}
```

#### Invalid source range or starting level

Invalid ranges and a starting level outside the selected range return HTTP `400 Bad Request` with error code `invalid-level-selection`, without silently adjusting values.

```json
{
  "error": {
    "status": 400,
    "code": "invalid-level-selection",
    "message": "The requested range or starting level is invalid."
  },
  "data": null
}
```

#### Invalid CLI arguments

All mishandled argument combinations use the generic HTTP-style status `400` and error code `invalid-arguments`. The message explains the particular mistake.
This covers missing required flags, mutually exclusive flags, malformed values, and similar invocation errors when no more specific validation applies.
Unknown commands or queries also use `400` / `invalid-arguments`, with a message naming the unsupported operation. For example, `session new` creates a session and `session join` joins one identified by `--session-id`, never both.
CLI argument validation can fail before any HTTP request: write the error JSON to stderr, leave stdout empty, and exit `1`.

```json
{
  "error": {
    "status": 400,
    "code": "invalid-arguments",
    "message": "Do not combine creating a session with --api-key."
  },
  "data": null
}
```

The example shows the equivalent error/data envelope; CLI stderr contains only the error portion.
Daemon-side validation against actual source contents remains `invalid-level-selection`, distinct from invocation syntax.

#### Configured endpoint occupied by another service

Report an error rather than reusing an incompatible service or silently choosing another port. The exact error code and response shape remain to be defined.

#### Valid command with no board change

This is an accepted no-op, not a validation failure. The core engine detects no difference and does nothing. No events are emitted or returned.
Signal no change through informational error-code messaging, with `data: null`, not a data-channel flag. The CLI writes the information to stderr and exits `0`; stdout is empty.

```json
{
  "error": {
    "status": 200,
    "code": "no-change",
    "message": "The operation made no change."
  },
  "data": null
}
```

### Response transport: HTTP and CLI

HTTP uses a Supabase-style `{ error, data }` envelope. The previously described event and snapshot response shapes are the contents of `data`.
Both transports use the same error object with `status`, `code`, and `message`: `status` is the HTTP classification, `code` is the stable machine-readable reason, and `message` is the human-readable explanation.
CLI stderr retains the HTTP status for parity, while process failure remains exit code `1`.
The data channel is reserved for real application-state data, not miscellaneous signals. Status and error messaging carry other information.
On ordinary success, `error` is `null`. An accepted no-op instead uses an informational error object with `data: null` and is not a failure.
On a concurrency mismatch, `error` describes the failure and `data` contains the compensating snapshot and concurrency token, with `events: null` to make the absence of command events explicit.
There is no extra compensating `message` wrapper.

Example HTTP concurrency-mismatch response:

```json
{
  "error": {
    "status": 409,
    "code": "concurrency-mismatch",
    "message": "The board has changed."
  },
  "data": {
    "events": null,
    "state": {},
    "concurrency": "abc123"
  }
}
```

Concurrency mismatches return HTTP `409 Conflict`.
The CLI translates the same logical error/data split into separate output streams:

- stdout contains the JSON `data` payload, without a `data` wrapper
- stderr contains the JSON error portion as `{ "error": ... }` when an error occurs
- CLI success returns exit code `0`; every CLI failure returns exit code `1`. Informational error-channel messages, such as an accepted no-op, may accompany exit `0`
- the JSON error code identifies the specific failure; HTTP status codes are not used as process exit codes

Example CLI stdout on a concurrency mismatch:

```json
{
  "events": null,
  "state": {},
  "concurrency": "abc123"
}
```

Example CLI stderr for the same response:

```json
{
  "error": {
    "status": 409,
    "code": "concurrency-mismatch",
    "message": "The board has changed."
  }
}
```

For errors without recovery data, such as an invalid API key, HTTP returns `data: null` alongside `error`. The CLI leaves stdout empty and writes the error JSON to stderr.
The transports preserve the same data and error meanings while packaging them differently.
The comparison and command application must be coordinated so another operation cannot change the state between them.
These checks are required for intermittent clients in the MVP.
The exact hash algorithm, deterministic state serialization, SHA request/response fields, and stale-state response remain implementation decisions to define.

## Daemon connection and registry

[bin/client-cli.js](./bin/client-cli.js) does two separate things:

1. locate [bin/sokoban-daemon.js](./bin/sokoban-daemon.js)
2. request or attach to a session

The browser client [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) will do the same later.

Those are distinct steps.
Do not mix daemon discovery into session identity.

### Daemon location

[bin/client-cli.js](./bin/client-cli.js) locates [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) by URL.
For the MVP, that URL is plain HTTP.
Examples:

- `http://127.0.0.1:4317`
- `http://localhost:4317`

[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) is identified first by its URL and then by its advertised `daemonId`.

### Identity advertisement

[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) must advertise identity after connection, for example through `GET /daemon/info`.
That response should include:

- `daemonId`
- version
- transport details
- daemon capabilities
- current source config

The word **capabilities** here means daemon features, not client permissions.
For example, capabilities might include things like:

- `sessions`
- `session-open`
- `session-join`
- `session-close`
- `session-list`
- `sse`

Client permissions are separate.

### What [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) keeps

[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) needs enough state to establish and track its clients.
At MVP, that means [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) keeps a registry of:

- **daemon identity**
  - `daemonId`
  - version
  - launch config
  - source config

- **sessions**
  - `sessionId`
  - current level or world state
  - source window in use
  - session permissions state
  - attached client ids

- **clients**
  - `clientId`
  - session id
  - requested permissions
  - granted permissions
  - transport endpoint or connection handle
  - last ping time
  - last message time
  - last disconnect time
  - current status
  - current inactive reason

Clients here include both [bin/client-cli.js](./bin/client-cli.js) and [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) later.
[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) is the authority that binds a client to a session.

### Example in-memory registry

The permission/passkey fields in this example belong to the deferred permissions model; the MVP grants every client full permissions without passkeys.

After three clients connect, the in-memory registry in [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) might look like this:

```json
{
  "daemon": {
    "daemonId": "d3k9p2",
    "version": "0.1.0",
    "launch": {
      "host": "127.0.0.1",
      "port": 4317
    }
  },
  "sessions": {
    "s7h1q8": {
      "sessionId": "s7h1q8",
      "capabilityPasskeys": ["read-r18x4", "write-w93kd"],
      "clients": ["c4m8z1", "c8r2p4"]
    },
    "s9m2a1": {
      "sessionId": "s9m2a1",
      "capabilityPasskeys": ["read-r77aa"],
      "clients": ["c1b7k9"]
    }
  },
  "clients": {
    "c4m8z1": {
      "clientId": "c4m8z1",
      "kind": "cli",
      "sessionId": "s7h1q8",
      "requestedPermissions": "write",
      "grantedPermissions": "write",
      "transport": {
        "type": "http",
        "peer": "127.0.0.1:53214"
      },
      "lastPingAt": 1730000005000,
      "lastMessageAt": 1730000004500,
      "lastDisconnectAt": null,
      "status": "connected",
      "inactiveReason": null
    },
    "c8r2p4": {
      "clientId": "c8r2p4",
      "kind": "cli",
      "sessionId": "s7h1q8",
      "requestedPermissions": "read",
      "grantedPermissions": "read",
      "transport": {
        "type": "http",
        "peer": "127.0.0.1:53215"
      },
      "lastPingAt": 1730000000000,
      "lastMessageAt": 1730000000200,
      "lastDisconnectAt": null,
      "status": "idle",
      "inactiveReason": "ping overdue"
    },
    "c1b7k9": {
      "clientId": "c1b7k9",
      "kind": "browser",
      "sessionId": "s9m2a1",
      "requestedPermissions": "read",
      "grantedPermissions": "read",
      "transport": {
        "type": "http",
        "peer": "browser-tab"
      },
      "lastPingAt": 1730000000000,
      "lastMessageAt": 1730000000100,
      "lastDisconnectAt": 1730000002000,
      "status": "disconnected",
      "inactiveReason": "client disconnected"
    }
  }
}
```

This example shows the basic shape:

- one daemon record
- multiple sessions
- multiple clients
- each client permanently tied to exactly one daemon/session; no session swapping
- a browser client and CLI clients living in the same registry
- session permissions arise from session-held passkeys
- the daemon stores the last ping/message/disconnect facts per client
- `connected` means client activity or pings are current
- `idle` means the latest client activity or ping is overdue
- `disconnected` means explicitly closed or dropped
- `idle` and `disconnected` are both inactive; they differ only by reason
- no general activity log is kept; only the latest facts needed to derive state
- session list is minimal by default and expands only under `--debug`

### Client permissions (deferred, priority C)

Initially all clients have all three permissions, without presenting passkeys.
The future restricted model describes client access in [bin/client-cli.js](./bin/client-cli.js) and [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) is described as permissions:

- `read` — observer only
- `write` — may issue commands
- `close` — may close the session

### Client identity token

A client gets an `apiKey` on its initial connection to the daemon, before opening or joining a session.
That `apiKey` is the client’s identity token.
The client sends it on every authenticated request to [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) to confirm identity.

For HTTP requests, the intended shape is:

```http
Authorization: Bearer <apiKey>
```

The daemon uses the `apiKey` to recognize which client is speaking.
The permission keys are separate from the `apiKey`.
Permission keys prove session capability; the `apiKey` proves client identity.
The initial request to connect to the daemon is the sole unauthenticated exception. It specifies a session to join or requests creation of a new session, establishes the permanently bound client identity, and returns the client's `apiKey`, `kind`, and `mode`.
All subsequent operations require that `apiKey`, including daemon info, session open/join/list, commands, queries, snapshots, ping, disconnect, and close.
Missing, invalid, or invalidated API keys return HTTP `401 Unauthorized` with error code `invalid-api-key`.
The initial connection endpoint and response shape remain to be defined.

### SSE

Server-sent events belong to the interactive model. Their implementation is deferred with interactive clients; they are not required for the first intermittent-client slice.
They are used to push updates from [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) to interactive clients only.
The current [libs/sokoban/shell.js](./libs/sokoban/shell.js) emits id-less events. Adding ids there is the first implementation task.
[libs/sokoban/shell.js](./libs/sokoban/shell.js) will assign each event a short opaque 5-character `eventId` using Atomic’s `uid` helper in [libs/atomic/core.js](./libs/atomic/core.js) (`uid` is the default instance of `uids(5)`), not a GUID.
[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) preserves that id and adds `sessionId` to the transport envelope.

### Snapshot and events

A **snapshot** is a point-in-time glimpse of the full current state.
In this repo, the snapshot payload key is `state`.
The client gets the initial full JSON `state` from the synchronous response to session open or session join.
That `state` is the current truth at the moment the session is established.
After that, [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) keeps interactive clients current by sending SSE events.
Interactive clients apply those events to their local `state`.
Intermittent clients do not subscribe to SSE; they use snapshots and concurrency-checked commands.

The split is:

- **snapshot** = a point-in-time glimpse of the complete current world data
- **state** = the raw JSON payload that carries that snapshot
- **events** = the changes that keep the state fresh

### State and event example

Open or join returns the initial `state`:

```json
{
  "daemonId": "d3k9p2",
  "clientId": "c4m8z1",
  "apiKey": "ak_3n9p4",
  "permissions": {
    "read": "dfk34",
    "write": "fker34"
  },
  "state": {
    "board": {
      "player": { "x": 2, "y": 3 },
      "boxes": [{ "x": 4, "y": 3 }]
    }
  }
}
```

Later, [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) pushes an event over SSE:

```json
{
  "eventId": "x4p9a",
  "type": "moved",
  "details": {
    "direction": "up",
    "player": { "x": 2, "y": 2 }
  },
  "sessionId": "s7h1q8"
}
```

Event ids are assigned once in [libs/sokoban/shell.js](./libs/sokoban/shell.js) using Atomic’s 5-character `uid` helper in [libs/atomic/core.js](./libs/atomic/core.js).
After applying that event, the client’s local `state` becomes:

```json
{
  "board": {
    "player": { "x": 2, "y": 2 },
    "boxes": [{ "x": 4, "y": 3 }]
  }
}
```

This example illustrates the interactive model described in Interaction Models; intermittent clients use concurrency checks instead.

### Session passkeys (deferred, priority C)

A session carries typed permission-passkeys.
The passkeys are grouped by permission name, for example:

```json
{
  "permissions": {
    "read": "dfk34",
    "write": "fker34",
    "close": "zq9lm"
  }
}
```

A client gets its permissions by presenting the matching key for the permission it wants.
When the deferred model is implemented, the session creator can supply the permission keys directly when opening a new session, or accept the defaults generated by `open`.

This means the passkeys live on the session side and permissions are granted from them.

### Session rule

A session is opened by [bin/sokoban-daemon.js](./bin/sokoban-daemon.js).
If [bin/client-cli.js](./bin/client-cli.js) or [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) wants a session, it asks [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) to open one or join one.
No resume-last behavior.
Requesting an unknown session returns HTTP `404 Not Found` with error code `session-not-found`.
A client can also ask for a fresh snapshot of the current known server state at any time.

## Lifecycle

This section describes how [bin/sokoban-daemon.js](./bin/sokoban-daemon.js), [bin/client-cli.js](./bin/client-cli.js), and [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) connect.

### Lifecycle: local self-start

The client addresses one daemon endpoint, spelled either as `--endpoint <url>` or `--host`/`--port` (equivalent; `--endpoint` wins when both are given). When no compatible daemon answers at an http loopback endpoint, the client stations a new daemon there before operating; remote/https endpoints and reachable-but-incompatible services are never stationed over.

1. The operator launches [bin/client-cli.js](./bin/client-cli.js).
2. [bin/client-cli.js](./bin/client-cli.js) starts [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) with CLI args.
3. [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) binds to its host and port.
4. [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) becomes ready to accept session requests.
5. [bin/client-cli.js](./bin/client-cli.js) calls [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) for daemon info.
6. [bin/client-cli.js](./bin/client-cli.js) requests to open a new session.
7. [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) returns `daemonId`, `sessionId`, `clientId`, and the permission keys.
8. [bin/client-cli.js](./bin/client-cli.js) binds to the session.

### Lifecycle: attach to an existing daemon

1. The operator launches [bin/client-cli.js](./bin/client-cli.js) or opens [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) later.
2. [bin/client-cli.js](./bin/client-cli.js) or [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) is given a daemon URL.
3. [bin/client-cli.js](./bin/client-cli.js) or [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) calls [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) for daemon info.
4. [bin/client-cli.js](./bin/client-cli.js) or [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) requests a new session or attaches to a known session.
5. [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) returns a `clientId`, a `sessionId`, and granted permissions.
6. [bin/client-cli.js](./bin/client-cli.js) or [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) binds to the session.

### Lifecycle: observer client

1. [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) or [bin/client-cli.js](./bin/client-cli.js) connects to [bin/sokoban-daemon.js](./bin/sokoban-daemon.js).
2. The client requests `read` permission.
3. [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) grants `read` if allowed.
4. [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) or [bin/client-cli.js](./bin/client-cli.js) subscribes to updates and does not issue commands.

### Lifecycle: writer client

1. [bin/client-cli.js](./bin/client-cli.js) connects to [bin/sokoban-daemon.js](./bin/sokoban-daemon.js).
2. The client requests `write` permission.
3. [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) grants `write` if allowed.
4. [bin/client-cli.js](./bin/client-cli.js) may issue commands into the session.

### Default startup shape

If no daemon is specified, [bin/client-cli.js](./bin/client-cli.js) starts its own local [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) and asks it for a new session.
If a daemon is specified, [bin/client-cli.js](./bin/client-cli.js) connects to that [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) and asks for a new session or attaches to a known one.

### Example client launches

Start [bin/client-cli.js](./bin/client-cli.js) with its own local [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) and then connect to it:

```sh
deno run -A ./bin/client-cli.js session --host 127.0.0.1 --port 4317 --file ./level-data/sokoban-jd.sok --from 1 --to 32 --permissions write
```

Attach [bin/client-cli.js](./bin/client-cli.js) to an existing [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) as a read-only observer:

```sh
deno run -A ./bin/client-cli.js --endpoint http://127.0.0.1:4317 --permissions read --session s7h1q8
```

If [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) is the browser-facing wrapper, the same distinction still applies later:
first locate [bin/sokoban-daemon.js](./bin/sokoban-daemon.js), then request or attach to a session.

### Client handshake

Initially the handshake establishes client identity and session attachment, with full permissions for every client and no passkey exchange.
The following permission negotiation is deferred to priority C.

[bin/client-cli.js](./bin/client-cli.js) and [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js) should be able to identify themselves to [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) and request permissions during the join step.
[bin/sokoban-daemon.js](./bin/sokoban-daemon.js) then returns a `clientId` and the granted permissions.

### Protocol sketch

This is the intended first-cut shape, still subject to implementation detail:

- `GET /daemon/info` — daemon identity and capabilities
- `POST /sessions` — open a session and join it
- `POST /sessions/:sessionId/join` — join an existing session
- `POST /sessions/:sessionId/close` — close a session with a `mode` (the `close` key is deferred)
- `POST /sessions/:sessionId/commands` — send a command
- `POST /sessions/:sessionId/queries` — send a query
- `GET /sessions` — list sessions on this daemon (deferred with inspection mode)
- `GET /sessions/:sessionId` — inspect current session state / snapshot
- `POST /sessions/:sessionId/ping` — keep a client alive

Commands and queries both use `POST`.
Queries use `POST` rather than `GET` so they can carry a structured body and share the same authenticated request shape as commands.
Authenticated requests send `Authorization: Bearer <apiKey>`.
`GET /sessions/:sessionId` is the snapshot request: it returns the current known server state.
`GET /sessions` is minimal by default and can be expanded under `--debug`.

### Ping request

```json
{}
```

`POST /sessions/:sessionId/ping` uses the client’s `apiKey` only; the ping carries no timestamp.
The daemon stamps the ping when it receives it.
Successful ping returns HTTP `204 No Content` with no response body. If invoked through the CLI, it emits no output and exits `0`.

### Session listing (deferred, priority C)

Session listing is entirely deferred with daemon inspection mode. It is not exposed by the first game CLI.
The following fields and example document the agreed future design.

The minimal session list contains `sessionId`, current level, and a count of all registered clients for each session, including idle and explicitly disconnected clients.
It reports individual clients in a `clients` array, each containing `clientId`, `kind`, `mode`, and `status`, so the operator can distinguish connected, idle, disconnected, and client-model details.

Example minimal session-list entry:

```json
{
  "sessionId": "s7h1q8",
  "level": 3,
  "clientCount": 3,
  "clients": [
    { "clientId": "c4m8z1", "kind": "cli", "mode": "intermittent", "status": "connected" },
    { "clientId": "c8r2p4", "kind": "cli", "mode": "intermittent", "status": "idle" },
    { "clientId": "c1b7k9", "kind": "browser", "mode": "interactive", "status": "disconnected" }
  ]
}
```

`GET /sessions` and `GET /sessions/:sessionId` are intentionally conservative.
Unless [bin/sokoban-daemon.js](./bin/sokoban-daemon.js) is started with `--debug`, they show only a minimal, non-sensitive view.
With `--debug`, they can show everything needed for inspection.

The permission fields and passkey validation in the following examples are deferred to priority C.
For the MVP, open/join require no permission keys and grant full permissions; close requires no close key.
The `soft` / `hard` close behavior still applies.

Example open-session request:

```json
{
  "source": {
    "file": "./level-data/sokoban-jd.sok",
    "from": 1,
    "to": 32
  },
  "permissions": {
    "read": "dfk34",
    "write": "fker34"
  }
}
```

If the client omits `permissions`, the daemon generates the default keys and returns them.

Example open-session response:

```json
{
  "daemonId": "d3k9p2",
  "sessionId": "s7h1q8",
  "clientId": "c4m8z1",
  "apiKey": "ak_3n9p4",
  "permissions": {
    "read": "dfk34",
    "write": "fker34"
  },
  "state": {
    "board": {}
  }
}
```

Example join request:

```json
{
  "sessionId": "s7h1q8",
  "permissions": {
    "read": "dfk34"
  }
}
```

If the supplied permission key matches the session's stored key for that permission, the daemon grants it.
If it does not match, the daemon returns an error. These permission passkeys are distinct from retained client API keys.

Example join response when reusing a retained API key:

```json
{
  "daemonId": "d3k9p2",
  "sessionId": "s7h1q8",
  "clientId": "c4m8z1",
  "apiKey": "ak_3n9p4",
  "kind": "cli",
  "mode": "intermittent",
  "state": {
    "board": {}
  }
}
```

Example close request:

```json
{
  "sessionId": "s7h1q8",
  "mode": "soft",
  "permissions": {
    "close": "zq9lm"
  }
}
```

`mode` can be `soft` or `hard`. If omitted, it defaults to `soft`.
`hard` closes the session even if other clients are still attached.
`soft` fails if other clients are attached, including idle clients, returning HTTP `409 Conflict` with error code `session-in-use`. Idle status does not detach a client.
Explicitly disconnected clients do not block soft close, even if their records remain in the daemon registry.
Explicit disconnect invalidates the client's `apiKey`. The client must join again to obtain a new identity token before issuing further authenticated requests.
If the supplied close key matches the session’s stored close key, the daemon closes the session according to `mode`.
If it does not match, the daemon returns an error.

Example intermittent command request:

The HTTP request carries `concurrency` alongside `command`.

```json
{
  "concurrency": "abc123",
  "command": "move up right"
}
```

Intermittent callers supply the command as one raw string, which the daemon parses, validates, and normalizes to structured form (plural `directions`) before dispatch; interactive clients may send the structured form directly.

Example query request:

```json
{
  "query": "status"
}
```

Commands mutate session state and require a client with `write` permission.
Interactive commands return status, and the SSE stream sends the event(s) caused by the command.
Successful intermittent game commands return the resulting event(s) and board-based concurrency SHA. Future undo/redo meta commands require a SHA but return a full state snapshot plus SHA instead of events.
An intermittent SHA mismatch returns an error with a compensating message containing the current full state snapshot and new SHA; the command is not applied.
Queries read session state and require a client with `read` permission.
Queries return the requested facts, and a snapshot query can return the current state.
Both use the client’s `apiKey` in the `Authorization` header.
Commands and queries do not resend permission keys.

An interactive command response is minimal status. An intermittent game command response contains the resulting event(s) plus SHA on success; future undo/redo commands return a full state snapshot plus SHA instead. A concurrency mismatch returns an error with a compensating snapshot and SHA.
A query response is the requested data, and a snapshot query returns the current state.

## Tracer bullet plan

We are starting with a thin CLI-led slice:

1. Stand up `bin/sokoban-daemon.js` with Cliffy and the `--host` / `--port` launch flags
2. Make the process answer a tiny health/info request so we can prove the port, endpoint, and identity wiring are alive
3. Add a smoke test that exercises the server shape without pretending the full session protocol exists yet
4. Use the early run to learn what the daemon info/join contract should actually carry

## Current tracer bullet

The daemon hosts one independent `shell.js` component per session ID. Creation seeds and loads the client-requested source on the daemon's machine before registering the session: `session --file/--from/--to/--level` (1-based) with defaults `./level-data/boxxle.sok`, whole file, and range start. Out-of-range requests fail with `invalid-level-selection` (missing file: `source-not-found`) and leave nothing registered. The shell and core are unchanged.

`client-cli session` creates and attaches in one operation; `client-cli session --session-id <id>` joins bare (without credentials creating another client attachment; adding `--api-key <key>` reuses the existing permanently bound intermittent CLI identity). Invalid or wrong-session keys fail without creating replacement clients. HTTP credentials use `Authorization: Bearer <key>`.

`client-cli state --session-id <id> --api-key <key>` returns the actual dereferenced shell state (only top-level levels removed) and concurrency. `client-cli command "<string>" --session-id <id> --api-key <key> --concurrency <token>` dispatches one raw domain command string, parsed and validated by the daemon: `move <direction...>` (always-plural directions, composed as one transactional swap realizing one `moved` event; any invalid or blocked step rejects the whole command), `next`, and `prev` return actual shell events plus the new token, while `undo`, `redo`, and `reset` return a full snapshot plus token; unavailable history and boundary navigation are informational `no-change`. Compare and dispatch are atomic relative to other requests. Missing/stale tokens and invalid keys are rejected without mutation. Stale-token responses include the unchanged current snapshot for reconsideration, never automatic retry. Intermittent clients use no SSE. `disconnect --session-id <id>` (with `--api-key`) explicitly ends a client identity (204, key invalidated, record retained as disconnected); `close --session-id <id>` ends the session (soft by default: `409 session-in-use` while other clients remain attached; `--hard` overrides), also silent 204 on success. Any authenticated activity (or `ping --session-id <id>`) refreshes daemon-stamped presence; silence over 45s reads as `idle` in admin/close reporting without detaching the client. The queries route runs the full domain query grammar (`status`, `moves [--info] [--illegal]`, `reachable`, `path <x> <y>`, `pushes [x y]`, `deadlocks`, `solve [--cache-bust]`), parsed and validated by the holder through the one shared canonical parser (`libs/sokoban/command-line.js`, also used by the TUI entry line): each query's entered flags/arguments partially apply its pure core function, and answering is deref the session board plus that configured function returning JSON facts, with no concurrency token and no mutation; create/join accept validated `{kind, mode}` declarations.

Concurrency is six hexadecimal characters from SHA-256 over the board's JSON representation, including a token for a null board. This short POC token has collision risk and is not an integrity/security guarantee.

### Administrative atom inspection

`daemon-admin inspect` reports minimal daemon/session/client summaries. `inspect --atom` adds each shell's dereferenced world under `atom`, plus its board token. This exposes plain world state, not the private Journal.

`inspect --atom --compact` recursively omits `levels` collections from the diagnostic view, including inside displayed loaded events. This is an explicit **admin-only exception** to game snapshot/event preservation: it is not replayable, does not dispatch the shell's compact command, and never mutates canonical state or history. Game-client snapshots/events retain their agreed complete historical records. `--compact` requires `--atom`.

`daemon-admin stop` confirms health identity and requests graceful shutdown; HTTP 204 is silent success. All in-memory shells are lost on shutdown. Administrative inspection and shutdown remain unauthenticated local POC controls.

### Browser adapter seam

The first browser seam is implemented through [Web Client Selection](./libs/sokoban/main/client-selection.js.md) and [Client Adapters](./libs/sokoban/interactive-client.js.md). `main.js` uses a common ready-state factory and Atomic protocols rather than creating its own shell. Explicit `?backend=embedded` and the default browser URL both use the existing embedded game. The daemon serves authenticated SSE streams (race-safe initial snapshot, appended-event frames, snapshot fallback for history operations), mints distinct browser/interactive identities on declared joins authorized by a valid session key, and answers local CORS preflight. The browser daemon adapter performs real attachment and writes: it mints its browser identity, attaches at the stream snapshot, mirrors live events (deduplicated by eventId) without loading a local game, and issues tracked-concurrency HTTP commands. A headless Chrome check against a spawned daemon proved daemon-mode rendering, URL apiKey stripping, browser writes landing, and daemon-side moves updating the page over SSE. The shared client was then generalized from browser client to interactive client (facade and daemon transport renamed host-generic, each host configuring its identity kind), and `client-cli -i` runs it under a terminal [TUI](./libs/sokoban/tui.js.md) — pure views plus a redraw-only shell, no animation — as a separate composition path from the intermittent CLI.

### Validation and component ownership

[Daemon](./bin/sokoban-daemon.js.md), [Client CLI](./bin/client-cli.js.md), and [Daemon Admin](./bin/daemon-admin.js.md) own component implementation contracts and remaining work. Platform wrapper pairs share documentation. All three support `--agent --help` without starting services.

`deno task check-client-cli` runs the real wrappers and proves self-start, prompt process exit, retained identity, two independent shells, initial and successive states, stale-command/wrong-session-key rejection, full/compact admin atom views, and nonmutating inspection. Cleanup uses admin stop and checks the closed listener; OS killing is emergency fallback and still fails the check. Exploratory JSON evidence lives in ignored `.work/`.

Local daemon listing remains priority C; it will cover locally registered daemons, not network scanning or OS-specific process inference.

# TODOs

The next work is interactive daemon-backed browser play, driven in the order below. Each step ends with focused checks and a small checkpoint; component TODO lists own implementation detail, while this list owns cross-program order and acceptance evidence. Embedded selection remains the default and daemon failures never fall back silently. A selectable daemon implementation is not a claim of complete interactive support until its live stream and writes are proved.

- TODO [#C] Add browser stream recovery and reconnect without losing the session attachment
- TODO [#B] Obtain the Director's hands-on confirmation of embedded and daemon-backed play through the same main.js UI
- TODO [#C] Add a local daemon registry and verify daemon-admin list against two live daemons
- TODO How is debug inspection authenticated without limiting an authorized full snapshot?
- TODO [#C] When multiple source files exist, define the daemon files API for listing available source choices, including its endpoint, discovery scope, and response format
- TODO [#C] Decide whether an omitted source file should return an error when multiple source files exist
- TODO [#C] config files and other non-CLI config sources
- TODO [#C] TLS / `https`
- TODO [#C] shared-port routing and reverse proxy concerns
- TODO [#C] auto-discovery of daemons on the network
- TODO [#C] Implement the passkey-based permissions model (`read` / `write` / `close`) and client permission handshake
- TODO [#C] Define permission-key CLI flags and defaults
- TODO [#C] Decide whether write implies read and how omitted session permissions receive defaults
- TODO [#C] richer permission roles beyond `read` / `write`
- TODO [#C] Define automatic cleanup of stale sessions by the daemon
- TODO [#C] Define self-managed daemon shutdown after long-term idleness
- TODO [#C] session persistence across daemon restarts
- TODO [#C] session labels and fancy naming schemes
- TODO [#C] browser-specific routing tricks beyond a basic entry point
- TODO [#C] multiple transport protocols
- TODO [#C] base URL / base path routing
- TODO [#C] optional session labels at launch

# Staged, Unmerged

Headless session manager, adapter-choice, and concurrency notes from `CLI.md` are staged below without merging them into the settled daemon specification. Their wording remains historical and exploratory; it may conflict with decisions above.
The Atomic CLI pattern is now specified separately in [atomic-cli.md](./atomic-cli.md). Superseded CLI concepts have been removed at the Director's request, not adopted into this spec.

These concepts are not fully baked.

## Headless Session Manager

It is good to keep the core headless and portable, a headless server surrounding the functional core. It can be a single-session process (e.g. a unique session itself, supporting multiple instances) or it can manage multiple sessions.

It can be
- live
- turn based

Whichever approach, a server may still offer a good way to secure key data.

For a simple app like Sokoban persistence can be the file system.  For a serious app like a CMS that will probably entail a database.

#### Live

The live process can have subscribers and make real-time views possible.  Simple apps won't usually require this.

#### Turn Based

I am trying to write something more akin to serverless, turn-based, where there is no need for a long-running process. It can be on demand just like a serverless function.  This is simpler.

### Adapter Choice

The core libraries stay the same. This is a classic Ports & Adapters question: which edge best suits the mode of interaction?

Ask:

- Is this request-response or background work?
- Is this destined to run in a certain environment (e.g., a harness)?
- Are mutliple actors (front ends) interacting with the same state?
  - If so, how is each kept abreast of change?
- Is the caller human, CLI, browser, other service, or scheduler?
- Who owns the state?
  - client
  - server
  - shared store
- Does state need to survive process death?
- Is the work short-lived or long-running?
- How often will it be called?
- What latency is acceptable?
- Do we need HTTP, CLI, queue, job, or session semantics?
- Do we need a live service or a turn-based run?

If the answers point to:
- immediate response → HTTP server / function
- one-off execution → job / task
- persistent interaction → service / session server
- human or script control → CLI

Regardless, in this model the controls wrap a functional core housing a long-lived or reconstituted, in-memory store.  The interaction use case shapes the adapter and mechanics of the port being implemented.

### Concurrency Checks

Session and app state can be persisted somewhere.  The agent client glimpse can track data becomes stale, something typical of all client-server apps.  Thus, a concurrency model is used to checks whether data has become stale.

Consider that the Atomic CLI returns a single blob of world state. That state is persisted somewhere and can be recreated on subsequent invocations.  From that blob a hash is generated.  It is appended to the state and is grabbed and kept to faciliate concurrency checks.  That hash is sent along with with requests (like an etag) so it can be checked before an operation is applied.  This is a simple concurrency model.
