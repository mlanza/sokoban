import { parse } from "../sok/parse.js";
import { structureSok } from "../libs/sokoban/core.js";

function assert(value, message) {
  if (!value) throw new Error(message);
}

const board = ["#####", "#@$.#", "#####"].join("\n");
const sok = (header, levelHeader = "") => `# Sokoban\n${header}\n## Level 1\n${levelHeader}\n\`\`\` text\n${board}\n\`\`\`\n`;

Deno.test("top-level :: Skin: propagates to levels, level skin wins, absent skin stays absent", () => {
  const fromFile = structureSok(parse(sok(":: Skin: cave")));
  assert(fromFile.levels[0].skin === "cave", "Top-level skin reaches the level.");
  assert(fromFile.levels[0].attributes.skin == null, "Skin is lifted out of attributes like source.");
  const overridden = structureSok(parse(sok(":: Skin: cave", ":: Skin: hazmat\n")));
  assert(overridden.levels[0].skin === "hazmat", "A level's own skin overrides the top-level skin.");
  const plain = structureSok(parse(sok("")));
  assert(plain.levels[0].skin === undefined, "No skin attribute anywhere means no skin field.");
});
