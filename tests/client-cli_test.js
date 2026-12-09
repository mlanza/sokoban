import { fetchDaemonHealth, healthUrl, launchIntentOf, normalizeDaemonUrl } from "../sokoban/client-cli.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

Deno.test("client CLI normalizes daemon URLs and launch intent", function () {
  assert(normalizeDaemonUrl("http://127.0.0.1:4317/") === "http://127.0.0.1:4317", "Expected trailing slash removal.");
  assert(healthUrl("http://127.0.0.1:4317") === "http://127.0.0.1:4317/health", "Expected health URL generation.");
  assert(JSON.stringify(launchIntentOf({ new: true })) === JSON.stringify({ mode: "new" }), "Expected --new intent.");
  assert(JSON.stringify(launchIntentOf({ session: "s7h1q8" })) === JSON.stringify({ mode: "join", sessionId: "s7h1q8" }), "Expected --session intent.");
});

Deno.test("client CLI rejects ambiguous launch intent", function () {
  for (const options of [{}, { new: true, session: "s7h1q8" }]) {
    let error = null;
    try {
      launchIntentOf(options);
    } catch (caught) {
      error = caught;
    }
    assert(error != null && error.message.includes("--session <id> or --new"), "Expected launch intent validation.");
  }
});

Deno.test("client CLI extracts daemon health data from an envelope", async function () {
  const data = await fetchDaemonHealth("http://example.test:4317", async function (url) {
    assert(url === "http://example.test:4317/health", "Expected the client to fetch the daemon health route.");
    return {
      ok: true,
      json: async function () {
        return {
          error: null,
          data: {
            endpoint: "http://example.test:4317",
            daemonId: "d3k9p2",
            status: "listening",
          },
        };
      },
    };
  });

  assert(JSON.stringify(data) === JSON.stringify({
    endpoint: "http://example.test:4317",
    daemonId: "d3k9p2",
    status: "listening",
  }), "Expected the client to return the response data.");
});
