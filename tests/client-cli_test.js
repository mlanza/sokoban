import { connectSession, ensureDaemonHealth, fetchDaemonHealth, healthUrl, interactiveIntentOf, launchIntentOf, normalizeDaemonUrl, operateSession } from "../libs/sokoban/client-cli-core.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

Deno.test("client CLI normalizes daemon URLs and launch intent", function () {
  assert(normalizeDaemonUrl("http://127.0.0.1:4317/") === "http://127.0.0.1:4317", "Expected trailing slash removal.");
  assert(healthUrl("http://127.0.0.1:4317") === "http://127.0.0.1:4317/health", "Expected health URL generation.");
  assert(JSON.stringify(launchIntentOf({})) === JSON.stringify({ mode: "new" }), "Expected create intent without --session-id.");
  assert(JSON.stringify(launchIntentOf({ sessionId: "s7h1q8" })) === JSON.stringify({ mode: "join", sessionId: "s7h1q8", apiKey: null }), "Expected join intent with --session-id.");
});

Deno.test("client CLI rejects invalid launch intent", function () {
  let apiKeyError = null;
  try {
    launchIntentOf({ apiKey: "ak_1" });
  } catch (caught) {
    apiKeyError = caught;
  }
  assert(apiKeyError != null && apiKeyError.message.includes("creating a session with --api-key"), "Expected --api-key to be reserved for joins.");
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

Deno.test("explicit endpoint never self-starts a daemon when unreachable", async function () {
  let started = false;
  const failure = new Error("connect refused");
  try {
    await ensureDaemonHealth({ endpoint: "http://example.test:8080" }, {
      fetcher: async function (url) {
        assert(url === "http://example.test:8080/health", "Expected explicit endpoint health URL");
        throw failure;
      },
      starter: async function () { started = true; },
    });
  } catch (error) {
    assert(error === failure, "Expected original transport failure");
    assert(!started, "Explicit endpoint must suppress local self-start");
    return;
  }
  throw new Error("Expected unreachable endpoint failure");
});

Deno.test("client CLI starts a local daemon when the default endpoint is absent", async function () {
  const calls = [];
  const data = await ensureDaemonHealth({ host: "127.0.0.1", port: 4317, new: true }, {
    fetcher: async function (url) {
      calls.push(url);
      if (calls.length === 1) {
        throw new Error("connect refused");
      }

      return {
        ok: true,
        json: async function () {
          return {
            error: null,
            data: {
              endpoint: "http://127.0.0.1:4317",
              daemonId: "d3k9p2",
              status: "listening",
            },
          };
        },
      };
    },
    starter: async function (host, port) {
      assert(host === "127.0.0.1" && port === 4317, "Expected the client to start the configured local daemon.");
    },
  });

  assert(calls[0] === "http://127.0.0.1:4317/health", "Expected the client to try the default local daemon first.");
  assert(JSON.stringify(data) === JSON.stringify({
    endpoint: "http://127.0.0.1:4317",
    daemonId: "d3k9p2",
    status: "listening",
  }), "Expected the client to retry health after starting the daemon.");
});

Deno.test("client CLI carries session source choices and rejects them on join", function () {
  assert(JSON.stringify(launchIntentOf({ levelData: "boxxle", from: 2, to: 5, level: 3 })) === JSON.stringify({ mode: "new", source: { levelData: "boxxle", from: 2, to: 5, level: 3 } }), "Expected source choices on create intent.");
  let error = null;
  try {
    launchIntentOf({ sessionId: "s7h1q8", from: 2 });
  } catch (caught) {
    error = caught;
  }
  assert(error != null && error.message.includes("require creating a session"), "Expected source choices to require creating a session.");
});

Deno.test("client CLI sends raw command strings with concurrency and requires addressing", async function () {
  for (const request of [
    { kind: "command", command: "undo", concurrency: "abc123" },
    { kind: "command", sessionId: "s1", command: "undo", concurrency: "abc123" },
  ]) {
    let error = null;
    try {
      await operateSession("http://example.test:4317", request, async function () { return { ok: true, json: async function () { return { error: null, data: {} }; } }; });
    } catch (caught) {
      error = caught;
    }
    assert(error != null && error.message.includes("--session-id and --api-key"), `Expected addressing rejection for ${JSON.stringify(request)}.`);
  }
  let sent = null;
  await operateSession("http://example.test:4317", { kind: "command", sessionId: "s1", apiKey: "k", command: "move up right", concurrency: "abc123" }, async function (url, init) {
    sent = { url: String(url), init };
    return { ok: true, json: async function () { return { error: null, data: {} }; } };
  });
  assert(sent.url === "http://example.test:4317/sessions/s1/commands" && sent.init.method === "POST", "Expected command POST.");
  assert(sent.init.body === JSON.stringify({ concurrency: "abc123", command: "move up right" }), "Expected the raw command string with concurrency, unvalidated by the client.");
});

Deno.test("client CLI sends state and lifecycle operations and treats 204 as silent success", async function () {
  const calls = [];
  const fetcher = async function (url, init) {
    calls.push({ url: String(url), init });
    return { status: 204, json: async function () { return { error: null, data: {} }; } };
  };
  const closed = await operateSession("http://example.test:4317", { kind: "close", sessionId: "s1", apiKey: "k" }, fetcher);
  assert(JSON.stringify(closed) === JSON.stringify({ error: null, data: null }), "Expected silent-success envelope for 204.");
  assert(calls[0].url === "http://example.test:4317/sessions/s1/close" && calls[0].init.body === JSON.stringify({ mode: "soft" }), "Expected default soft-close request.");
  await operateSession("http://example.test:4317", { kind: "close", sessionId: "s1", apiKey: "k", mode: "hard" }, fetcher);
  assert(calls[1].init.body === JSON.stringify({ mode: "hard" }), "Expected hard-close request.");
  await operateSession("http://example.test:4317", { kind: "ping", sessionId: "s1", apiKey: "k" }, fetcher);
  assert(calls[2].url === "http://example.test:4317/sessions/s1/ping" && calls[2].init.body === "{}", "Expected ping request.");
  await operateSession("http://example.test:4317", { kind: "disconnect", sessionId: "s1", apiKey: "k" }, fetcher);
  assert(calls[3].url === "http://example.test:4317/sessions/s1/disconnect" && calls[3].init.body === "{}", "Expected disconnect request.");
  await operateSession("http://example.test:4317", { kind: "state", sessionId: "s1", apiKey: "k" }, fetcher);
  assert(calls[4].url === "http://example.test:4317/sessions/s1" && calls[4].init.method === "GET" && !("body" in calls[4].init), "Expected meta-level state GET with no body.");
});

Deno.test("client CLI sends status queries to the queries route without concurrency", async function () {
  let sent = null;
  await operateSession("http://example.test:4317", { kind: "query", sessionId: "s1", apiKey: "k", query: "status" }, async function (url, init) {
    sent = { url: String(url), init };
    return { ok: true, json: async function () { return { error: null, data: {} }; } };
  });
  assert(sent.url === "http://example.test:4317/sessions/s1/queries" && sent.init.method === "POST", "Expected status query POST.");
  assert(sent.init.body === JSON.stringify({ query: "status" }), "Expected the raw query string with no concurrency.");
});

Deno.test("client CLI interactive intent reuses launch intent and rejects intermittent operations", function () {
  assert(JSON.stringify(interactiveIntentOf({ sessionId: "s1", apiKey: "k" })) === JSON.stringify({ mode: "join", sessionId: "s1", apiKey: "k" }), "Expected interactive join intent.");
  assert(JSON.stringify(interactiveIntentOf({ from: 2 })) === JSON.stringify({ mode: "new", source: { from: 2 } }), "Expected interactive create intent with source choices.");
  let kbdError = null;
  try { interactiveIntentOf({ sessionId: "s1", apiKey: "k", kbd: true }); } catch (caught) { kbdError = caught; }
  assert(kbdError != null && kbdError.message.includes("--kbd requires -i"), "Expected --kbd without -i to be rejected.");
  assert(JSON.stringify(interactiveIntentOf({ sessionId: "s1", apiKey: "k", interactive: true, kbd: true })) === JSON.stringify({ mode: "join", sessionId: "s1", apiKey: "k" }), "Expected --kbd accepted with -i.");
  for (const options of [{ sessionId: "s1", apiKey: "k", command: "move up" }, { sessionId: "s1", apiKey: "k", query: "status" }, { sessionId: "s1", apiKey: "k", kind: "state" }]) {
    let error = null;
    try { interactiveIntentOf(options); } catch (caught) { error = caught; }
    assert(error != null && error.message.includes("cannot combine"), "Expected intermittent operations to be rejected with -i.");
  }
});

Deno.test("client CLI sends source choices in the new-session request body", async function () {
  let sent = null;
  await connectSession("http://example.test:4317", { mode: "new", source: { from: 2, level: 3 } }, async function (url, init) {
    sent = init.body;
    return { ok: true, json: async function () { return { error: null, data: {} }; } };
  });
  assert(sent === JSON.stringify({ source: { from: 2, level: 3 } }), "Expected the source selection in the POST body.");
});

Deno.test("client CLI sends new and retained-id join requests to the daemon", async function () {
  const calls = [];
  const newData = await connectSession("http://example.test:4317", { mode: "new" }, async function (url, init) {
    calls.push({ url, init });
    return {
      ok: true,
      json: async function () {
        return {
          error: null,
          data: {
            endpoint: "http://example.test:4317",
            daemonId: "d3k9p2",
            sessionId: "s7h1q8",
            clientId: "c4m8z1",
            apiKey: "ak_3n9p4",
            kind: "cli",
            mode: "intermittent",
            state: null,
            concurrency: "abc123",
          },
        };
      },
    };
  });

  const joinData = await connectSession("http://example.test:4317", { mode: "join", sessionId: "s7h1q8", apiKey: "ak_3n9p4" }, async function (url, init) {
    calls.push({ url, init });
    return {
      ok: true,
      json: async function () {
        return {
          error: null,
          data: {
            endpoint: "http://example.test:4317",
            daemonId: "d3k9p2",
            sessionId: "s7h1q8",
            clientId: "c4m8z1",
            apiKey: "ak_3n9p4",
            kind: "cli",
            mode: "intermittent",
            state: null,
            concurrency: "abc123",
          },
        };
      },
    };
  });

  assert(String(calls[0].url) === "http://example.test:4317/sessions", "Expected new sessions to POST to /sessions.");
  assert(String(calls[1].url) === "http://example.test:4317/sessions/s7h1q8/join", "Expected joins to POST to the session join route.");
  assert(JSON.stringify(newData) === JSON.stringify({
    endpoint: "http://example.test:4317",
    daemonId: "d3k9p2",
    sessionId: "s7h1q8",
    clientId: "c4m8z1",
    apiKey: "ak_3n9p4",
    kind: "cli",
    mode: "intermittent",
    state: null,
    concurrency: "abc123",
  }), "Expected the client to return the new-session response data.");
  assert(JSON.stringify(joinData) === JSON.stringify({
    endpoint: "http://example.test:4317",
    daemonId: "d3k9p2",
    sessionId: "s7h1q8",
    clientId: "c4m8z1",
    apiKey: "ak_3n9p4",
    kind: "cli",
    mode: "intermittent",
    state: null,
    concurrency: "abc123",
  }), "Expected the client to return the retained-identity join response data.");
});
