import { createProcessAdapter } from "./demo-platform.js";

function assert(value, message) {
  if (!value) throw new Error(message);
}

for (const os of ["windows", "darwin", "linux"]) {
  Deno.test(`demo process adapter: ${os}`, async function () {
    const calls = [];
    async function execute(...args) {
      calls.push(args);
      return { code: 0, stderr: "", stdout: "" };
    }
    const adapter = createProcessAdapter({ os, denoPath: "C:/Program Files/deno.exe", execute });
    await adapter.run("bin/sokoban", ["--agent", "init", "1"], "input", 123);
    assert(calls[0][0] === (os === "windows" ? "C:/Program Files/deno.exe" : "bin/sokoban"), "OS command selection");
    assert(calls[0][2] === "input" && calls[0][3] === 123, "stdin and timeout preserved");
    if (os === "windows") assert(calls[0][1].includes("bin/sokoban.js"), "JavaScript entry point");
    await adapter.run("browser", ["--help"]);
    assert(calls[1][0] === "browser", "external tool preserved");
    await adapter.startDaemon("4327", ".work/demo");
    await adapter.startServer(".work/demo");
    assert(calls[2][0] === (os === "windows" ? "powershell.exe" : "/bin/sh"), "background launcher selection");
    assert(calls[3][1].join(" ").includes("serve.js"), "server launch entry point");
    assert(calls[2][4] === true && calls[3][4] === true, "background launchers must not inherit pipes");
    await adapter.playAudio(".work/demo/speech-0.wav");
    assert(calls[4][0] === (os === "windows" ? "powershell.exe" : os === "darwin" ? "afplay" : "ffplay"), "native audio player");
    await adapter.closeWindow("12345", "session-id");
    assert(calls[5][0] === (os === "windows" ? "powershell.exe" : "browser"), "supported window-close interface");
  });
}

Deno.test("demo accepts an injected policy and reports launch failures", async function () {
  const policy = {
    command: (command, args) => ({ command: `fake:${command}`, args }),
    daemonCommand: () => ({ command: "fake:daemon", args: [] }),
    serverCommand: () => ({ command: "fake:server", args: [] }),
  };
  const adapter = createProcessAdapter({ os: "windows", denoPath: "unused", policy, execute: async () => ({ code: 1, stderr: "failure" }) });
  for (const launch of [() => adapter.startDaemon("4327", ".work/demo"), () => adapter.startServer(".work/demo")]) {
    let rejected = false;
    try { await launch(); } catch (err) { rejected = err.message.includes("failure"); }
    assert(rejected, "failed launch must be reported");
  }
});
