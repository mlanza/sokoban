import { inspectDaemon } from "../bin/daemon-admin.js";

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
