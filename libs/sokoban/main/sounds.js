// Imperative-shell audio: preload short one-shots and play them when the
// board announces a gameplay event ("walk", "push"). Buffers, the
// AudioContext, and DOM events are all I/O, so this stays out of the core.

// sources maps an event/sound name to the file to preload.
// volume is the default gain applied to every one-shot (0.4 = 40%);
// levels overrides it per sound name (1 = full volume, no reduction).
// AudioContextClass is injectable so tests can pass a stub.
export function createSounds(sources, {AudioContextClass = globalThis.AudioContext, volume = 0.4, levels = {}} = {}) {
  const buffers = new Map();
  const loading = new Map();
  let context = null;

  function ensureContext() {
    if (context == null) context = new AudioContextClass();
    if (context.state === "suspended") void context.resume();
    return context;
  }

  function load(name) {
    if (!loading.has(name)) {
      loading.set(name, fetch(sources[name])
        .then(response => response.arrayBuffer())
        .then(data => ensureContext().decodeAudioData(data))
        .then(buffer => {
          buffers.set(name, buffer);
          return buffer;
        })
        // Sound is decorative: a missing or undecodable file never
        // breaks the game.
        .catch(() => undefined));
    }
    return loading.get(name);
  }

  function play(name) {
    const buffer = buffers.get(name);
    if (buffer == null) {
      void load(name);
      return;
    }
    const active = ensureContext();
    const source = active.createBufferSource();
    source.buffer = buffer;
    const gain = active.createGain();
    gain.gain.value = levels[name] ?? volume;
    gain.connect(active.destination);
    source.connect(gain);
    source.start();
  }

  // Listen for each named event on target (one sound per event name) and
  // warm its buffer. Browsers keep audio locked until a gesture, so the
  // first key press or tap on the document also resumes the context.
  function register(target, names) {
    for (const name of names) {
      target.addEventListener(name, () => play(name));
      void load(name);
    }
    const doc = target.ownerDocument ?? target;
    for (const type of ["keydown", "pointerdown"]) {
      doc.addEventListener(type, () => ensureContext(), {once: true, capture: true});
    }
  }

  return {load, play, register};
}
