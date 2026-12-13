# TUI PTY Check

## Responsibilities

End-to-end canary for the interactive TUI client that fake-stream tests cannot cover: spawn a real daemon, run the actual `bin/client-cli -i` under a pseudo-terminal, and prove on-screen rendering (board and status above it, partial typed buffer, visible block cursor), arrow/control keys ignored without `--kbd`, typed and external moves landing in the same daemon session, resize sharing (shrink to board-only, zoom back out to restore), and clean terminal restore on Ctrl-C (`ESC[0K` line framing, alternate screen entered and left, exit 0). This check caught the whole-line-erase bug invisible to fake-output assertions.

## Validation

`deno task check-tui-pty` from the repository root (Unix only; needs `python3`). Not part of `deno task check`: PTY timing makes it a manual canary, not a gate. Set `SOKOBAN_TUI_PTY_PORT` if the default daemon port is taken
