import { resolve } from "node:path";
import { collectionFile, configureLevelData, levelDataConfig } from "../libs/sokoban/level-data.js";

function assert(value, message) {
  if (!value) throw new Error(message);
}

Deno.test("directory selects boxxle; file selects its stem and keeps sibling lookup", function () {
  const directory = levelDataConfig("./level-data", true);
  const file = levelDataConfig("./level-data/handmade.sok", false);
  assert(collectionFile(directory) === resolve("level-data/boxxle.sok"), "Directory default");
  assert(collectionFile(file) === resolve("level-data/handmade.sok"), "File default");
  assert(collectionFile(file, "boxxle") === resolve("level-data/boxxle.sok"), "Sibling lookup");
  assert(collectionFile(levelDataConfig(resolve("level-data/handmade.sok"), false)) === collectionFile(file), "Absolute file path");
  assert(collectionFile(directory, "auto52") === resolve("level-data/auto52.sok"), "Another collection");
});

Deno.test("client collection names cannot select paths or URLs", function () {
  const config = levelDataConfig("./level-data", true);
  for (const name of ["", "../boxxle", "boxxle.sok", "a/b", "a\\b", "/boxxle", "C:boxxle", "https://example.test", null, 42]) {
    let rejected = false;
    try { collectionFile(config, name); } catch { rejected = true; }
    assert(rejected, `Expected rejection of ${JSON.stringify(name)}`);
  }
});

Deno.test("startup validates directory and file defaults", async function () {
  assert((await configureLevelData()).defaultCollection === "boxxle", "Default directory");
  assert((await configureLevelData("./level-data/handmade.sok")).defaultCollection === "handmade", "File override");
  for (const path of ["", "./level-data/not-a-collection.sok", "./README.md"]) {
    let rejected = false;
    try { await configureLevelData(path); } catch { rejected = true; }
    assert(rejected, `Expected startup rejection for ${path}`);
  }
});
