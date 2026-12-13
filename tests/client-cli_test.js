import { commandOf, connectSession, ensureDaemonHealth, fetchDaemonHealth, healthUrl, interactiveIntentOf, launchIntentOf, normalizeDaemonUrl, operateSession } from "../libs/sokoban/client-cli-core.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

Deno.test("client CLI normalizes daemon URLs and launch intent", function () {
  assert(normalizeDaemonUrl("http://127.0.0.1:4317/") === "http://127.0.0.1:4317", "Expected trailing slash removal.");
  assert(healthUrl("http://127.0.0.1:4317") === "http://127.0.0.1:4317/health", "Expected health URL generation.");
  assert(JSON.stringify(launchIntentOf({ new: true })) === JSON.stringify({ mode: "new" }), "Expected --new intent.");
  assert(JSON.stringify(launchIntentOf({ session: "s7h1q8" })) === JSON.stringify({ mode: "join", sessionId: "s7h1q8", apiKey: null }), "Expected --session intent.");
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

  let apiKeyError = null;
  try {
    launchIntentOf({ new: true, apiKey: "ak_1" });
  } catch (caught) {
    apiKeyError = caught;
  }
  assert(apiKeyError != null && apiKeyError.message.includes("--new with --api-key"), "Expected --api-key to be reserved for joins.");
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

Deno.test("client CLI carries --new source choices and rejects them on join", function () {
  assert(JSON.stringify(launchIntentOf({ new: true, file: "./x.sok", from: 2, to: 5, level: 3 })) === JSON.stringify({ mode: "new", source: { file: "./x.sok", from: 2, to: 5, level: 3 } }), "Expected source choices on new-session intent.");
  let error = null;
  try {
    launchIntentOf({ session: "s7h1q8", from: 2 });
  } catch (caught) {
    error = caught;
  }
  assert(error != null && error.message.includes("require --new"), "Expected source choices to require --new.");
});

Deno.test("client CLI selects exactly one operation and sends meta commands", async function () {
  assert(commandOf({}) === null, "No operation flag means connect-only.");
  assert(JSON.stringify(commandOf({ session: "s1", apiKey: "k", undo: true })) === JSON.stringify({ type: "undo" }), "Expected undo command.");
  assert(JSON.stringify(commandOf({ session: "s1", apiKey: "k", move: "up" })) === JSON.stringify({ type: "move", details: { direction: "up" } }), "Expected move command.");
  for (const options of [
    { session: "s1", apiKey: "k", snapshot: true, undo: true },
    { session: "s1", apiKey: "k", move: "up", next: true },
    { session: "s1", undo: true },
    { new: true, undo: true },
  ]) {
    let error = null;
    try {
      commandOf(options);
    } catch (caught) {
      error = caught;
    }
    assert(error != null, `Expected rejection for ${JSON.stringify(options)}.`);
  }
  let sent = null;
  await operateSession("http://example.test:4317", { session: "s1", apiKey: "k", redo: true, concurrency: "abc123" }, async function (url, init) {
    sent = { url: String(url), init };
    return { ok: true, json: async function () { return { error: null, data: {} }; } };
  });
  assert(sent.url === "http://example.test:4317/sessions/s1/commands" && sent.init.method === "POST", "Expected meta command POST.");
  assert(sent.init.body === JSON.stringify({ concurrency: "abc123", command: { type: "redo" } }), "Expected redo body with concurrency.");
});

Deno.test("client CLI sends disconnect and close operations and treats 204 as silent success", async function () {
  assert(JSON.stringify(commandOf({ session: "s1", apiKey: "k", close: "hard" })) === JSON.stringify({ type: "close", mode: "hard" }), "Expected close command.");
  assert(JSON.stringify(commandOf({ session: "s1", apiKey: "k", disconnect: true })) === JSON.stringify({ type: "disconnect" }), "Expected disconnect command.");
  let error = null;
  try {
    commandOf({ session: "s1", apiKey: "k", close: "explode" });
  } catch (caught) {
    error = caught;
  }
  assert(error != null && error.message.includes("soft or hard"), "Expected close mode validation.");
  const calls = [];
  const fetcher = async function (url, init) {
    calls.push({ url: String(url), init });
    return { status: 204 };
  };
  const closed = await operateSession("http://example.test:4317", { session: "s1", apiKey: "k", close: "soft" }, fetcher);
  assert(JSON.stringify(closed) === JSON.stringify({ error: null, data: null }), "Expected silent-success envelope for 204.");
  assert(calls[0].url === "http://example.test:4317/sessions/s1/close" && calls[0].init.body === JSON.stringify({ mode: "soft" }), "Expected soft-close request.");
  await operateSession("http://example.test:4317", { session: "s1", apiKey: "k", ping: true }, fetcher);
  assert(calls[1].url === "http://example.test:4317/sessions/s1/ping" && calls[1].init.body === "{}", "Expected ping request.");
  await operateSession("http://example.test:4317", { session: "s1", apiKey: "k", disconnect: true }, fetcher);
  assert(calls[2].url === "http://example.test:4317/sessions/s1/disconnect" && calls[2].init.body === "{}", "Expected disconnect request.");
});

Deno.test("client CLI sends status queries to the queries route without concurrency", async function () {
  let sent = null;
  await operateSession("http://example.test:4317", { session: "s1", apiKey: "k", status: true }, async function (url, init) {
    sent = { url: String(url), init };
    return { ok: true, json: async function () { return { error: null, data: {} }; } };
  });
  assert(sent.url === "http://example.test:4317/sessions/s1/queries" && sent.init.method === "POST", "Expected status query POST.");
  assert(sent.init.body === JSON.stringify({ query: { type: "status" } }), "Expected status query body with no concurrency.");
});

Deno.test("client CLI interactive intent reuses launch intent and rejects intermittent operations", function () {
  assert(JSON.stringify(interactiveIntentOf({ session: "s1", apiKey: "k" })) === JSON.stringify({ mode: "join", sessionId: "s1", apiKey: "k" }), "Expected interactive join intent.");
  assert(JSON.stringify(interactiveIntentOf({ new: true, from: 2 })) === JSON.stringify({ mode: "new", source: { from: 2 } }), "Expected interactive new-session intent with source choices.");
  let kbdError = null;
  try { interactiveIntentOf({ session: "s1", apiKey: "k", kbd: true }); } catch (caught) { kbdError = caught; }
  assert(kbdError != null && kbdError.message.includes("--kbd requires -i"), "Expected --kbd without -i to be rejected.");
  assert(JSON.stringify(interactiveIntentOf({ session: "s1", apiKey: "k", interactive: true, kbd: true })) === JSON.stringify({ mode: "join", sessionId: "s1", apiKey: "k" }), "Expected --kbd accepted with -i.");
  for (const options of [{ session: "s1", apiKey: "k", move: "up" }, { session: "s1", apiKey: "k", snapshot: true }]) {
    let error = null;
    try { interactiveIntentOf(options); } catch (caught) { error = caught; }
    assert(error != null && error.message.includes("cannot combine"), "Expected intermittent flags to be rejected with -i.");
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
