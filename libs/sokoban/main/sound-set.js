// The browser game's sound set: event name -> file, plus the playback level
// for each sound (the default applies to names without an override). Shared
// by main.js and the `sound-check` task so an audition matches the game.
export const soundSources = {
  walk: "audio/walk.wav",
  push: "audio/push.wav",
  rumble: "audio/rumble.wav",
  triumph: "audio/triumph.wav",
  yeah: "audio/yeah.wav",
};

// Default one-shot gain (0.4 = 40%).
export const soundVolume = 0.4;

// Per-sound overrides: the push sits below the default, the rumble plays
// unreduced, and the final cheer sits above the rest.
export const soundLevels = {push: 0.3, rumble: 1, yeah: 0.64};
