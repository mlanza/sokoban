// Presentation timing belongs at the browser edge, not in the game client.
export const resetTiming = Object.freeze({ death: 1000, fade: 150, settle: 500 });
export const transitionTiming = resetTiming;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function transition(effects, wait = sleep) {
  try {
    if (effects.prelude != null) {
      effects.prelude();
      await wait(effects.preludeWait);
    }
    effects.hide();
    await wait(effects.hideWait);
    await effects.perform();
    if (effects.walk != null) {
      await effects.walk();
    } else {
      await wait(effects.settleWait);
    }
    effects.show();
    await wait(effects.showWait);
  } finally {
    effects.cleanup();
  }
}

export function resetTransition(effects, wait = sleep) {
  return transition({
    prelude: effects.slump,
    preludeWait: resetTiming.death,
    hide: effects.hide,
    hideWait: resetTiming.fade,
    perform: effects.reset ?? effects.perform,
    settleWait: resetTiming.settle,
    show: effects.show,
    showWait: resetTiming.fade,
    cleanup: effects.cleanup,
  }, wait);
}

export function levelTransition(effects, wait = sleep) {
  return transition({
    hide: effects.hide,
    hideWait: resetTiming.fade,
    perform: effects.perform,
    walk: effects.walk,
    settleWait: resetTiming.settle,
    show: effects.show,
    showWait: resetTiming.fade,
    cleanup: effects.cleanup,
  }, wait);
}
