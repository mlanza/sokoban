# Daemon Plan

This repo is **not** designing the shell as the daemon.

The intended shape is:

- the Sokoban **shell** [sokoban/shell.js](./sokoban/shell.js) remains a good single-session headless component and may not need changes for this daemon work
- a future **daemon** [sokoban/daemon.js](./sokoban/daemon.js) manages multiple shell instances
- a future **CLI client** [sokoban/cli-client.js](./sokoban/cli-client.js) talks to the daemon
- a future **browser client** [browser-client.js](./browser-client.js) talks to the daemon later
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

- [sokoban/shell.js](./sokoban/shell.js) — the headless shell component
- [sokoban/core.js](./sokoban/core.js) — the pure game core
- [main.js](./main.js) — the browser UI wrapper
- [sokoban/cli.js](./sokoban/cli.js) — the existing command-line shell

### Planned files

- [sokoban/daemon.js](./sokoban/daemon.js) — the daemon entry point
- [sokoban/cli-client.js](./sokoban/cli-client.js) — the CLI client entry point that connects to a daemon
- [browser-client.js](./browser-client.js) — the browser client entry point, postponed for later
- [sokoban/daemon-info.md](./sokoban/daemon-info.md) — optional future protocol notes, if we need them

When this spec says “daemon,” it means [sokoban/daemon.js](./sokoban/daemon.js).
When this spec says “cli client,” it means [sokoban/cli-client.js](./sokoban/cli-client.js).
When this spec says “browser client,” it means [browser-client.js](./browser-client.js).
When this spec says “shell,” it means [sokoban/shell.js](./sokoban/shell.js).

## MVP rule

Make the easy, right choice first.

The first version should get traction with a small number of clear choices.
Anything that is not required for the first working path belongs in a deferred section.
Do not broaden the surface area just because it might be useful later.

The demo story is:

- one shell [sokoban/shell.js](./sokoban/shell.js), many front ends
- agents steer the game(s) through [sokoban/cli-client.js](./sokoban/cli-client.js)
- humans watch and intervene through [browser-client.js](./browser-client.js) later
- [main.js](./main.js) is not changed initially and is deferred for now
- [sokoban/shell.js](./sokoban/shell.js) itself stays uniform and does not care which client is talking to it

## Design intent

Keep [sokoban/shell.js](./sokoban/shell.js) small and dependable for one session.
[sokoban/shell.js](./sokoban/shell.js) should not care about session management concerns.
[sokoban/shell.js](./sokoban/shell.js) may not require any changes at all for the first daemon/client cut.
Let [sokoban/daemon.js](./sokoban/daemon.js) own:

- session lookup
- instance lifecycle
- multiplexing across sessions
- any process-level coordination
- the HTTP API and SSE feed that clients attach to
- daemon identity advertisement
- permissions on a session join later; initially all clients have full permissions

Do not push daemon concerns back into [sokoban/shell.js](./sokoban/shell.js) unless they are needed for a single session to work well.
[sokoban/daemon.js](./sokoban/daemon.js) is expected to support everything required to manage sessions well.

### Initial permissions rule

For the MVP, assume every client has full `read`, `write`, and `close` permissions.
No permission-passkeys, permission negotiation, or permission-based restrictions are required initially.
Client identity (`clientId` / `apiKey`) remains separate from permissions.
The passkey-based permissions model is deferred to priority C in the backlog.
Permission flags, passkey fields, restricted observer/writer lifecycles, and permission checks shown below describe that deferred design, not MVP requirements.

## Startup contract

[sokoban/daemon.js](./sokoban/daemon.js) is configured on invocation.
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

### Example daemon launch

A realistic MVP launch for [sokoban/daemon.js](./sokoban/daemon.js) could look like:

```sh
deno run -A ./sokoban/daemon.js --host 127.0.0.1 --port 4317
```

Another example for [sokoban/daemon.js](./sokoban/daemon.js), binding a different port:

```sh
deno run -A ./sokoban/daemon.js --host 127.0.0.1 --port 4318
```

These examples show the intended bias:

- a small number of direct flags
- CLI args first
- no config file required for the first working path

### Core startup rule

[sokoban/daemon.js](./sokoban/daemon.js) should be able to start with zero sessions.
Session creation happens after [sokoban/daemon.js](./sokoban/daemon.js) is reachable.

### Session creation rule

[sokoban/daemon.js](./sokoban/daemon.js) mints session ids.
Clients do not invent them.
Session ids should be short opaque ids: UUID-like in uniqueness, but small and human-friendly in form.

