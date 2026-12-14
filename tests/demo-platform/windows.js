// Windows process policy; execution is supplied by the caller.
const literal = value => `'${String(value).replaceAll("'", "''")}'`;

export function command(command, args, denoPath) {
  return command.startsWith("bin/")
    ? { command: denoPath, args: ["run", "--allow-read", "--allow-net", `${command}.js`, ...args] }
    : { command, args };
}

function backgroundCommand(args, directory, name, denoPath) {
  // Start-Process detaches the daemon and redirects its streams to files,
  // so neither inherited pipes nor the presentation process own its lifetime.
  const script = `$p = Start-Process -FilePath ${literal(denoPath)} -ArgumentList ${args.map(literal).join(",")} -WorkingDirectory (Get-Location).Path -RedirectStandardOutput ${literal(`${directory}/${name}.log`)} -RedirectStandardError ${literal(`${directory}/${name}-error.log`)} -WindowStyle Hidden -PassThru; $p.Id | Set-Content ${literal(`${directory}/${name}.pid`)}`;
  return { command: "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference = 'Stop'; " + script] };
}

export function daemonCommand(port, directory, denoPath) {
  return backgroundCommand(["run", "--allow-read", "--allow-net", "bin/sokoban-daemon.js", "--agent", "--host", "127.0.0.1", "--port", port], directory, "daemon", denoPath);
}

export function serverCommand(directory, denoPath) {
  return backgroundCommand(["run", "--allow-net", "--allow-read", "serve.js"], directory, "server", denoPath);
}
