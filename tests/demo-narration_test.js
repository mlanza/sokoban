import { createNarration } from "./demo-narration.js";

function assert(value, message) {
  if (!value) throw new Error(message);
}

Deno.test("narration prepares silently and only plays cached audio at a beat", async function () {
  const events = [];
  const bytes = new Uint8Array(44);
  bytes.set(new TextEncoder().encode("RIFF"));
  const narration = createNarration({
    request: async function (url, options) {
      events.push(["synthesize", JSON.parse(options.body).text]);
      return new Response(bytes, { headers: { "Content-Type": "audio/wav" } });
    },
    warm: async () => events.push(["warm"]),
    write: async (path) => events.push(["write", path]),
    play: async (path) => events.push(["play", path]),
    directory: ".work/demo", baseUrl: "http://example.test", voice: "test-voice",
  });
  await narration.prepare(["opening", "solved"]);
  assert(!events.some(event => event[0] === "play"), "preparation must not speak");
  const before = events.length;
  await narration.speak("solved");
  assert(events.length === before + 1 && events.at(-1)[0] === "play", "beat must only play, never synthesize");
  assert(events.at(-1)[1] === events.filter(event => event[0] === "write")[1][1], "correct beat audio");
});

Deno.test("narration fails rather than silently omitting an unprepared beat", async function () {
  const narration = createNarration({});
  let failed = false;
  try { await narration.speak("missing"); } catch { failed = true; }
  assert(failed, "unprepared beat must fail");
});
