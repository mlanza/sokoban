import { resetTiming, levelTransition, resetTransition } from "../libs/sokoban/main/reset.js";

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
  assert(JSON.stringify(steps) === JSON.stringify(["slump", 1000, "hide", 150, "reset-start"]), "Reset must not be sent before death and fade-out finish.");
  assert(!steps.includes("show"), "Board stays hidden until the command completes.");
  finish();
  await sequence;
  assert(JSON.stringify(steps) === JSON.stringify(["slump", 1000, "hide", 150, "reset-start", "reset-end", 500, "show", 150, "cleanup"]), "Reset must finish and position slides settle before fade-in.");
  assert(resetTiming.death >= 1000 && resetTiming.settle >= 500, "Timing must allow the existing CSS animations to complete.");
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

Deno.test("level transitions reuse the same fade timing without the reset slump", async () => {
  const steps = [];
  let finish;
  const command = new Promise(resolve => { finish = resolve; });
  const sequence = levelTransition({
    hide() { steps.push("hide"); },
    async perform() { steps.push("next-start"); await command; steps.push("next-end"); },
    show() { steps.push("show"); },
    cleanup() { steps.push("cleanup"); },
  }, async ms => { steps.push(ms); });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert(JSON.stringify(steps) === JSON.stringify(["hide", 150, "next-start"]), "Level transitions must hide before changing levels.");
  assert(!steps.includes("slump"), "Level transitions must not use the reset slump.");
  finish();
  await sequence;
  assert(JSON.stringify(steps) === JSON.stringify(["hide", 150, "next-start", "next-end", 500, "show", 150, "cleanup"]), "Level transitions must settle before fading back in.");
});

Deno.test("level transitions with a walk wait for the walk instead of the fixed settle", async () => {
  const steps = [];
  await levelTransition({
    hide() { steps.push("hide"); },
    async perform() { steps.push("perform"); },
    async walk() { steps.push("walk-start"); steps.push("walk-end"); },
    show() { steps.push("show"); },
    cleanup() { steps.push("cleanup"); },
  }, async ms => { steps.push(ms); });
  assert(JSON.stringify(steps) === JSON.stringify(["hide", 150, "perform", "walk-start", "walk-end", "show", 150, "cleanup"]),
    "The walk replaces the settle wait and completes before fade-in.");
});
