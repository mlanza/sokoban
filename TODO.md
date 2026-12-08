# TODO

This is the next-session sketch, not a detailed task list.

The work is in a good place. The main question now is what shape to grow next without losing the stable-core / thin-wrapper design.

## Broad stroke ideas

- [ ] **Keep the shell universal**
  - preserve `sokoban/shell.js` as the shared live component
  - avoid letting wrapper-specific policy leak back into it

- [ ] **Decide how far the catalog adapter should go**
  - keep level resolution separate from boot
  - decide whether other lookup strategies deserve the same adapter shape later

- [ ] **Keep the CLI agent contract explicit**
  - `--agent` stays the universal machine-run flag
  - `compact` is agent-only tooling for context conservation, not gameplay
  - keep the command/help surface honest and obvious

- [ ] **Defer the daemon / multi-session future until the shell is proven solid**
  - see [`daemon.md`](./daemon.md) for the intended shape
  - the daemon is a hard line and only happens when the core/shell jobs are done
  - keep the headless component dependable wherever it lives
  - when the time comes, think through whether sessions share only source, or more than source
  - keep live world state per session
  - leave room for a supervisor process without baking it into the shell

- [ ] **Explore the direct-browser path**
  - a browser mode that can run with less orchestration
  - keep the UI light so it only wires inputs, outputs, and a little event response

- [ ] **Keep the event chronicle useful**
  - preserve the idea that `events` are an audit trail first
  - replay is a capability, but the chronicle should stay easy to inspect

- [ ] **Tighten docs as the next shape settles**
  - keep `stable-core.md` current
  - keep `architecture.md` current
  - keep `README.md` aligned with actual command usage

## Good stopping rule

If a future change starts to feel like a second engine, stop and re-check the boundary.

If it still feels like a thin wrapper around the same core, it is probably on the right track.
