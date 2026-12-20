# Audio

Short one-shot sound effects for the browser game, played by
[`libs/sokoban/main/sounds.js`](../libs/sokoban/main/sounds.js) when `#board`
announces a gameplay event.

## Contents

| File | Event | Source |
| --- | --- | --- |
| `walk.wav` | `walk` | Mixkit sfx 532 (light foot patter) |
| `push.wav` | `push` | Mixkit sfx 809 (crate scrape) |
| `rumble.wav` | `rumble` | Mixkit sfx 1273 (gravel avalanche), 250 ms trim |
| `triumph.wav` | `triumph` | Mixkit sfx 1938 (melodic bonus collect) |
| `yeah.wav` | `yeah` | Mixkit sfx 2011 (male cheer), final level only |

A push move announces both `walk` and `push`, so both sounds play together; a
plain walk announces only `walk`. `rumble` rides the solve bump; `triumph`
follows it on levels with a next level, while `yeah` replaces it on the final
level, landing with the leap. Playback
runs at 40% gain by default; the push plays at 30%, the rumble at 100%, and
the cheer at 64%. `candidates/` keeps the untrimmed MP3 originals of the auditioned pool,
named by Mixkit sfx id, in case a different one is wanted later.

## Processing

Each candidate was decoded to 22.05 kHz mono 16-bit WAV, then a 250 ms window
with the highest short-term RMS was extracted, given a 3 ms fade-in and 80 ms
fade-out, and peak-normalized to a quiet level (18% for the walk, 14% for the
push). The trimming script lived in `.work/trim-audio.js` (scratch, not
checked in). `yeah.wav` was converted from MP3 and peak-normalized to 30% (it is
a voice, so it sits above the footsteps); `triumph.wav` was likewise converted
and normalized to 30%, and `rumble.wav` is the untrimmed `rumble-1273-quick.wav`
trim copied as-is (peak 16%).

## License

All sounds are from [Mixkit](https://mixkit.co/free-sound-effects/), whose free
sound-effects license allows use in projects (including commercial) with no
attribution. Mixkit sounds may not be redistributed as a standalone sound
library, so keep them embedded in the game rather than shipping `audio/` as a
sound pack of its own.

## Auditioning

`deno task sound-check` plays every sound in succession at its in-game gain.
By hand:

```sh
afplay audio/walk.wav
afplay audio/push.wav
afplay audio/rumble.wav
afplay audio/triumph.wav
afplay audio/yeah.wav
```
