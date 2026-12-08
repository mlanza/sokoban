import { parse } from "../sok/parse.js";
import { levelAt, surrounding, structureSok } from "./core.js";

async function readText(file) {
  if (file == null) {
    throw new Error("Cannot boot without a file.");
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

const boot = {
  async boot(state) {
    const text = await readText(state.file);
    const model = structureSok(parse(text));
    const levels = model.levels;
    const current = levelAt(levels, state.level);

    if (current == null) {
      throw new Error(`Cannot find level ${state.level + 1}.`);
    }

    const { prev, next } = surrounding(levels, state.level);
    return {
      ...state,
      levels,
      current,
      prev,
      next,
    };
  },
};

export default boot;
