# bin

OS-independent command wrappers for the Sokoban CLIs.

## Contents

- `client-cli` — Unix shell wrapper for the client CLI
- `client-cli.cmd` — Windows wrapper for the client CLI
- `daemon-admin` / `daemon-admin.cmd` — Unix/Windows admin wrappers
- `sokoban-daemon` / `sokoban-daemon.cmd` — foreground daemon launchers
- Wrapper companions describe forwarding and platform validation; application contracts live in [Client CLI](../sokoban/client-cli.js.md) and [Daemon Admin](../sokoban/daemon-admin.js.md)

## Usage

Prefer these wrappers over `deno run`. Add this folder to PATH to use the same command names on macOS and Windows:

```sh
client-cli --new
daemon-admin inspect --daemon http://127.0.0.1:4317
daemon-admin stop --daemon http://127.0.0.1:4317
```

From the repository root without PATH setup, use `./bin/client-cli` on Mac or `.\bin\client-cli.cmd` on Windows. Both CLIs emit JSON and exit; only the daemon stays running.
