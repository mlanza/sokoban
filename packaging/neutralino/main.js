import { storeOpenLevel } from "./libs/sokoban/main/open-level.js";

const LEVEL_DATA_DIRECTORY_KEY = "sokoban.level-data-directory";

function rememberedDirectory() {
  try {
    return globalThis.localStorage?.getItem(LEVEL_DATA_DIRECTORY_KEY) ?? null;
  } catch {
    return null;
  }
}

function rememberDirectory(directory) {
  try {
    globalThis.localStorage?.setItem(LEVEL_DATA_DIRECTORY_KEY, directory);
  } catch {}
}

function defaultLevelDataDirectory() {
  return rememberedDirectory() ?? `${globalThis.NL_PATH ?? "."}/level-data`;
}

async function openLevelData() {
  const [path] = await Neutralino.os.showOpenDialog("Open Level Data", {
    defaultPath: defaultLevelDataDirectory(),
    filters: [{ name: "Sokoban levels", extensions: ["sok"] }],
  });
  if (path == null) return;
  if (!/\.sok$/i.test(path)) {
    await Neutralino.os.showMessageBox("Open Level Data", "Choose a .sok level file.", "OK", "WARNING");
    return;
  }
  try {
    const text = await Neutralino.filesystem.readFile(path);
    if (!storeOpenLevel(globalThis.sessionStorage, { name: path.split(/[\\/]/).pop(), text })) {
      throw new Error("Could not hand the level file to the Sokoban window.");
    }
    rememberDirectory(path.replace(/[\\/][^\\/]*$/, ""));
    location.reload();
  } catch (error) {
    await Neutralino.os.showMessageBox("Open Level Data", error.message ?? String(error), "OK", "ERROR");
  }
}

if (window.Neutralino) {
  await Neutralino.init();
  Neutralino.events.on("windowClose", function() {
    Neutralino.app.exit();
  });

  const fileMenu = {
    id: "file",
    text: "File",
    menuItems: [
      { id: "open-level-data", text: "Open Level Data…" },
      { id: "file-exit", text: "Exit" },
    ],
  };
  const appMenu = {
    id: "sokoban",
    text: "Sokoban",
    menuItems: [
      { id: "about", text: "About Sokoban" },
      { id: "quit", text: "Quit Sokoban", shortcut: "q" },
    ],
  };

  // macOS owns the first menu as the application menu; other platforms
  // expect File first.
  await Neutralino.window.setMainMenu(globalThis.NL_OS === "Darwin" ? [appMenu, fileMenu] : [fileMenu, appMenu]);

  Neutralino.events.on("mainMenuItemClicked", async function(evt) {
    const id = evt.detail?.id ?? evt.detail;
    if (id === "quit" || id === "file-exit") {
      Neutralino.app.exit();
      return;
    }
    if (id === "about") {
      await Neutralino.os.showMessageBox("About Sokoban", "Sokoban v0.1.0", "OK", "INFO");
      return;
    }
    if (id === "open-level-data") {
      await openLevelData();
    }
  });
}

// The web app owns document.title; the desktop window title is a separate
// native surface, so mirror it whenever the page title changes.
if (window.Neutralino) {
  const title = document.querySelector("title");
  if (title != null) {
    const mirror = () => Neutralino.window.setTitle(document.title);
    new MutationObserver(mirror).observe(title, { childList: true, characterData: true, subtree: true });
    mirror();
  }
}

await import("./web-main.js");
