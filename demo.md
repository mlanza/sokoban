# Demo: Four Boards, One Daemon, Driven by an Agent

A playbook, not a program. Run this by hand (or have an agent follow it) to show an audience that an agent can operate the same running game a human is looking at — through the intermittent client CLI, while four browser windows mirror every move live.

The point to land: Sokoban is only the example — a small app, easy to present. The focus is not the game but the architecture underneath it, which is universal and is the same shape in an enterprise-grade app: the domain logic lives in a headless functional core, so different interfaces can attach to the same running game. The human gets the familiar graphical interface; the agent gets the text-based interface it prefers. That clean separation of concerns is what makes agentic operations safe and sane — and it is the idea that must land.

See [Architecture](./architecture.md) for the design rationale and [Daemon](./daemon.md) for the protocol.

## Before you start

- Run everything from the repository root, with Deno on PATH.
- The demo uses a particular daemon endpoint (default `http://127.0.0.1:4327`, distinct from your static server on `8080`). If a daemon is already listening there, the driver attaches to it instead of restarting it — so a daemon left running by a previous demo run (the take-over session) is reused, stale sessions and all; pick a different `--endpoint` for a guaranteed-clean daemon, and stop the demo daemon yourself when you want it gone.
- You will need:
  - `bin/sokoban-daemon` — hosts one independent game session per ID
  - `bin/client-cli` — the intermittent, one-command-then-exit agent CLI
  - `bin/daemon-admin` — inspect/stop the daemon
  - A static file server for the browser app on port `8080`: the driver reuses it if available, or starts it automatically
  - The `browser` tool (for placing windows) and, when presenting, `speak`
- Keep session IDs, API keys, and concurrency tokens in `.work/demo/` (gitignored). Never read them aloud or print keys on screen.
- Speak sparingly. Say what is about to happen, let the boards move, and punctuate each solved level with one short beat of the summation (its own section below). Narration pauses all game moves: the audience should have either narration or action, not competing activity or a long silent hold. Window closing is the exception: schedule it independently for 10 seconds after a confirmed win, even while narration is playing. Do not block narration or subsequent moves on that timer. Do **not** solve the final level: as it comes within a few moves of solved, slow down deliberately, stop, pause, say you were just about to solve it but stopped to show undo, undo several moves, say the closing line, then stop talking.

## 0. Just run it

All of §§1–4 is automated by the committed driver, [`tests/demo.js`](./tests/demo.js). From the repository root:

```sh
deno task demo   # ensure server + pre-flight, then the live presentation (§0 ritual below)
```

The board lineup is hardcoded in the `demo` task in [`deno.jsonc`](./deno.jsonc) — currently `1,2,3,6`, leaving Level 6 unsolved instead of Level 4 — so tweak it there. (Equivalently, run `tests/demo.js` directly with `--levels 1,2,3,4` to restore the default lineup.)

**Pace.** Move pace is set by flags appended to the one `demo` task — they take effect in that same run. There is no setup task to keep in sync and no env var to set or forget: `--fps <n>` sends `n` moves per second in total across the boards still in rotation (default `4`, the previous behaviour), while `--fps-per-window <n>` sends `n` moves per second *per active window* (a window whose board is still in rotation; a solved board's window, still up for its 10-second hold, doesn't count), so the aggregate drops as windows close — `deno task demo --fps-per-window 4` starts at 16 moves/sec with four windows up, then 12, 8, 4. The two flags are mutually exclusive. Rates are paced start-to-start, but a rate beyond what spawning `bin/client-cli` per move can sustain just runs as fast as possible — don't expect `--fps-per-window 4` to literally hit 4 on every window. Unknown, duplicate, or value-less arguments throw (exit 2) instead of being ignored, so a flag can never look honoured when it was not.

**Pre-flight ritual.** Before running anything, the agent says only "One moment.", then does the reading setup: this playbook, the Summation beats it will speak, the levels. Then the agent gets its wits together and says: "I'm ready. Just say go." and waits. Only when the Director says "go" does the agent start the one driver (`deno task demo`). Its first phase verifies that the cached plans solve, the `browser`/`speak` tools exist, and the static server answers. It reuses an answering server or starts one if unreachable, recording its logs and PID in `.work/demo/`. Pre-flight reuses narration cached in `.work/demo/speech-*.wav`, keyed by exact text, explicit voice, and speech endpoint. Missing passages warm the local `speak` service without playback and synthesize once, with progress logged per passage. Pass `--cache-bust` to regenerate every passage; otherwise repeated runs need no synthesis. Changing an implicit service-default voice requires `--cache-bust`. Story beats play the prepared files through the OS audio player, synchronously, rather than waiting for whole-passage synthesis after a win. It uses the speech service's default voice, with `SPEAK_VOICE` and `SPEAK_PORT` overrides respected. No game daemon is started, no sessions are created, and no browser windows are opened during pre-flight; failures exit before speaking or launching the game. When it passes, the same run proceeds immediately: its first spoken line is the "Hang on a second…" of §1, after which it launches the daemon, sessions, and windows live, in view of the audience (§§1–3) — launching the four browser windows is part of the presentation, so the audience watches the agent handle the browsers, too. No demo line is spoken, and no board is touched, before the go.

