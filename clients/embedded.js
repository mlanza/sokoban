import _ from "../libs/atomic_/core.js";
import $ from "../libs/atomic_/shell.js";
import { init } from "../sokoban/core.js";
import { sokoban } from "../sokoban/shell.js";
import load from "../sokoban/load.js";
import { interactiveClient } from "./interactive-client.js";

export async function connect(config = {}, dependencies = {}) {
  const game = sokoban(init({ file: "./level-data/levels.sok", ...config.embedded }), dependencies.load ?? load);
  await _.act(game, { type: "load" });
  return interactiveClient({
    backend: "embedded",
    capabilities: ["load", "move", "reset", "next", "prev", "compact", "undo", "redo"],
    read: () => _.deref(game),
    subscribe: observer => $.sub(game, observer),
    act: command => _.act(game, command),
  });
}