### Level handling rule

The client decides which level file and window to request.
That choice belongs to [sokoban/cli-client.js](./sokoban/cli-client.js) or [browser-client.js](./browser-client.js), not [sokoban/daemon.js](./sokoban/daemon.js).
[sokoban/daemon.js](./sokoban/daemon.js) should keep [sokoban/shell.js](./sokoban/shell.js) focused on the active session and not on catalog discovery.

### Browser support

A browser-facing entry point is required later.
That entry point is [browser-client.js](./browser-client.js).
[main.js](./main.js) is not changed initially and is deferred.
[browser-client.js](./browser-client.js) may opt into daemon mode through the URL later, but the initial shape should stay simple.

### Example browser/client startup

A browser-attached [browser-client.js](./browser-client.js) might be configured like this later:

```sh
deno run -A ./browser-client.js --daemon http://127.0.0.1:4317 --permissions read
```

A write-capable [sokoban/cli-client.js](./sokoban/cli-client.js) might look like this:

```sh
deno run -A ./sokoban/cli-client.js --daemon http://127.0.0.1:4317 --permissions write --session new --file ./levels.sok --from 1 --to 32
```

If [sokoban/cli-client.js](./sokoban/cli-client.js) starts its own local [sokoban/daemon.js](./sokoban/daemon.js) first, the shape is still the same after [sokoban/daemon.js](./sokoban/daemon.js) is up: it connects by URL and then asks for a session.

Notice that [sokoban/cli-client.js](./sokoban/cli-client.js) owns the source-window choice (`--file`, `--from`, `--to`).
Those are client decisions, not daemon config.

### Multiple daemons

Multiple daemons are allowed.
For the MVP, each daemon should bind its own port.
Do not plan on shared-port routing yet.

### Discovery rule

[sokoban/cli-client.js](./sokoban/cli-client.js) locates [sokoban/daemon.js](./sokoban/daemon.js) by URL.
[sokoban/daemon.js](./sokoban/daemon.js) advertises its identity after connection.

## Interaction model

[sokoban/cli-client.js](./sokoban/cli-client.js) does two separate things:

1. locate [sokoban/daemon.js](./sokoban/daemon.js)
2. request or attach to a session

The browser client [browser-client.js](./browser-client.js) will do the same later.

Those are distinct steps.
Do not mix daemon discovery into session identity.

### Daemon location

[sokoban/cli-client.js](./sokoban/cli-client.js) locates [sokoban/daemon.js](./sokoban/daemon.js) by URL.
For the MVP, that URL is plain HTTP.
Examples:

- `http://127.0.0.1:4317`
- `http://localhost:4317`

[sokoban/daemon.js](./sokoban/daemon.js) is identified first by its URL and then by its advertised `daemonId`.

### Identity advertisement

[sokoban/daemon.js](./sokoban/daemon.js) must advertise identity after connection, for example through `GET /daemon/info`.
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

### What [sokoban/daemon.js](./sokoban/daemon.js) keeps

[sokoban/daemon.js](./sokoban/daemon.js) needs enough state to establish and track its clients.
At MVP, that means [sokoban/daemon.js](./sokoban/daemon.js) keeps a registry of:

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

Clients here include both [sokoban/cli-client.js](./sokoban/cli-client.js) and [browser-client.js](./browser-client.js) later.
[sokoban/daemon.js](./sokoban/daemon.js) is the authority that binds a client to a session.

### Example in-memory registry

The permission/passkey fields in this example belong to the deferred permissions model; the MVP grants every client full permissions without passkeys.

After three clients connect, the in-memory registry in [sokoban/daemon.js](./sokoban/daemon.js) might look like this:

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
- each client tied to exactly one session at a time
- a browser client and CLI clients living in the same registry
- session permissions arise from session-held passkeys
- the daemon stores the last ping/message/disconnect facts per client
- `connected` means pings are on schedule
- `idle` means ping overdue
- `disconnected` means explicitly closed or dropped
- `idle` and `disconnected` are both inactive; they differ only by reason
- no general activity log is kept; only the latest facts needed to derive state
- session list is minimal by default and expands only under `--debug`

### Client permissions (deferred, priority C)

Initially all clients have all three permissions, without presenting passkeys.
The future restricted model describes client access in [sokoban/cli-client.js](./sokoban/cli-client.js) and [browser-client.js](./browser-client.js) is described as permissions:

- `read` — observer only
- `write` — may issue commands
- `close` — may close the session

