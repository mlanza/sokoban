# Neutralino packaging

This folder is the Neutralino workflow for Sokoban.

## Layout

- `build-macos-app.sh` — stages the web app, runs Neutralino, then assembles a Finder app
- `main.js` — tiny Neutralino bootstrap; it exits cleanly and loads the web app module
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

Run this from `packaging/neutralino/`:

```bash
npx -y @neutralinojs/neu@11.8.0 update
```

That downloads the Neutralino platform binaries into `bin/` for the current workspace.

The web app files are not stored here as a second source tree. The script stages them from the repo root into a temp directory at build time.

The level text stays as `levels.sok` and is fetched at runtime. The packaged app carries that file as a resource, so it does not depend on a generated `levels.js` file.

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

The desktop wrapper adds a top-level Sokoban menu with About Sokoban and Quit Sokoban. The web app itself stays free of Neutralino code.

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

The build writes to `dist/` under this folder. That is ignored by git. Neutralino also drops the Linux and Windows shells into that same tree; on this machine, the Mac `.app` bundles are the ones to use.

## Extending to other OSes

Neutralino bundles platform-specific shells, so the clean way to cover other OSes is to run the same build on each target OS:

- macOS runner: build the `.app` bundle and ZIP
- Windows runner: build the `.exe`
- Linux runner: build the Linux binary/package

A CI matrix is the usual shape here. One source tree, one Neutralino config, one runner per OS. No cross-compiling magic trick needed; the OS still wants to wear its own shoes.
