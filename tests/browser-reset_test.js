import { resetTiming, resetTransition, undoResetTransition } from "../browser-reset.js";

function assert(value, message) {
  if (!value) throw new Error(message);
}

Deno.test("reset presentation completes death, fades out, awaits command, settles pieces, then fades in", async () => {
  const steps = [];
  let finish;
  const command = new Promise(resolve => { finish = resolve; });
  const sequence = resetTransition({
    slump() { steps.push("slump"); },
    hide() { steps.push("hide"); },
    async reset() { steps.push("reset-start"); await command; steps.push("reset-end"); },
    show() { steps.push("show"); },
    cleanup() { steps.push("cleanup"); },
  }, async ms => { steps.push(ms); });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert(JSON.stringify(steps) === JSON.stringify(["slump", 750, "hide", 200, "reset-start"]), "Reset must not be sent before death and fade-out finish.");
  assert(!steps.includes("show"), "Board stays hidden until the command completes.");
  finish();
  await sequence;
  assert(JSON.stringify(steps) === JSON.stringify(["slump", 750, "hide", 200, "reset-start", "reset-end", 350, "show", 200, "cleanup"]), "Reset must finish and position slides settle before fade-in.");
  assert(resetTiming.death > 500 && resetTiming.settle > 300, "Timing must allow the existing CSS animations to complete.");
});

Deno.test("undo reset reverses the presentation: hidden undo, settle, fade-in, then CSS revival", async () => {
  const steps = [];
  await undoResetTransition({
    hide() { steps.push("hide"); },
    async reset() { steps.push("undo"); },
    prepareRevive() { steps.push("paused-revival"); },
    show() { steps.push("show"); },
    revive() { steps.push("revive"); },
    cleanup() { steps.push("cleanup"); },
  }, async ms => { steps.push(ms); });
  assert(JSON.stringify(steps) === JSON.stringify(["hide", 200, "undo", 350, "paused-revival", "show", 200, "revive", 750, "cleanup"]), "Undo must reverse reset without sliding visible pieces or restarting forward death.");
});

Deno.test("reset failure always cleans up the hidden board and propagates the error", async () => {
  const steps = [];
  const failure = new Error("Reset rejected");
  let caught;
  try {
    await resetTransition({
      slump() { steps.push("slump"); },
      hide() { steps.push("hide"); },
      reset() { throw failure; },
      show() { steps.push("show"); },
      cleanup() { steps.push("cleanup"); },
    }, async () => {});
  } catch (error) { caught = error; }
  assert(caught === failure, "Caller must see the command failure.");
  assert(steps.at(-1) === "cleanup", "Failure must restore visible presentation.");
  assert(!steps.includes("show"), "Normal fade-in must not claim a successful reset.");
});
