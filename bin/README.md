# bin

Executables for the Sokoban CLIs: each Cliffy program (`*.js`) lives beside its OS-independent wrappers, with its source-file companion. Reusable libraries live in [`libs/sokoban/`](../libs/sokoban/README.md).

## Contents

- `client-cli` — Unix shell wrapper for the client CLI
- `client-cli.cmd` — Windows wrapper for the client CLI
- `daemon-admin` / `daemon-admin.cmd` — Unix/Windows admin wrappers
- `sokoban-daemon` / `sokoban-daemon.cmd` — foreground daemon launchers
- `sokoban` / `sokoban.cmd` — atomic CLI launcher (world state held by the caller)
- `client-cli.js`, `daemon-admin.js`, `sokoban-daemon.js`, `sokoban.js` — the programs the wrappers run; each has a same-name `.js.md` companion
- Wrapper companions describe forwarding and platform validation; application contracts live in [Client CLI](../bin/client-cli.js.md) and [Daemon Admin](../bin/daemon-admin.js.md)

## Usage

Prefer these wrappers over `deno run`. Add this folder to PATH to use the same command names on macOS and Windows:

```sh
client-cli session new
daemon-admin inspect --endpoint http://127.0.0.1:4317
daemon-admin stop --endpoint http://127.0.0.1:4317
```

From the repository root without PATH setup, use `./bin/client-cli` on Mac or `.\bin\client-cli.cmd` on Windows. Both CLIs emit JSON and exit; only the daemon stays running. The agent-facing CLIs follow [[Atomic CLIs]]; each companion owns its binding's specifics.
