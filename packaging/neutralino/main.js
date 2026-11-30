if (window.Neutralino) {
  await Neutralino.init();
  Neutralino.events.on("windowClose", function() {
    Neutralino.app.exit();
  });
  await Neutralino.window.setMainMenu([
    {
      id: "sokoban",
      text: "Sokoban",
      menuItems: [
        { id: "about", text: "About Sokoban" },
        { id: "quit", text: "Quit Sokoban", shortcut: "q" },
      ],
    },
  ]);
  Neutralino.events.on("mainMenuItemClicked", async function(evt) {
    const id = evt.detail?.id ?? evt.detail;
    if (id === "quit") {
      Neutralino.app.exit();
      return;
    }
    if (id === "about") {
      await Neutralino.os.showMessageBox("About Sokoban", "Sokoban v0.1.0", "OK", "INFO");
    }
  });
}

await import("./web-main.js");
