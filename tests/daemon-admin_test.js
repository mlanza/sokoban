import { inspectDaemon } from "../bin/daemon-admin.js";
import { listenOptions } from "../bin/sokoban-daemon.js";

Deno.test("daemon listen resolves bind addresses and preserves host/port options", function () {
  for (const [input, expected] of [
    [{}, {}],
    [{ host: "localhost", port: 8080 }, { host: "localhost", port: 8080 }],
    [{ listen: "127.0.0.1:8080" }, { host: "127.0.0.1", port: 8080 }],
    [{ listen: "[::1]:8080" }, { host: "::1", port: 8080 }],
    [{ listen: "localhost:80" }, { host: "localhost", port: 80 }],
  ]) {
    if (JSON.stringify(listenOptions(input)) !== JSON.stringify(expected)) {
      throw new Error(`Unexpected bind options for ${JSON.stringify(input)}`);
    }
  }
  for (const input of [
    { listen: "http://127.0.0.1:8080" },
    { listen: "localhost" },
    { listen: "localhost:0" },
    { listen: "localhost:65536" },
    { listen: "localhost:8080/path" },
    { listen: "localhost:8080", host: "localhost" },
    { listen: "localhost:8080", port: 8080 },
  ]) {
    let rejected = false;
    try { listenOptions(input); } catch { rejected = true; }
    if (!rejected) throw new Error(`Expected rejection: ${JSON.stringify(input)}`);
  }
});

Deno.test("admin timeout identifies endpoint without asserting daemon absence", async function () {
  async function timeout() {
    throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  }
  try {
    await inspectDaemon("http://127.0.0.1:14317", timeout);
  } catch (error) {
    const expected = "No response from http://127.0.0.1:14317 within 750ms. The daemon may be stopped, unreachable, or unresponsive. Verify the endpoint and that the daemon is running.";
    if (error.message !== expected) throw error;
    return;
  }
  throw new Error("Expected inspection to fail");
});
