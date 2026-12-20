import { parse } from "../../sok/parse.js";
import { structureSok } from "./core.js";

async function readText(file) {
  if (file == null) {
    throw new Error("Cannot load without a file.");
  }

  if (typeof Deno !== "undefined" && typeof Deno.readTextFile === "function" && !/^https?:\/\//.test(file)) {
    return await Deno.readTextFile(file);
  }

  const response = await fetch(file);
  if (!response.ok) {
    throw new Error(`Failed to load ${file}: ${response.status} ${response.statusText}`);
  }

  return await response.text();
}

const load = {
  async load(state) {
    const source = await readText(state.file);
    const { title, levels } = structureSok(parse(source));
    return { title, levels };
  },
};

// A load dependency over already-read text, for hosts that pick a file
// themselves (the Neutralino File menu hands text through open-level.js).
export function fromText(text) {
  return {
    async load() {
      const { title, levels } = structureSok(parse(text));
      return { title, levels };
    },
  };
}

export default load;
