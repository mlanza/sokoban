# Client CLI Windows Wrapper

## Contract

CMD launcher for Windows, usable from CMD or PowerShell. `%~dp0` locates the sibling JS entry point; `%*` forwards arguments and `%ERRORLEVEL%` preserves exit status. Requires Deno on PATH. Add `bin/` to PATH to invoke `client-cli` directly.

## Validation

`deno task check-client-cli` selects this wrapper on Windows. Only the Unix branch has been run on the current Mac; Windows execution remains unverified. [Client companion](../sokoban/client-cli.js.md) owns application behavior.

## TODOs

- TODO Run wrapper startup and reuse checks on Windows
