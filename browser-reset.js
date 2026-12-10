// Presentation timing belongs at the browser edge, not in the game client.
export const resetTiming = Object.freeze({ death: 750, fade: 200, settle: 350 });

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function resetTransition(effects, wait = sleep) {
  try {
    effects.slump();
    // The CSS slump lasts 500ms; retain its final frame for another 250ms.
    await wait(resetTiming.death);
    effects.hide();
    await wait(resetTiming.fade);
    await effects.reset();
    // Existing board pieces transition their positions over 300ms.
    await wait(resetTiming.settle);
    effects.show();
    await wait(resetTiming.fade);
  } finally {
    effects.cleanup();
  }
}

export async function undoResetTransition(effects, wait = sleep) {
  try {
    effects.hide();
    await wait(resetTiming.fade);
    await effects.reset(); // Undo is also dispatched through the client.
    await wait(resetTiming.settle);
    effects.prepareRevive(); // Keep the reversed animation's first frame paused.
    effects.show();
    await wait(resetTiming.fade);
    effects.revive();
    await wait(resetTiming.death);
  } finally {
    effects.cleanup();
  }
}
