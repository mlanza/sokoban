// Synthesize before presentation, play synchronously at each story beat.
// Inject all I/O so timing policy can be tested without making any sound.
export function createNarration({ request, warm, read, write, play, directory, baseUrl, voice, cacheBust = false, report = () => {} }) {
  const audio = new Map();

  async function prepare(texts) {
    let warmed = false;
    for (const [index, text] of texts.entries()) {
      const identity = JSON.stringify({ version: 1, text, voice: voice ?? null, baseUrl });
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity)));
      const key = [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");
      const path = `${directory}/speech-${key}.wav`;
      if (!cacheBust && read) {
        try {
          const cached = await read(path);
          if (cached.length >= 44 && new TextDecoder().decode(cached.slice(0, 4)) === "RIFF") {
            audio.set(text, path);
            report(`narration ${index + 1}/${texts.length}: cached`);
            continue;
          }
        } catch { /* missing cache; synthesize below */ }
      }
      report(`narration ${index + 1}/${texts.length}: synthesizing (may take a minute or more)`);
      if (!warmed) { await warm(); warmed = true; }
      const response = await request(`${baseUrl}/speak`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, ...(voice ? { voice } : {}) }),
        signal: AbortSignal.timeout(300000),
      });
      if (!response.ok) throw new Error(`narration synthesis failed: HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length < 44 || new TextDecoder().decode(bytes.slice(0, 4)) !== "RIFF") throw new Error("narration synthesis returned invalid WAV");
      await write(path, bytes);
      report(`narration ${index + 1}/${texts.length}: ready`);
      audio.set(text, path);
    }
  }

  async function speak(text) {
    const path = audio.get(text);
    if (!path) throw new Error("narration was not prepared");
    await play(path);
  }

  return { prepare, speak };
}
