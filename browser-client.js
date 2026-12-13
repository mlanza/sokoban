export function daemonApiKeyStorageKey(sessionId) {
  return `sokoban.daemonApiKey:${sessionId}`;
}

// Persist the authorizing key (best effort) so the stripped URL remains reloadable.
export function rememberDaemonApiKey(storage, config) {
  try {
    if (storage != null && config?.backend === "daemon" && config.daemon?.sessionId && config.daemon?.apiKey) {
      storage.setItem(daemonApiKeyStorageKey(config.daemon.sessionId), config.daemon.apiKey);
    }
  } catch {}
}

export function configFromSearch(search = "", storage = null) {
  const params = new URLSearchParams(search);
  const daemonRequested = ["daemon", "sessionId", "apiKey"].some(key => params.has(key));
  const backend = params.get("backend") ?? (daemonRequested ? "daemon" : "embedded");
  if (!["embedded", "daemon"].includes(backend)) throw new Error("Choose embedded or daemon backend.");
  if (backend === "embedded" && daemonRequested) throw new Error("Embedded backend cannot use daemon connection parameters.");
  function queryInt(name) {
    const value = params.get(name);
    if (value == null) return null;
    const number = parseInt(value, 10);
    return Number.isNaN(number) ? null : number;
  }
  function resolveFile(name) {
    if (name == null || name === "") return "./level-data/levels.sok";
    if (/\.sok$/i.test(name)) return name.startsWith("./") || name.startsWith("/") ? name : `./level-data/${name}`;
    return name.includes("/") ? name : `./level-data/${name}.sok`;
  }
  const level = queryInt("level");
  const sessionId = params.get("sessionId");
  let apiKey = params.get("apiKey");
  if (apiKey == null && sessionId != null && storage != null) {
    try { apiKey = storage.getItem(daemonApiKeyStorageKey(sessionId)); } catch {}
  }
  const config = {
    backend,
    skin: params.get("skin") === "cave" ? "cave" : params.get("skin") === "auto52" ? "auto52" : params.get("skin") === "hazmat" ? "hazmat" : null,
    embedded: { file: resolveFile(params.get("level-data")), level: level == null ? 0 : (level - 1) || 0, from: queryInt("from"), to: queryInt("to") },
    daemon: {
      endpoint: params.get("daemon") ?? "http://127.0.0.1:4317",
      sessionId,
      apiKey,
      // The browser host declares its identity kind; other hosts (the
      // interactive CLI) construct config with kind "cli" instead.
      kind: "browser",
      mode: "interactive",
    },
  };
  if (backend === "daemon" && (!config.daemon.sessionId || !config.daemon.apiKey)) {
    throw new Error("Daemon backend requires both sessionId and apiKey.");
  }
  return config;
}

// Returns the search string without apiKey (or null when there was none), so the
// composition edge can remove the credential from the visible URL via replaceState.
export function stripApiKey(search = "") {
  const params = new URLSearchParams(search);
  if (!params.has("apiKey")) return null;
  params.delete("apiKey");
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

export async function connect(config, dependencies = {}) {
  // Explicit paths only; query parameters cannot choose arbitrary modules.
  const module = config.backend === "embedded"
    ? await import("./libs/sokoban/embedded-client.js")
    : config.backend === "daemon"
      ? await import("./libs/sokoban/daemon-client.js")
      : null;
  if (module == null) throw new Error("Choose embedded or daemon backend.");
  return await module.connect(config, dependencies);
}
