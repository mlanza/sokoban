import { endpointOf, healthData, makeEnvelope, requestHandler } from "../sokoban/daemon.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

Deno.test("daemon tracer bullet builds the expected endpoint and health payload", function () {
  const data = healthData("127.0.0.1", 4317, "d3k9p2");
  assert(endpointOf("127.0.0.1", 4317) === "http://127.0.0.1:4317", "Expected endpoint formatting to be stable.");
  assert(JSON.stringify(data) === JSON.stringify({
    endpoint: "http://127.0.0.1:4317",
    daemonId: "d3k9p2",
    status: "listening",
  }), "Expected health payload to advertise the daemon.");
  assert(JSON.stringify(makeEnvelope(data)) === JSON.stringify({ error: null, data }), "Expected success envelope shape.");
});

Deno.test("daemon tracer bullet answers health requests and rejects unknown paths", async function () {
  const handler = requestHandler("127.0.0.1", 4317, "d3k9p2");
  const ok = await handler(new Request("http://127.0.0.1:4317/health"));
  assert(ok.status === 200, "Expected /health to succeed.");
  assert(JSON.stringify(await ok.json()) === JSON.stringify({
    error: null,
    data: {
      endpoint: "http://127.0.0.1:4317",
      daemonId: "d3k9p2",
      status: "listening",
    },
  }), "Expected /health to report the daemon.");

  const missing = await handler(new Request("http://127.0.0.1:4317/nope"));
  assert(missing.status === 404, "Expected unknown routes to fail cleanly.");
  assert(JSON.stringify(await missing.json()) === JSON.stringify({
    error: {
      status: 404,
      code: "not-found",
      message: "Not found.",
    },
    data: null,
  }), "Expected unknown routes to preserve the envelope.");
});

Deno.test("daemon shutdown acknowledges before invoking process cleanup", async function () {
  let stopped = false;
  function shutdown() {
    stopped = true;
  }
  const handler = requestHandler("127.0.0.1", 4317, "d3k9p2", shutdown);
  const response = handler(new Request("http://127.0.0.1:4317/shutdown", { method: "POST" }));
  assert(response.status === 204 && response.body === null, "Shutdown must return an empty 204.");
  assert(!stopped, "Shutdown must not close transport before returning the acknowledgement.");
  await new Promise(resolve => setTimeout(resolve, 10));
  assert(stopped, "Shutdown callback must run after acknowledgement.");
});
