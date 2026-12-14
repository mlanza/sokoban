# main — Web Host Layer for main.js

Host-side helpers used only by the root web entry point, [main.js](../../../main.js). They are not standalone programs and nothing in `bin/` or elsewhere in `libs/` imports them; `main.js` is their sole production importer (tests import them directly). This folder delineates them from the host-generic client libraries beside them (`../interactive-client.js`, `../daemon-client.js`, `../embedded-client.js`), which the browser page and the interactive CLI share.

## Contents

- `client-selection.js` — URL configuration (`configFromSearch`), apiKey stripping/remembering, and explicit embedded-vs-daemon module selection via `connect(config)`; see [client-selection.js.md](./client-selection.js.md)
- `controls.js` — pure DOM keyboard-event → undo/redo shortcut mapping (`historyCommand`)
- `reset.js` — reset/level transition timing and effect sequencing; see [reset.js.md](./reset.js.md)
- `level-walk.js` — the orthogonal post-fade walk the worker takes between boards on a level change (also used for manual `prev`/`next`); see [level-walk.js.md](./level-walk.js.md)

The interactive CLI uses none of these: it configures `kind: "cli"` itself, maps its own keys in `../tui.js`, and has no transitions.
