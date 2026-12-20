# Neutralino packaging

This folder is the Neutralino workflow for Sokoban on Windows and macOS.

From the repository root, `deno task build-macos` and `deno task build-windows`
wrap the scripts below; run them directly if you need the output in this shell.

## Windows

From the repository root, build with PowerShell:

```powershell
./packaging/neutralino/build-windows.ps1
```

Run `dist/Sokoban/Sokoban.exe`. Keep `resources.neu` and the `level-data/` folder beside the executable. Windows needs the Microsoft Edge WebView2 runtime.
The build uses the pinned Neutralino tooling below and requires Node/npm. It stages a fresh copy under ignored `.work/` and copies the Windows x64 runtime plus resource archive to `dist/Sokoban/`.
The shared root [`fonts/`](../../fonts/README.md) is bundled, so the title font works offline. Both packagers include the `libs/sokoban/main/` host helpers (inside the bundled `libs/` tree), the current undo/redo legend, and the game's `audio/*.wav` one-shots (the `audio/candidates/` audition pool is deliberately left out).

## Layout

- `build-windows.ps1` — stages the app and builds the Windows x64 distribution
- `build-macos-app.sh` — stages the web app, runs Neutralino, then assembles a Finder app
- `main.js` — Neutralino bootstrap: initializes the window, builds the File/Sokoban menus, and loads the web app module
- `index.html` — desktop shell HTML that loads the Neutralino client library
- `dist/` — Neutralino build output and the final `.app` bundle
- `neutralino.config.json` — the Neutralino app config
- `../../images/appIcon.png` — the app icon used for Neutralino staging and the mac bundle
- `../../dist/Sokoban.app` — the clickable macOS bundle assembled for Finder

## Tooling choice

I am using the Neutralino CLI through `npx` instead of installing the repo or the CLI globally.

Pinned command:

```bash
npx -y @neutralinojs/neu@11.8.0
```

`npx` uses the npm cache, so repeat runs should not redownload the package every time.

## One-time setup

For the manual macOS workflow, run this from `packaging/neutralino/`:

```bash
npx -y @neutralinojs/neu@11.8.0 update
```

That downloads the Neutralino platform binaries into `bin/` for the current workspace.

The web app files are not stored here as a second source tree. The script stages them from the repo root into a temp directory at build time.

The level text stays as `level-data/*.sok` (default collection `boxxle.sok`) and is fetched at runtime. The packaged app carries the collection files as resources, so it does not depend on a generated `levels.js` file, and `?level-data=<collection>` can still select any bundled collection. The packagers also copy the same `.sok` files into a real `level-data/` folder beside the executable so the File menu has a browsable starting directory.

## Runbook

Build a clickable macOS app bundle:

```bash
./build-macos-app.sh
```

That produces a real Finder app at:

```bash
../../dist/Sokoban.app
```

The bundle is self-contained: it is built from files in this repo only. No external repo is needed at build time.

The desktop shell has its own HTML so the web app stays free of Neutralino glue.

The desktop wrapper adds a File menu (Open Level Data…, Exit) and a Sokoban menu (About Sokoban, Quit Sokoban). Open Level Data… starts in the packaged `level-data/` folder, filters to `.sok` files, lets you navigate elsewhere, and remembers the last folder. The chosen file's text is handed to the web app once through `sessionStorage` (`libs/sokoban/main/open-level.js`), then the window reloads. The web app owns `document.title` (`<Collection> — Sokoban`); the shell mirrors it to the native window title with `Neutralino.window.setTitle`, which is separate from the menu bar. The web app itself stays free of Neutralino code.

Double-click that bundle, or launch it from Terminal:

```bash
open ../../dist/Sokoban.app
```

If you only want the Neutralino staging output, you can still run the raw CLI:

```bash
npx -y @neutralinojs/neu@11.8.0 run
npx -y @neutralinojs/neu@11.8.0 build --release --macos-bundle
```

The mac build in this repo is meant to be run on a Mac. The Neutralino stage output lands under `dist/sokoban/`; the clickable app bundle is assembled one level up at `../../dist/Sokoban.app`.

The staging copy is disposable; it is created in a temp directory and discarded after the build.

## Output

Windows output is `../../dist/Sokoban/` (executable, `resources.neu`, and `level-data/`). The macOS workflow stages Neutralino output in a temporary directory and writes the final bundle to `../../dist/Sokoban.app`, with `level-data/` under `Contents/MacOS/`. Distribution and staging artifacts are ignored by git.

## Extending to other OSes

Neutralino bundles platform-specific shells, so the clean way to cover other OSes is to run the same build on each target OS:

- macOS runner: build the `.app` bundle and ZIP
- Windows runner: build the `.exe`
- Linux runner: build the Linux binary/package

A CI matrix is the usual shape here. One source tree, one Neutralino config, one runner per OS. No cross-compiling magic trick needed; the OS still wants to wear its own shoes.