One invocation then speaks the opening lines, attaches to the daemon already running on the demo endpoint (default port `4327`) or starts one there if none is listening, creates the four sessions, opens and focuses the four quadrant windows, verifies the browser attachments, drives the boards, closes each solved window (resizing the last one full-screen), stops the final board short, shows undo, and leaves the final window open. After the final narration it stops the speech daemon only, leaving the game daemon and web server running so the final board stays playable for take-over. All of that launching happens live, as part of the presentation — the pre-flight phase earlier in the same invocation verifies prerequisites and may start the static server; it does not rehearse the game launch by doing it early. Session IDs, API keys, and tokens stay in `.work/demo/` (gitignored) and are never printed. The steps below spell out what the driver does, for running the demo by hand or debugging it. Process execution is injected through `tests/demo-platform.js`, which selects `tests/demo-platform/windows.js` on Windows and `tests/demo-platform/posix.js` on macOS/Linux. Windows runs the JavaScript CLI entry points through the current Deno executable and detaches hosts with PowerShell `Start-Process`; POSIX retains the executable wrappers and `nohup`. Both adapters leave hosts running after the driver exits. They also select native audio playback and supported window closing. Narration preparation and playback are injected through `tests/demo-narration.js`. Contract tests live in `tests/demo-platform_test.js` and `tests/demo-narration_test.js`.

Move plans come from the Atomic CLI's solve query — no separate solver program is needed:

```sh
./bin/sokoban --agent init <n> --level-data ./level-data/boxxle.sok | ./bin/sokoban --agent query solve
```

Harder levels may need a little longer and a larger heap for the solve step (run it as `deno run --allow-read --allow-net --v8-flags=--max-old-space-size=12288 bin/sokoban.js --agent query solve`; Level 6 takes about a minute that way). Better: bake a discovered solution into the `.sok` as a `:: Solution:` attribute (levels 1–6 of `boxxle.sok` already carry theirs) — `query solve` picks the cache up, replays it, and returns it with `explored: 0` and `cached: true` instead of searching; `--cache-bust` on the query forces a fresh search. A solve query still carries no guarantee — it may report `solved: false` or fail outright. The first three boards require a plan; the final board requires no guarantee, since it is never solved in the demo (pass `--solutions <file>` with a `{ "<level>": ["up", …] }` plan as a fallback if a final level ever has none).

## 1. Launch the daemon

```sh
./bin/sokoban-daemon --agent --listen 127.0.0.1:4327 &
./bin/daemon-admin --agent inspect --endpoint http://127.0.0.1:4327
# expect: status "listening", sessionCount 0
```

Say, before opening any windows:

> "Hang on a second while I get things ready…"

Then get the windows up (§3) before starting the story. Once all four are front and center, open with:

> "Four windows, four running games — same daemon, four separate sessions. I'll move them in turn, from out here."

## 2. Start four sessions, one per level

Create each session with the intermittent CLI. Hand-pick one level per screen: each session's range is exactly that one level (`--from N --to N`), so solving it is a final-level win on that screen. Retain each response — `sessionId`, `apiKey`, and the initial `concurrency` token are all you need afterwards; the daemon keeps the game itself.

```sh
for n in 1 2 3 4; do
  ./bin/client-cli session --agent --endpoint http://127.0.0.1:4327 \
    --level-data boxxle --from $n --to $n --level $n \
    > .work/demo/session$n.json
done
```

Each session is an independent shell loaded with its own starting level. Confirm with `daemon-admin inspect` that there are now four sessions.

## 3. Put all four browsers front and center — before touching anything

This launch is part of the presentation (see the pre-flight ritual in §0): do it live, after the go, where the audience can watch the agent place and focus the windows. Open one browser window per quadrant, each attached to its own session as a daemon-backed (interactive) browser client. The `apiKey` in the URL authorizes the browser's own identity for that session and is stripped from the address bar by the app.

