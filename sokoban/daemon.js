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

export function requestHandler(host, port, daemonId) {
  const data = healthData(host, port, daemonId);
  return function (request) {
    const { pathname } = new URL(request.url);
    if (request.method === "GET" && (pathname === "/" || pathname === "/health")) {
      return Response.json(makeEnvelope(data));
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
  const server = Deno.serve({ hostname: host, port }, requestHandler(host, port, daemonId));
  return { daemonId, endpoint, server };
}

if (import.meta.main) {
  await new Command()
    .name("sokoban-daemon")
    .description("Start the Sokoban daemon tracer bullet.")
    .option("--host <host:string>", "Bind host.", { default: "127.0.0.1" })
    .option("--port <port:number>", "Bind port.", { default: 4317 })
    .action(async options => {
      const { server } = await startDaemon(options);
      await server.finished;
    })
    .parse(Deno.args);
}
