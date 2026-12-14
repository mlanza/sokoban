import { basename, dirname, resolve } from "node:path";

export const defaultLevelData = "./level-data";

export function levelDataConfig(path, isDirectory) {
  return {
    directory: isDirectory ? resolve(path) : dirname(resolve(path)),
    defaultCollection: isDirectory ? "boxxle" : basename(path, ".sok"),
  };
}

export function collectionFile(config, collection = config.defaultCollection) {
  if (typeof collection !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(collection)) {
    throw new Error("Level data must be a collection name such as boxxle, without a path or extension.");
  }
  return resolve(config.directory, `${collection}.sok`);
}

export async function listLevelData(config) {
  const names = [];
  for await (const entry of Deno.readDir(config.directory)) {
    if (entry.isFile && /^[A-Za-z0-9][A-Za-z0-9_-]*\.sok$/.test(entry.name)) names.push(entry.name.slice(0, -4));
  }
  return names.sort();
}

export async function configureLevelData(path = defaultLevelData) {
  if (typeof path !== "string" || path.trim() === "") {
    throw new Error("--level-data requires a directory or .sok file path.");
  }
  let info;
  try {
    info = await Deno.stat(path);
  } catch (error) {
    throw new Error(`Cannot access level data at ${path}: ${error.message}`);
  }
  if (!info.isDirectory && (!info.isFile || !path.endsWith(".sok"))) {
    throw new Error("--level-data must identify a directory or .sok file.");
  }
  const config = levelDataConfig(path, info.isDirectory);
  const file = collectionFile(config);
  try {
    await Deno.readTextFile(file);
  } catch (error) {
    throw new Error(`Cannot read default level data at ${file}: ${error.message}`);
  }
  return config;
}
