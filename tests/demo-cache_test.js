import { createNarration } from "./demo-narration.js";

Deno.test("narration caches by text and voice; cache-bust forces regeneration", async function () {
  const files = new Map();
  let requests = 0, warms = 0;
  const wav = new Uint8Array(44);
  wav.set(new TextEncoder().encode("RIFF"));
  const dependencies = {
    request: async function () { requests++; return new Response(wav); },
    warm: async function () { warms++; },
    read: async function (path) { if (!files.has(path)) throw new Error("missing"); return files.get(path); },
    write: async (path, bytes) => files.set(path, bytes),
    play: async () => {}, directory: ".work/demo", baseUrl: "http://example.test", voice: "voice-a",
  };
  await createNarration(dependencies).prepare(["one", "two"]);
  if (requests !== 2 || warms !== 1) throw new Error("cold cache must synthesize each passage");
  await createNarration(dependencies).prepare(["one", "two"]);
  if (requests !== 2 || warms !== 1) throw new Error("warm cache must skip speech service entirely");
  await createNarration({ ...dependencies, cacheBust: true }).prepare(["one", "two"]);
  if (requests !== 4) throw new Error("cache-bust must regenerate");
  await createNarration({ ...dependencies, voice: "voice-b" }).prepare(["one"]);
  await createNarration(dependencies).prepare(["changed text"]);
  if (requests !== 6) throw new Error("changed voice or text must invalidate cache");
});
