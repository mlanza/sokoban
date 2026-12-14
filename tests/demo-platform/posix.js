// macOS/Linux keep their executable wrappers and detached nohup host.
const quote = value => `'${String(value).replaceAll("'", "'\\''")}'`;

export function command(command, args) {
  return { command, args };
}

export function audioCommand(path, os) {
  return os === "darwin"
    ? { command: "afplay", args: [path] }
    : { command: "ffplay", args: ["-nodisp", "-autoexit", "-loglevel", "quiet", path] };
}

export function closeWindowCommand(windowId, sessionId) {
  return { command: "browser", args: ["tabs", "close", "--browser", "Vivaldi", "--agent", "--window-id", String(windowId), "--url", sessionId] };
}

export function serverCommand(directory) {
  return {
    command: "/bin/sh",
    args: ["-c", `nohup deno run --allow-net --allow-read serve.js > ${quote(`${directory}/server.log`)} 2>&1 < /dev/null & echo $! > ${quote(`${directory}/server.pid`)}`],
  };
}

export function daemonCommand(port, directory) {
  return {
    command: "/bin/sh",
    args: ["-c", `nohup ./bin/sokoban-daemon --agent --host 127.0.0.1 --port ${quote(port)} > ${quote(`${directory}/daemon.log`)} 2>&1 < /dev/null & echo $! > ${quote(`${directory}/daemon.pid`)}`],
  };
}
