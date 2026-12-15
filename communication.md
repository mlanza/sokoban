# Communication

This note is about **app communication shape**, not Sokoban.

The core question is: **how does a caller get work done, and how does the UI stay honest?**

The same core can be wrapped by different edges:

- CLI
- HTTP API
- browser UI
- job runner
- event listener
- session service

The choice is not about fashion. It is about the use case.

## Start with the use case

Ask:

- Who is calling?
  - human
  - browser
  - CLI
  - another service
  - scheduler
- How often is it called?
- Is it **request-response** or **background work**?
- Does the caller need the result now?
- Who owns the state?
  - client
  - server
  - shared store
- Must state survive process death?
- Do we need a **live view** or just a **fresh snapshot**?
- Do we need to **animate changes**, or is final state enough?
- Is the interaction one-way or two-way?

These questions usually point to the right endpoint shape.

## Common shapes

### 1) Request-response

Use when the caller sends work and wants an answer back right away.

Typical edges:

- HTTP endpoint
- function trigger
- CLI command

Typical flow:

- receive request
- validate
- load state
- apply core logic
- save state
- return response

### 2) Live subscription

Use when a client must stay current without heavy polling.

Typical edges:

- WebSocket
- Server-Sent Events (SSE)
- SignalR

These are not the same thing:

- **SSE** is server → client only.
- **WebSocket** is two-way, though you can choose to use it only one way.
- **SignalR** is a higher-level framework that can ride on WebSocket, SSE, or long polling.

If you only need server → client, SSE is often the better fit because it is a plain HTTP stream and carries less baggage than a WebSocket used one-way.

Typical flow:

- client subscribes
- server keeps a stream open or a channel ready
- server pokes client when something changes
- client fetches or applies the change

The main trade-off is not speed alone. It is **shape**:

- Do you need the server to only announce change?
- Do you need the client to talk back on the same live channel?
- Do you want a thin protocol or a richer library with reconnects and groups?
- Do you want a one-way hose or a two-way pipe?


### 3) Background work

Use when the work can finish later and does not need an immediate response body.

Typical edges:

- job
- queue worker
- scheduled task
- batch process

## Snapshot vs events

If you only need the current truth, a **snapshot** is enough.

If you need to show motion, replay, audit, or missed updates, keep **events** too.

A good split is:

- **snapshot** = what is true now
- **events** = what happened in order

That lets the UI:

- render the current state
- animate the change
- catch up after a disconnect

## Event kinds

The word *event* is overloaded. Keep these apart:

- **Domain event**: a business fact inside the core. Example: `PieceMoved`.
- **Integration event**: a message sent to other parts of the system. Example: `GameChanged`.
- **Notification**: a light poke that says something changed and the client should reconcile. Example: `state-changed` or `version-42`.

Do not blur them together.

If the browser only needs to stay fresh, a notification over SSE is enough. The browser can then fetch the new snapshot over normal HTTP.

If you need replay, audit, or animation, keep real events in addition to the snapshot.

## Practical rule

- **Need final state only?** Use snapshots.
- **Need animation or replay?** Use snapshot + event log.
- **Need immediate updates?** Use push, not poll.
- **Need cheap simplicity and low traffic?** Poll can work, but it is still traffic.

## Adapter choice

The core stays fixed. The adapter should fit the shape of the work.

Ask:

- Is this request-response or background work?
- Is the caller a human, CLI, browser, service, or scheduler?
- Who owns the state?
- Does state need to survive process death?
- Is the work short-lived or long-running?
- How often will it be called?
- What latency is acceptable?
- Do we need HTTP, CLI, queue, job, or session semantics?
- Do we need a live service or a turn-based run?
- Can the adapter stay thin, or does the use case need a richer shell?

If the answers point to:

- immediate response → HTTP server or function
- one-off execution → job or task
- persistent interaction → service or session server
- human or script control → CLI
- agent/human control over held world state → CLI following [[Atomic CLIs]]

## WebSocket

`WebSocket` is **browser native** on the client side.

In the browser, `WebSocket` is built in.

On the server, you provide it with a library or framework.

### Client

```js
const ws = new WebSocket("wss://example.com/game/17");

ws.addEventListener("open", () => {
  ws.send(JSON.stringify({ type: "subscribe", gameId: 17 }));
});

ws.addEventListener("message", (event) => {
  const msg = JSON.parse(event.data);

  if (msg.type === "snapshot") {
    renderBoard(msg.state);
  }

  if (msg.type === "event") {
    applyMove(msg.move);
    animateMove(msg.move);
  }
});

function sendMove(direction) {
  ws.send(JSON.stringify({
    type: "move",
    direction
  }));
}
```

### Server

