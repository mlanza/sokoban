import { historyCommand } from "../libs/sokoban/main/controls.js";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

Deno.test("Microsoft-style undo/redo shortcuts and platform equivalents", function () {
  assert(historyCommand({ key: "z", ctrlKey: true }) === "undo", "Ctrl+Z must undo.");
  assert(historyCommand({ key: "y", ctrlKey: true }) === "redo", "Ctrl+Y must redo.");
  assert(historyCommand({ key: "Z", ctrlKey: true, shiftKey: true }) === "redo", "Ctrl+Shift+Z must also redo.");
  assert(historyCommand({ key: "z", metaKey: true }) === "undo", "Command+Z must undo.");
  assert(historyCommand({ key: "Z", metaKey: true, shiftKey: true }) === "redo", "Command+Shift+Z must redo.");
});

Deno.test("history shortcuts leave ordinary typing and editable controls alone", function () {
  for (const event of [
    { key: "z" },
    { key: "ArrowUp", ctrlKey: true },
    { key: "z", ctrlKey: true, altKey: true },
    { key: "z", ctrlKey: true, target: { tagName: "INPUT" } },
    { key: "y", ctrlKey: true, target: { tagName: "TEXTAREA" } },
    { key: "z", ctrlKey: true, target: { isContentEditable: true } },
  ]) {
    assert(historyCommand(event) === null, "Unrelated/editing shortcuts must not alter game history.");
  }
});