### Client identity token

A client also gets an `apiKey` when it joins or opens a session.
That `apiKey` is the client’s identity token.
The client sends it on every authenticated request to [sokoban/daemon.js](./sokoban/daemon.js) to confirm identity.

For HTTP requests, the intended shape is:

```http
Authorization: Bearer <apiKey>
```

The daemon uses the `apiKey` to recognize which client is speaking.
The permission keys are separate from the `apiKey`.
Permission keys prove session capability; the `apiKey` proves client identity.
The `apiKey` is sent on every authenticated request, including commands, queries, ping, and close.

### Ping rule

Active clients ping [sokoban/daemon.js](./sokoban/daemon.js) every 30s.
If a ping is more than 45s old, the client is `idle`.
That ping schedule is how [sokoban/daemon.js](./sokoban/daemon.js) derives client status.

### SSE

Server-sent events are part of the MVP.
They are used to push updates from [sokoban/daemon.js](./sokoban/daemon.js) to clients.
The current [sokoban/shell.js](./sokoban/shell.js) emits id-less events. Adding ids there is the first implementation task.
[sokoban/shell.js](./sokoban/shell.js) will assign each event a short opaque 5-character `eventId` using Atomic’s `uid` helper in [libs/atomic/core.js](./libs/atomic/core.js) (`uid` is the default instance of `uids(5)`), not a GUID.
[sokoban/daemon.js](./sokoban/daemon.js) preserves that id and adds `sessionId` to the transport envelope.

### Snapshot and events

A **snapshot** is a point-in-time glimpse of the full current state.
In this repo, the snapshot payload key is `state`.
The client gets the initial full JSON `state` from the synchronous response to session open or session join.
That `state` is the current truth at the moment the session is established.
After that, [sokoban/daemon.js](./sokoban/daemon.js) keeps the client current by sending SSE events.
The client applies those events to its local `state`.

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

Later, [sokoban/daemon.js](./sokoban/daemon.js) pushes an event over SSE:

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

Event ids are assigned once in [sokoban/shell.js](./sokoban/shell.js) using Atomic’s 5-character `uid` helper in [libs/atomic/core.js](./libs/atomic/core.js).
After applying that event, the client’s local `state` becomes:

```json
{
  "board": {
    "player": { "x": 2, "y": 2 },
    "boxes": [{ "x": 4, "y": 3 }]
  }
}
```

