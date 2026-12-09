#!/usr/bin/env -S deno run --allow-net

import { Command } from "jsr:@cliffy/command";

export function endpointOf(host, port) {
  return `http://${host}:${port}`;
}

export function makeEnvelope(data, error = null) {
  return { error, data };
}

export function healthData(host, port, daemonId) {
  return {
    endpoint: endpointOf(host, port),
    daemonId,
    status: "listening",
  };
}

export function requestHandler(host, port, daemonId, shutdown = null) {
  const data = healthData(host, port, daemonId);
  return function (request) {
    const { pathname } = new URL(request.url);
    if (request.method === "GET" && (pathname === "/" || pathname === "/health")) {
      return Response.json(makeEnvelope(data));
    }

    if (request.method === "POST" && pathname === "/shutdown" && shutdown != null) {
      setTimeout(shutdown, 0);
      return new Response(null, { status: 204 });
    }

    return Response.json(makeEnvelope(null, {
      status: 404,
      code: "not-found",
      message: "Not found.",
    }), { status: 404 });
  };
}

export async function startDaemon({ host = "127.0.0.1", port = 4317 } = {}) {
  const daemonId = crypto.randomUUID().slice(0, 6);
  const endpoint = endpointOf(host, port);
  console.error(`Sokoban daemon listening at ${endpoint}`);
  function shutdown() {
    return server.shutdown();
  }
  const server = Deno.serve({ hostname: host, port }, requestHandler(host, port, daemonId, shutdown));
  return { daemonId, endpoint, server };
}

if (import.meta.main) {
  await new Command()
    .helpOption("-h, --help", "Show usage, examples, and current limitations.", { standalone: false })
    .name("sokoban-daemon")
    .description(`Long-running Sokoban HTTP daemon; client and admin CLIs exit after requests.

TRACER BULLET: starts with zero sessions and exposes health metadata and
administrative shutdown only. Game session management is not implemented yet.

Defaults to loopback port 4317. Use different ports for multiple daemons.
Startup diagnostics go to stderr. Stop with daemon-admin stop --daemon <url>.
This POC is not a security boundary; do not expose it to untrusted networks.`)
    .globalOption("--agent", "Agent invocation; same protocol, no interactive prompts.")
    .example("Start locally", "sokoban-daemon --host 127.0.0.1 --port 4317")
    .example("Another daemon", "sokoban-daemon --port 4318")
    .option("--host <host:string>", "Bind host.", { default: "127.0.0.1" })
    .option("--port <port:number>", "Bind port (1-65535; choose an unused port).", { default: 4317 })
    .action(async options => {
      const { server } = await startDaemon(options);
      await server.finished;
    })
    .parse(Deno.args);
}
