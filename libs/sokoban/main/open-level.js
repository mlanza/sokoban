// One-shot handoff from a host shell to the web app: the shell stores the
// chosen `.sok` text, reloads the page, and main.js takes it exactly once.
// Keep this module free of DOM and Neutralino references so both sides (and
// the tests) share one contract.
export const OPEN_LEVEL_KEY = "sokoban.open-level";

export function storeOpenLevel(storage, { name = null, text } = {}) {
  if (typeof text !== "string") return false;
  try {
    storage.setItem(OPEN_LEVEL_KEY, JSON.stringify({ name, text }));
    return true;
  } catch {
    return false;
  }
}

export function takeOpenLevel(storage) {
  let raw;
  try {
    raw = storage.getItem(OPEN_LEVEL_KEY);
    if (raw != null) storage.removeItem(OPEN_LEVEL_KEY);
  } catch {
    return null;
  }
  if (raw == null) return null;
  try {
    const value = JSON.parse(raw);
    if (typeof value?.text !== "string") return null;
    return { name: typeof value.name === "string" ? value.name : null, text: value.text };
  } catch {
    return null;
  }
}
