# Browser UI

## Responsibilities

Browser entry point: DOM rendering, controls, animation, solved labels, and delayed level progression. Selects a browser client at the edge through [libs/sokoban/main/client-selection.js](./libs/sokoban/main/client-selection.js.md); no longer constructs or loads a shell directly. Pure game rules remain in core.js and operational state stays behind the client interface.

## Board scaling

On each full board render, `main.js` marks `#board` with a size-tier class from its larger dimension — `small` (≤10 rows or columns), `medium` (11–19), `large` (≥20) — and `main.css` scales the board (`zoom`) by that tier crossed with a viewport tier: full width, half width (split screen), and quarter width (a four-quadrant window). Smaller windows and larger boards scale the board down so it fits its window; small boards scale up in full windows. The tiers are width breakpoints (1100px / 560px), not a continuum, with height-guard queries stepping zoom down further in short windows. Because stepped tiers can still lop parts of the board off at intermediate drag sizes, `main.js` also runs an overflow guard on load and on window resize: it measures the board against the viewport and transition-scales it down (never up past its CSS tier) until it fits both dimensions.

## Move counter

The upper-left counter displays `world.moves` directly, never counts event records. It shares the Level marker's font and has a fixed three-character numeric slot with right-aligned digits, keeping the word `moves` stationary. The world counter changes only on registered board movement and is restored by history operations/checkpoint reset.

## Sounds

While rendering, `#board` announces gameplay events as DOM events: `walk` when the worker's position changes, `push` when a crate moves, `rumble` when a solve's bump lands, `triumph` right after it on levels that have a next level, and `yeah` instead on the final level, when the leap happens. [sounds.js](./libs/sokoban/main/sounds.js) preloads `audio/walk.wav`, `audio/push.wav`, `audio/rumble.wav`, `audio/triumph.wav`, and `audio/yeah.wav`, plays them on those events, and resumes the `AudioContext` on the first key press or tap (browser autoplay rules). A push move announces both `walk` and `push`, so it sounds the foot patter and the crate scrape together. Movement events fire at the start of the 300 ms walk cycle and the 300 ms crate slide, so the sound leads the motion. The solve events are scheduled to match `main.css`: `.solved` delays the board bump by 500 ms, so the rumble fires then, then the triumph at 800 ms on non-final levels or the cheer at 3000 ms with the final level's leap; pending solve timers are cleared if the solve is undone or the board changes first. Failed audio loads are swallowed: sound is decorative and never breaks the game.

## Client integration

Wait for `connect` to return a ready client, then subscribe to current/prior worlds for rendering. The default or explicit embedded adapter preserves the existing game, level/range options, and controls. Connection failures show a visible alert and do not silently switch backends. Immediately after reading configuration, a daemon `apiKey` query parameter is removed from the visible URL with `history.replaceState` (other parameters and the hash are preserved) so the credential does not linger in the address bar, title, or copied links; the authorizing key is first remembered in `localStorage` per session so reloading the stripped URL reattaches instead of failing configuration.

Escape/reset uses the [Web Transition](./libs/sokoban/main/reset.js.md): play slump and hold its final frame, fade out, invoke and await reset, allow position slides to settle while hidden, then fade back in. Level changes reuse the same fade-out/fade-in motion without the slump, except that when the incoming board's worker start tile is known ahead (pure selection data) they use the [level walk](./libs/sokoban/main/level-walk.js.md) instead: the board fades out around the worker, he walks orthogonally to the incoming start tile while the new board is still faded, and the board fades in around him. This applies to manual `prev`/`next` and automatic progression alike; reset is unchanged. It cancels walking/solved timers, suppresses walking during transitions, ignores new input during the transition, and always cleans up without reloading the page or replacing the client. Unsupported reset or navigation capabilities do not animate. Reset restores a level-entry checkpoint and flushes history, so undo/redo cannot revive the abandoned attempt. Ordinary move undo continues to use reverse walking.

Commands are serialized through a promise queue so async implementations can share the same controls. History-operation context lasts until command completion, preserving rewind animation and cancellation of solved-level progression. Unavailable history remains silent; other failures report diagnostics. Automatic progression requires the client's next capability and uses the same level-transition effect.

The client closes on non-cached page exit; pages retained in the back-forward cache keep their client. The client owns subscription cleanup. Browser rendering does not invent remote game state or locally execute unsupported daemon operations.

## Validation

[Browser contract tests](./tests/web-client_test.js) and [shortcut tests](./tests/web-controls_test.js) cover the adapter and control contract. A real headless Chrome run verified embedded initial rendering, keyboard moves, undo/redo, slump-before-reset with no page reload, navigation, solving level 1, automatic next-level progression, default level/range options, and visible daemon-not-ready selection without fallback. Exploratory receipts live in ignored `.work/`.

## TODOs

- TODO [#B] Display remote connection state and adapt unsupported controls as daemon capabilities arrive
- TODO Revisit page lifecycle cleanup when persistent remote subscriptions exist