```sh
# browser tabs open --browser Vivaldi --agent --json with URL:
# http://localhost:8080/?backend=daemon&daemon=http://127.0.0.1:4327&sessionId=<id>&apiKey=<key>
# placements:  L1 --x 0% --y 0%  --width 50% --height 50%
#              L2 --x 50% --y 0%  --width 50% --height 50%
#              L3 --x 0% --y 50% --width 50% --height 50%
#              L4 --x 50% --y 50% --width 50% --height 50%
```

Then verify, before making a single move:

- `browser tabs list` shows four tabs titled `Level 1 | Sokoban` through `Level 4 | Sokoban`
- `daemon-admin inspect` shows each session with two clients: a `cli` (intermittent) and a `browser` (interactive), both connected
- Focus each placed window (`browser focus Vivaldi --window-id <id>`) so all four are visible, tiled, and unobstructed

Only now are you allowed to operate the boards. Start the story (the “Four windows…” line from §1) once the windows are up.

## 4. Drive the four sessions in turn

Alternate between the sessions: one move per session per round, each move a separate intermittent `client-cli` invocation carrying the latest concurrency token from that session's previous response.

```sh
./bin/client-cli command "move <up|down|left|right>" --agent --endpoint http://127.0.0.1:4327 \
  --session-id <id> --api-key <key> --concurrency <token>
# stdout: the resulting events plus the new token — keep the token for the next move
```

Working rules:

- **Intermittent means stateless between calls.** The CLI exits after each move; you hold the token. The daemon compares it before applying anything, so a stale token is rejected without mutating the board. Never auto-retry with the fresh token from a rejection — reconsider the move first.
- **Pace it for watching.** The driver paces moves start-to-start by `--fps` (default `4` aggregate; the old ~120 ms post-move sleep) or `--fps-per-window` (per window still being driven; see §0). The final board's last five moves keep a 500 ms floor however fast the chosen rate is, and undo runs at the same rate for its one board. Each move appears in its browser window over the daemon's event stream almost immediately.
- **Get the move plans from the CLI solve query, offline.** Pipe each level through `bin/sokoban init <n> --level-data ./level-data/boxxle.sok | bin/sokoban query solve` (§0) and take its `moves`. For levels 1–4 of `boxxle.sok` (the default source) that is 89 / 59 / 33 / 45 moves; harder levels may need a larger heap (`--v8-flags=--max-old-space-size=…`) and a little longer. A solve query carries no guarantee: the first three boards abort without a plan, while the final board needs none — it is stopped short by design. (`tests/watch-solve.js` automates the single-session version; [`tests/demo.js`](./tests/demo.js) is the round-robin driver for all four.)
- **Abort, don't guess.** If a move returns no events or the CLI fails, stop and look — a no-change move means the plan and the board disagree.
- **Solved means `query "status"`.** After a session's final planned move, confirm with `query "status"` (`"solved": true`) before claiming the level. Because each range holds exactly one level, a solved board is a final-level win: the browser shows “You win!”, the board fades away leaving the worker, who leaps and walks off — no auto-advance, nothing to chase. (Give the fade/leap/walk-off their seconds. Other boards pause during narration, then resume immediately.) **Schedule each close independently**, for **10 seconds** after its confirmed win (enough to see the fade, leap, and walk-off begin). The timer must not hold up the story or move loop. On macOS/Linux, close through the browser tool (`browser tabs close --browser Vivaldi --window-id <id> --url <sessionId>`). On Windows, where `browser tabs close` is unsupported, post a native close request only to the window ID returned for that demo session. Unsolved and final-board windows are never eligible for a scheduled close. The Windows browser tool must launch windows detached from its short-lived CLI; `unref()` alone is insufficient. Existing windows are left alone on Windows, where URL-based cleanup is unsupported. Missing-window errors abort setup; a verified Windows foreground-lock refusal is only a warning. When the third solved board's window closes, **resize the one remaining window to full screen** right away (`browser open Vivaldi --agent --json --window-id <id> --x 0% --y 0% --width 100% --height 100%`) — the undo finish plays there.
- **Do not solve the final level.** The last board is left a few moves short of solved (about three moves remaining). Inside its final five moves, slow the pace down deliberately; then stop, pause, and deliver the ending in The Summation as one passage. Undo several moves only — not back to the start — and make sure the undo visibly **reverses crate pushes**: undoing mere worker walking reads as nothing happening, because no crate moves. So the final level and stop point must be one whose undo window contains pushes. The driver guarantees this by undoing at least eight moves and continuing until the crates are back at different cells than where the board stopped. (That is why the lineup in `deno.jsonc` ends with Level 6, whose closing pushes fall inside the window, and not Level 4, whose next push after the stop point is already past solved — eight undos there reverse no push at all.)

