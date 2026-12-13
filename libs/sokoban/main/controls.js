// Pure shortcut selection; browser event cancellation and dispatch stay in main.js.
export function historyCommand(event) {
  const target = event.target;
  if (event.altKey || !(event.ctrlKey || event.metaKey)
      || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName)) {
    return null;
  }
  const key = event.key.toLowerCase();
  if (key === "z") {
    return event.shiftKey ? "redo" : "undo";
  }
  return key === "y" && !event.shiftKey ? "redo" : null;
}
