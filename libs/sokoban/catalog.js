import { parse } from "../../sok/parse.js";
import * as core from "./core.js";

function levelWindow(levels, from = null, to = null) {
  const start = from == null ? 0 : Math.max(0, from - 1);
  const end = to == null ? levels.length : Math.max(start, Math.min(levels.length, to));
  return { start, end };
}

function resolveFromSource(source, index, from = null, to = null, loaded = null) {
  if (loaded == null && source == null) {
    return null;
  }

  const allLevels = loaded ?? core.structureSok(parse(source)).levels;
  const { start, end } = levelWindow(allLevels, from, to);
  const levels = allLevels.slice(start, end);
  const localIndex = index - start;
  const current = core.levelAt(levels, localIndex);

  if (current == null) {
    return null;
  }

  const { prev, next } = core.surrounding(levels, localIndex);
  return { current, prev: prev == null ? null : prev + start, next: next == null ? null : next + start, levels };
}

export function sourceCatalog() {
  return {
    resolve(state, index) {
      return resolveFromSource(state.source, index, state.from, state.to, state.levels);
    },
  };
}

export default sourceCatalog;