```js
import { WebSocketServer } from "ws";

const wss = new WebSocketServer({ port: 8080 });
const games = new Map();
const clients = new Map();
const events = new Map();

wss.on("connection", (ws) => {
  let gameId = null;

  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());

    if (msg.type === "subscribe") {
      gameId = msg.gameId;

      if (!clients.has(gameId)) clients.set(gameId, new Set());
      clients.get(gameId).add(ws);

      ws.send(JSON.stringify({
        type: "snapshot",
        state: games.get(gameId)
      }));

      return;
    }

    if (msg.type === "move") {
      const state = games.get(gameId);
      const result = applyMove(state, msg.direction);

      games.set(gameId, result.state);

      const evt = {
        type: "event",
        seq: nextSeq(gameId),
        move: msg.direction,
        stateVersion: result.version
      };

      if (!events.has(gameId)) events.set(gameId, []);
      events.get(gameId).push(evt);

      broadcast(gameId, evt);
    }
  });

  ws.on("close", () => {
    if (gameId && clients.has(gameId)) {
      clients.get(gameId).delete(ws);
    }
  });
});

function broadcast(gameId, msg) {
  const set = clients.get(gameId);
  if (!set) return;
  const data = JSON.stringify(msg);
  for (const ws of set) ws.send(data);
}
```

## Server-Sent Events

Use SSE when the server needs to push updates and the browser only needs to listen.

The browser sends commands with normal HTTP requests.

### Client

```js
const es = new EventSource("/game/17/events");

es.addEventListener("snapshot", (event) => {
  const msg = JSON.parse(event.data);
  renderBoard(msg.state);
});

es.addEventListener("move", (event) => {
  const msg = JSON.parse(event.data);
  applyMove(msg.move);
  animateMove(msg.move);
});

es.onerror = () => {
  console.log("stream dropped; browser will retry");
};

async function sendMove(direction) {
  await fetch("/game/17/move", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ direction })
  });
}
```

### Server

```js
import http from "node:http";

const games = new Map();
const listeners = new Map();

http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/game/17/events") {
    const gameId = 17;

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive"
    });

    writeEvent(res, "snapshot", {
      state: games.get(gameId)
    });

    if (!listeners.has(gameId)) listeners.set(gameId, new Set());
    listeners.get(gameId).add(res);

    req.on("close", () => listeners.get(gameId).delete(res));
    return;
  }

  if (req.method === "POST" && req.url === "/game/17/move") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      const { direction } = JSON.parse(body);
      const gameId = 17;

      const result = applyMove(games.get(gameId), direction);
      games.set(gameId, result.state);

      publish(gameId, "move", {
        direction,
        seq: nextSeq(gameId)
      });

      res.writeHead(204);
      res.end();
    });
    return;
  }

  res.writeHead(404);
  res.end();
}).listen(8080);

function writeEvent(res, eventName, data) {
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function publish(gameId, eventName, data) {
  const set = listeners.get(gameId);
  if (!set) return;
  for (const res of set) writeEvent(res, eventName, data);
}
```

## SignalR

SignalR is a higher-level pub/sub layer with reconnects and groups.

It is not Azure-only, but it is strongly associated with the Microsoft stack. The browser client is JavaScript. Server-side code is commonly .NET, though the idea is broader than that.

### Client

```js
import * as signalR from "@microsoft/signalr";

const connection = new signalR.HubConnectionBuilder()
  .withUrl("/hubs/game")
  .withAutomaticReconnect()
  .build();

connection.on("snapshot", (state) => {
  renderBoard(state);
});

connection.on("move", (move) => {
  applyMove(move);
  animateMove(move);
});

await connection.start();
await connection.invoke("Subscribe", 17);

async function sendMove(direction) {
  await connection.invoke("Move", 17, direction);
}
```

### Server concept

```js
// Conceptual only.
// SignalR server code is commonly .NET in Azure.

class GameHub {
  async Subscribe(gameId, context) {
    context.send("snapshot", games.get(gameId));
  }

  async Move(gameId, direction, context) {
    const result = applyMove(games.get(gameId), direction);
    games.set(gameId, result.state);

    context.broadcastToGroup(gameId, "move", {
      direction,
      seq: nextSeq(gameId)
    });
  }
}
```

## Choosing between SSE, WebSocket, and SignalR

A rough rule:

| Need | Pick | Why |
| --- | --- | --- |
| Server only needs to notify the browser | SSE | Browser gets a stream; client can use normal HTTP for commands |
| Browser and server need live back-and-forth | WebSocket | One long-lived two-way channel |
| You want a higher-level real-time abstraction | SignalR | Groups, reconnects, and transport fallback |

For many apps, SSE is enough when:

- client-to-server actions already use normal HTTP
- the browser only needs to know that meaningful state changed
- the client can fetch fresh state after the poke

That makes SSE a good fit for reconciliation.

Use WebSocket when the live channel itself matters.

Use SignalR when you want the framework to carry more of the burden.

## Bottom line

Do not start with the transport. Start with the communication need.

If the system needs:

- a one-shot answer → request-response
- a live view → push subscription
- replay or animation → event stream plus snapshot
- slow background work → job or queue

Then pick the thinnest adapter that fits.
