import { parse } from "../sok/parse.js";
import * as core from "./core.js";

function resolveFromSource(source, index) {
  if (source == null) {
    return null;
  }

  const model = core.structureSok(parse(source));
  const current = core.levelAt(model.levels, index);

  if (current == null) {
    return null;
  }

  const { prev, next } = core.surrounding(model.levels, index);
  return { current, prev, next };
}

export function sourceCatalog() {
  return {
    resolve(state, index) {
      return resolveFromSource(state.source, index);
    },
  };
}

export default sourceCatalog;