The initial snapshot and all subsequent events are sufficient to reconstruct state. Normal operation does not require repeated snapshots.
Clients may explicitly request the current server snapshot at any time. Automatic recovery/resync is TODO [#C] work.

### Concurrency check (deferred, priority C)

The daemon derives a concurrency token from the current session world state by dereferencing its atom (`_.deref`) and reducing that value to a short hash or SHA digest.
The token represents the world state, not the atom object, client identity, or event id.
The daemon supplies it alongside the world state so the client can retain the token for the last state it became aware of.

Later, a client can send that token with future HTTP POST operations.
The daemon compares it with the hash of the current dereferenced atom before applying the operation, confirming that the world state has not changed since the client's last known state.
A mismatch indicates stale client state; the operation must not proceed as though that state were current.
The comparison and operation must be coordinated so another operation cannot change the state between the check and application.

This is not required for the MVP.
The exact hash algorithm, deterministic state serialization, token field/header, and stale-state response remain deferred implementation decisions.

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

A session is opened by [sokoban/daemon.js](./sokoban/daemon.js).
If [sokoban/cli-client.js](./sokoban/cli-client.js) or [browser-client.js](./browser-client.js) wants a session, it asks [sokoban/daemon.js](./sokoban/daemon.js) to open one or join one.
No resume-last behavior.
A client can also ask for a fresh snapshot of the current known server state at any time.

## Lifecycle

This section describes how [sokoban/daemon.js](./sokoban/daemon.js), [sokoban/cli-client.js](./sokoban/cli-client.js), and [browser-client.js](./browser-client.js) connect.

### Lifecycle: local self-start

1. The operator launches [sokoban/cli-client.js](./sokoban/cli-client.js).
2. [sokoban/cli-client.js](./sokoban/cli-client.js) starts [sokoban/daemon.js](./sokoban/daemon.js) with CLI args.
3. [sokoban/daemon.js](./sokoban/daemon.js) binds to its host and port.
4. [sokoban/daemon.js](./sokoban/daemon.js) becomes ready to accept session requests.
5. [sokoban/cli-client.js](./sokoban/cli-client.js) calls [sokoban/daemon.js](./sokoban/daemon.js) for daemon info.
6. [sokoban/cli-client.js](./sokoban/cli-client.js) requests to open a new session.
7. [sokoban/daemon.js](./sokoban/daemon.js) returns `daemonId`, `sessionId`, `clientId`, and the permission keys.
8. [sokoban/cli-client.js](./sokoban/cli-client.js) binds to the session.

### Lifecycle: attach to an existing daemon

1. The operator launches [sokoban/cli-client.js](./sokoban/cli-client.js) or opens [browser-client.js](./browser-client.js) later.
2. [sokoban/cli-client.js](./sokoban/cli-client.js) or [browser-client.js](./browser-client.js) is given a daemon URL.
3. [sokoban/cli-client.js](./sokoban/cli-client.js) or [browser-client.js](./browser-client.js) calls [sokoban/daemon.js](./sokoban/daemon.js) for daemon info.
4. [sokoban/cli-client.js](./sokoban/cli-client.js) or [browser-client.js](./browser-client.js) requests a new session or attaches to a known session.
5. [sokoban/daemon.js](./sokoban/daemon.js) returns a `clientId`, a `sessionId`, and granted permissions.
6. [sokoban/cli-client.js](./sokoban/cli-client.js) or [browser-client.js](./browser-client.js) binds to the session.

### Lifecycle: observer client

1. [browser-client.js](./browser-client.js) or [sokoban/cli-client.js](./sokoban/cli-client.js) connects to [sokoban/daemon.js](./sokoban/daemon.js).
2. The client requests `read` permission.
3. [sokoban/daemon.js](./sokoban/daemon.js) grants `read` if allowed.
4. [browser-client.js](./browser-client.js) or [sokoban/cli-client.js](./sokoban/cli-client.js) subscribes to updates and does not issue commands.

### Lifecycle: writer client

1. [sokoban/cli-client.js](./sokoban/cli-client.js) connects to [sokoban/daemon.js](./sokoban/daemon.js).
2. The client requests `write` permission.
3. [sokoban/daemon.js](./sokoban/daemon.js) grants `write` if allowed.
4. [sokoban/cli-client.js](./sokoban/cli-client.js) may issue commands into the session.

### Default startup shape

If no daemon is specified, [sokoban/cli-client.js](./sokoban/cli-client.js) starts its own local [sokoban/daemon.js](./sokoban/daemon.js) and asks it for a new session.
If a daemon is specified, [sokoban/cli-client.js](./sokoban/cli-client.js) connects to that [sokoban/daemon.js](./sokoban/daemon.js) and asks for a new session or attaches to a known one.

### Example client launches

Start [sokoban/cli-client.js](./sokoban/cli-client.js) with its own local [sokoban/daemon.js](./sokoban/daemon.js) and then connect to it:

```sh
deno run -A ./sokoban/cli-client.js --host 127.0.0.1 --port 4317 --file ./levels.sok --from 1 --to 32 --permissions write --session new
```

Attach [sokoban/cli-client.js](./sokoban/cli-client.js) to an existing [sokoban/daemon.js](./sokoban/daemon.js) as a read-only observer:

```sh
deno run -A ./sokoban/cli-client.js --daemon http://127.0.0.1:4317 --permissions read --session s7h1q8
```

If [browser-client.js](./browser-client.js) is the browser-facing wrapper, the same distinction still applies later:
first locate [sokoban/daemon.js](./sokoban/daemon.js), then request or attach to a session.

### Client handshake

Initially the handshake establishes client identity and session attachment, with full permissions for every client and no passkey exchange.
The following permission negotiation is deferred to priority C.

[sokoban/cli-client.js](./sokoban/cli-client.js) and [browser-client.js](./browser-client.js) should be able to identify themselves to [sokoban/daemon.js](./sokoban/daemon.js) and request permissions during the join step.
[sokoban/daemon.js](./sokoban/daemon.js) then returns a `clientId` and the granted permissions.

### Protocol sketch

This is the intended first-cut shape, still subject to implementation detail:

- `GET /daemon/info` — daemon identity and capabilities
- `POST /sessions` — open a session and join it
- `POST /sessions/:sessionId/join` — join an existing session
- `POST /sessions/:sessionId/close` — close a session with a `mode` (the `close` key is deferred)
- `POST /sessions/:sessionId/commands` — send a command
- `POST /sessions/:sessionId/queries` — send a query
- `GET /sessions` — list sessions on this daemon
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

### Session listing

`GET /sessions` and `GET /sessions/:sessionId` are intentionally conservative.
Unless [sokoban/daemon.js](./sokoban/daemon.js) is started with `--debug`, they show only a minimal, non-sensitive view.
With `--debug`, they can show everything needed for inspection.

The permission fields and passkey validation in the following examples are deferred to priority C.
For the MVP, open/join require no permission keys and grant full permissions; close requires no close key.
The `soft` / `hard` close behavior still applies.

Example open-session request:

```json
{
  "source": {
    "file": "./levels.sok",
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

If the supplied key matches the session’s stored key for that permission, the daemon grants it.
If it does not match, the daemon returns an error.

Example join response:

```json
{
  "daemonId": "d3k9p2",
  "sessionId": "s7h1q8",
  "clientId": "c8r2p4",
  "apiKey": "ak_8c1t2",
  "permissions": {
    "read": "dfk34"
  },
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

`mode` can be `soft` or `hard`.
`hard` closes the session even if other clients are still attached.
`soft` fails if other clients are attached.
If the supplied close key matches the session’s stored close key, the daemon closes the session according to `mode`.
If it does not match, the daemon returns an error.

Example command request:

```json
{
  "command": {
    "type": "move",
    "direction": "up"
  }
}
```

Example query request:

```json
{
  "query": {
    "type": "status"
  }
}
```

Commands mutate session state and require a client with `write` permission.
Commands return only status.
The SSE stream sends the event(s) caused by the command.
Queries read session state and require a client with `read` permission.
Queries return the requested facts, and a snapshot query can return the current state.
Both use the client’s `apiKey` in the `Authorization` header.
Commands and queries do not resend permission keys.

A command response is minimal status only.
A query response is the requested data, and a snapshot query returns the current state.

# TODOs

- TODO Add 5-character event ids in [sokoban/shell.js](./sokoban/shell.js) using Atomic’s `uid` helper in [libs/atomic/core.js](./libs/atomic/core.js).
- TODO Define the [sokoban/daemon.js](./sokoban/daemon.js) info and join contract.
- TODO Define the [sokoban/cli-client.js](./sokoban/cli-client.js) startup flags and defaults.
- TODO Define the open-session, join-session, and close-session request flow.
- TODO What are the exact CLI flags and defaults for source selection, starting level, and daemon launch?
- TODO How does a self-starting CLI learn the daemon URL and readiness, and who stops that daemon when the CLI exits?
- TODO How do we prevent missing events between the initial snapshot response and opening the SSE subscription?
- TODO What is the SSE endpoint, and how is its apiKey supplied (native browser EventSource cannot set Authorization headers)?
- TODO What are the explicit client disconnect endpoint and apiKey invalidation rules?
- TODO Can an idle client reactivate by pinging, and must a deliberately disconnected client join again?
- TODO Does soft close count inactive registered clients as other clients?
- TODO Which exact fields appear in minimal session listings, and how is debug inspection authenticated without limiting an authorized full snapshot?
- TODO Are source paths interpreted on the daemon host, and what defaults and validation apply to session source inputs?
- TODO What are the command status and error response formats?
- TODO [#C] How will [browser-client.js](./browser-client.js) be loaded and configured in a browser, and will it replace or coexist with [main.js](./main.js)?
- TODO [#C] How should automatic recovery/resync handle missed events or a broken SSE stream?
- TODO [#C] Add concurrency checks for HTTP POST operations using a short hash or SHA of the dereferenced session atom
- TODO [#C] config files and other non-CLI config sources
- TODO [#C] TLS / `https`
- TODO [#C] shared-port routing and reverse proxy concerns
- TODO [#C] auto-discovery of daemons on the network
- TODO [#C] Implement the passkey-based permissions model (`read` / `write` / `close`) and client permission handshake
- TODO [#C] Define permission-key CLI flags and defaults
- TODO [#C] Decide whether write implies read and how omitted session permissions receive defaults
- TODO [#C] richer permission roles beyond `read` / `write`
- TODO [#C] session persistence across daemon restarts
- TODO [#C] session labels and fancy naming schemes
- TODO [#C] browser-specific routing tricks beyond a basic entry point
- TODO [#C] multiple transport protocols
- TODO [#C] base URL / base path routing
- TODO [#C] optional session labels at launch
- TODO [#C] any initial changes to [main.js](./main.js)
- TODO [#C] any initial implementation of [browser-client.js](./browser-client.js)
