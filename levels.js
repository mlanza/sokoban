import { includes, partial } from "./libs/atomic/core.js";
import { parseSok, structureLevelData } from "./libs/sok.js";

const b = "#";
const g = " ";
const w = "%";
const x = ".";
const bb = "back-building";
const gw = "ground-water";
const _ = null;

async function loadData(file) {
  const text = typeof Deno !== "undefined" && Deno.readTextFile
    ? await Deno.readTextFile(file)
    : await (await fetch(new URL(file, import.meta.url))).text();
  return parseSok(text);
}

const data = await loadData("./levels.sok");

export const { title, comments, attributes } = data;
export const levels = data.levels.map(function (level) {
  const { data = [], attributes = {}, ...rest } = level;
  const { source, ...attrs } = attributes;
  return {
    ...rest,
    ...(source == null ? {} : { source }),
    attributes: attrs,
    ...structureLevelData(data),
  };
});

function locate(fixtures, coords) {
  const [x, y] = coords;
  return fixtures?.[y]?.[x];
}

export function backWall(fixtures, coords) {
  const [cx, cy] = coords;
  return locate(fixtures, coords) === b && locate(fixtures, [cx, cy + 1]) !== b;
}

export function tile(what, fixturesOrAbove, coordsOrBelow) {
  if (what == null) {
    return what;
  }

  if (Array.isArray(coordsOrBelow)) {
    const fixtures = fixturesOrAbove;
    const [cx, cy] = coordsOrBelow;
    const above = locate(fixtures, [cx, cy - 1]);
    return what === b
      ? (backWall(fixtures, [cx, cy]) ? bb : "building")
      : what === w
        ? (includes([g, x], above) ? gw : "water")
        : what === g
          ? "ground"
          : what === x
            ? "dest"
            : what === _
              ? "void"
              : what;
  }

  const above = fixturesOrAbove;
  const below = coordsOrBelow;
  return what === b
    ? (below === b ? bb : "building")
    : what === w
      ? (includes([g, x], above) ? gw : "water")
      : what === g
        ? "ground"
        : what === x
          ? "dest"
          : what === _
            ? "void"
            : what;
}

export const empty = partial(includes, [g, x]);
export const blocked = partial(includes, [b, w]);
export const isDest = what => what === x;
