import * as windows from "./demo-platform/windows.js";
import * as posix from "./demo-platform/posix.js";

// Composition boundary: inject execution, runtime path, and optionally a policy
// module. The shared demo never needs to know which OS starts its processes.
export function createProcessAdapter({ os, denoPath, execute, policy = os === "windows" ? windows : posix }) {
  async function run(command, args, input = null, timeoutMs = 0) {
    const invocation = policy.command(command, args, denoPath);
    return await execute(invocation.command, invocation.args, input, timeoutMs);
  }

  async function startDaemon(port, directory) {
    const invocation = policy.daemonCommand(port, directory, denoPath);
    const result = await execute(invocation.command, invocation.args, null, 0, true);
    if (result.code !== 0) throw new Error(`daemon launch failed (${result.code}): ${result.stderr}`);
    return result;
  }

  async function startServer(directory) {
    const invocation = policy.serverCommand(directory, denoPath);
    const result = await execute(invocation.command, invocation.args, null, 0, true);
    if (result.code !== 0) throw new Error(`server launch failed (${result.code}): ${result.stderr}`);
    return result;
  }

  return { run, startDaemon, startServer };
}
