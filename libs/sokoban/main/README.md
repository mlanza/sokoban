# main — Web Host Layer for main.js

Host-side helpers used by the root web entry point, [main.js](../../../main.js), and the Neutralino desktop bootstrap that stages it. They are not standalone programs and nothing in `bin/` or the game libraries imports them; `main.js` and the desktop bootstrap are their production importers (tests import them directly). This folder delineates them from the host-generic client libraries beside them (`../interactive-client.js`, `../daemon-client.js`, `../embedded-client.js`), which the browser page and the interactive CLI share.

## Contents

- `client-selection.js` — URL configuration (`configFromSearch`), apiKey stripping/remembering, and explicit embedded-vs-daemon module selection via `connect(config)`; see [client-selection.js.md](./client-selection.js.md)
- `open-level.js` — one-shot `sessionStorage` handoff for a `.sok` file chosen outside the web app (the Neutralino File menu)
- `controls.js` — pure DOM keyboard-event → undo/redo shortcut mapping (`historyCommand`)
- `sounds.js` — preloads short one-shots and plays them on board gameplay events (`createSounds`)
- `sound-set.js` — the game's sound files and per-sound playback levels, shared by `main.js` and the `sound-check` task
- `reset.js` — reset/level transition timing and effect sequencing; see [reset.js.md](./reset.js.md)
- `level-walk.js` — the orthogonal post-fade walk the worker takes between boards on a level change (also used for manual `prev`/`next`); see [level-walk.js.md](./level-walk.js.md)

The interactive CLI uses none of these: it configures `kind: "cli"` itself, maps its own keys in `../tui.js`, and has no transitions.
