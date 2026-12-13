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
    return { levels: structureSok(parse(source)).levels };
  },
};

export default load;