The alternation driver is committed as [`tests/demo.js`](./tests/demo.js) (§0): it spawns `bin/client-cli` once per move, updates each session's token from each response, and logs progress, so no new programming is needed per run — pass `--levels` to change which boards are used. The demo's credibility is that every visible move went through the real CLI.

# The Summation

Say this during the demo, as the boards fall. As each of the first three levels' `query "status"` confirms solved, say exactly one beat of it — no "Level one" lead-in; the audience can see which board just finished. The fourth board is never solved: its beats come as it nears the end and you stop it short. Together the beats tell the whole story to a general audience, in plain words, while the evidence is still moving on screen:

**First board falls:**

> "Underneath all four windows sits one small piece of logic that knows Sokoban — how crates push, what a wall is, when a board is done. It has no screen, no keyboard, and no network. It just takes a board and a move, and answers with the new board. That is the functional core. And notice: Sokoban is only the example — a small game, easy to show you. The idea to take home is not the game. It is this shape underneath it."

**Second board falls:**

> "Because that core is headless, a surrounding shell can hold it as a running game — remembering the board, applying moves in order, and tracking what's changed. The daemon is just a session host. Nothing about that core had to be rewritten to run four — or forty of them side by side! Scale that up and it becomes an enterprise-grade app — more rules, more users, more sessions — but the shape is identical: a headless core, a live shell around it, and interfaces attached at the edges."

**Third board falls:**

> "And because the running game announces its changes instead of owning a screen, any interface can attach to it. Your browser window is one: it renders tiles, watches for updates and animates changes to app state. Out here, I operate a command line interface: I send one move at a time and read back structured answers. Same game, different seats. And that clean split makes recruiting agents a sane job: the agent is not impersonating you, and it's not reaching inside into your program. It has its own proper surface, issues the same commands, gets the same answers, and controls the very same session. That clean separation of concerns is the real prize."

**Fourth board, nearly done:**

> "That is the whole idea — and Sokoban was small on purpose, an easy demo. Build the logic once, as a headless core, and then wrap it with different clients with different APIs. The human drives the game from the keyboard. The agent drives it with text-based commands. It doesn't reach into the human's game from outside — and yet it has exactly what it needs to participate in the same session."

**A few moves from the end — pause, do not finish it:**

*(Stage direction: over this board's final five moves, slow the pace down deliberately — roughly half a second between moves. Stop with about three moves left, board unsolved. Pause once, then say, as one passage:)*

> "I was just about to solve this board. But instead I wanted to show you a feature that comes with the architecture, no extra effort required: undo. Watch as I undo several moves."

*(Stage direction, not spoken: by now the three solved boards' windows have closed (each left up at least 10s after its win) and this remaining window has been resized full-screen. Undo several moves (about eight, and at least until a crate push visibly reverses — otherwise the audience sees only the worker retracing steps and undo looks like a no-op) through the intermittent CLI, one `command "undo"` per call carrying each fresh token — not back to the start. Its browser window mirrors every step in reverse, crates sliding back off their destinations.)*

> "And that is the demonstration. The final board is still playable — it's yours to finish, if you like."

Then stop talking. Leave the remaining window up and the game daemon running after the closing narration (stop only the speech daemon, without stopping the web server), so the audience can take over from the keyboard.

## 5. Leave it, or clean up

The driver stops only the speech daemon after the final narration. It leaves the web server, the game daemon, and the final browser window open, with the daemon-backed session still live and playable — the closing line hands the board to the audience. Session credentials for the final board are in `.work/demo/` if the session must be driven another way.

To shut down when finished:

```sh
./bin/daemon-admin --agent stop --endpoint http://127.0.0.1:4327
```

Sessions are in-memory only; stopping the daemon discards them. The static server on `8080` is left running by the driver.

## Troubleshooting

- **Window opens but shows an error / wrong level.** Check the URL: daemon backend needs both `sessionId` and `apiKey`, and the embedded backend refuses daemon parameters. The app never silently falls back to embedded — a bare or broken URL is a visible error, not a wrong game.
- **`concurrency-mismatch`.** Something else (usually a human in the browser) moved first. The response includes the current snapshot and fresh token; reconsider, don't blind-retry.
- **Port already in use.** Pick another port for the daemon and use it consistently in `--endpoint`, the session creation, and every browser URL.
- **A session shows only one client in `inspect`.** The browser hasn't attached yet — reload its tab and re-check before driving.
