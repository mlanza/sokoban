// Auditions every game sound in succession at the same gain the browser
// applies. Run with `deno task sound-check`.
import { soundLevels, soundSources, soundVolume } from "../libs/sokoban/main/sound-set.js";

const root = new URL("../", import.meta.url);
const outDir = new URL("../.work/sound-check/", import.meta.url);
await Deno.mkdir(outDir, { recursive: true });

// Scale 16-bit PCM samples in place by gain, leaving the header untouched.
function scaleWav(bytes, gain) {
  const out = bytes.slice();
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  let offset = 12;
  let dataOffset = -1;
  let dataLength = 0;
  while (offset + 8 <= view.byteLength) {
    const id = String.fromCharCode(...out.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    if (id === "data") {
      dataOffset = offset + 8;
      dataLength = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataOffset < 0) throw new Error("WAV has no data chunk");
  for (let i = 0; i + 1 < dataLength; i += 2) {
    const sample = view.getInt16(dataOffset + i, true) * gain;
    view.setInt16(dataOffset + i, Math.max(-32768, Math.min(32767, Math.round(sample))), true);
  }
  return out;
}

function playCommand(path) {
  switch (Deno.build.os) {
    case "darwin":
      return new Deno.Command("afplay", { args: [path], stderr: "piped" });
    case "windows":
      return new Deno.Command("powershell", {
        args: ["-NoProfile", "-Command", `(New-Object Media.SoundPlayer '${path}').PlaySync()`],
        stderr: "piped",
      });
    default:
      return new Deno.Command("paplay", { args: [path], stderr: "piped" });
  }
}

for (const [name, file] of Object.entries(soundSources)) {
  const gain = soundLevels[name] ?? soundVolume;
  const bytes = await Deno.readFile(new URL(file, root));
  const scaled = new URL(`${name}.wav`, outDir);
  await Deno.writeFile(scaled, scaleWav(bytes, gain));
  console.log(`${name.padEnd(8)} ${(gain * 100).toFixed(0).padStart(3)}%  ${file}`);
  const { code, stderr } = await playCommand(scaled.pathname).output();
  if (code !== 0) {
    throw new Error(`${name}: playback failed (${new TextDecoder().decode(stderr).trim() || `exit ${code}`})`);
  }
  await new Promise(resolve => setTimeout(resolve, 250));
}
