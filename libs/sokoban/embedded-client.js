import _ from "../atomic_/core.js";
import $ from "../atomic_/shell.js";
import { init } from "./core.js";
import { sokoban } from "./shell.js";
import load from "./load.js";
import { interactiveClient } from "./interactive-client.js";

export async function connect(config = {}, dependencies = {}) {
  const game = sokoban(init({ file: "./level-data/boxxle.sok", ...config.embedded }), dependencies.load ?? load);
  await $.dispatch(game, { type: "load" });
  return interactiveClient({
    backend: "embedded",
    capabilities: ["load", "move", "reset", "next", "prev", "compact", "undo", "redo"],
    read: () => _.deref(game),
    subscribe: observer => $.sub(game, observer),
    perform: command => $.dispatch(game, command),
  });
}
