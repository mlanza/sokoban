// Shared canonical command-line grammar for every Atomic CLI host.
// The daemon/interactive holders and the TUI entry line parse the same
// entered words here, so the grammar exists in exactly one place. Parsing
// is case-insensitive on the verb, directions, and flags; structured
// results below are the canonical shapes holders dispatch on.
import {
  deadlocks,
  moves,
  path,
  pushes,
  reachable,
  solve,
  status,
} from "./core.js";

const directions = ["up", "down", "left", "right"];
const simpleCommands = ["next", "prev", "reset", "undo", "redo"];
const movesFlags = { "--info": "info", "-i": "info", "--illegal": "illegal", "-l": "illegal" };

export const COMMAND_USAGE = "move <up|down|left|right>..., next, prev, reset, undo, redo";
export const QUERY_USAGE = "status, moves [--info] [--illegal], reachable, path <x> <y>, pushes [x y], deadlocks, solve [--cache-bust]";

// CLI entry points register Cliffy's help option non-standalone so that
// `--agent --help` combines; the side effect is that `cmd --help` on a
// command with required arguments fails validation after Cliffy declines
// to handle help itself. Entry points call this from their parse-error
// path: when help was requested, walk the leading verb words to the
// targeted (sub)command and show its help. Duck-typed over Cliffy
// commands (getCommands/getName/getAliases/showHelp) to stay import-free.
// Returns true when help was shown (caller exits 0).
export async function showRequestedHelp(cli, args) {
  if (!args.some(arg => arg === "-h" || arg === "--help")) {
    return false;
  }
  let current = cli;
  for (const word of args) {
    if (word.startsWith("-")) {
      continue;
    }
    const next = current.getCommands?.().find(command =>
      command.getName() === word || command.getAliases?.().includes(word));
    if (next == null) {
      break;
    }
    current = next;
  }
  await current.showHelp();
  return true;
}

function isIntegerWord(word) {
  return /^-?\d+$/.test(word);
}

function commandWords(words) {
  const [head, ...rest] = words;
  if (head === "move") {
    if (rest.length === 0 || !rest.every(direction => directions.includes(direction))) {
      throw new Error("Usage: move <up|down|left|right>...");
    }
    return { type: "move", details: { directions: [...rest] } };
  }
  if (simpleCommands.includes(head) && rest.length === 0) {
    return { type: head };
  }
  throw new Error(`Unknown command "${head}". Try: ${COMMAND_USAGE}, quit`);
}

function queryWords(words) {
  const [head, ...rest] = words;
  if (["status", "reachable", "deadlocks"].includes(head) && rest.length === 0) {
    return { type: head };
  }
  if (head === "moves") {
    const configured = { type: "moves", info: false, illegal: false };
    for (const flag of rest) {
      const key = movesFlags[flag];
      if (key == null) {
        throw new Error(`Usage: moves [--info] [--illegal]`);
      }
      configured[key] = true;
    }
    return configured;
  }
  if (head === "path" && rest.length === 2 && rest.every(isIntegerWord)) {
    return { type: "path", target: rest.map(Number) };
  }
  if (head === "pushes" && (rest.length === 0 || (rest.length === 2 && rest.every(isIntegerWord)))) {
    return rest.length === 0 ? { type: "pushes" } : { type: "pushes", target: rest.map(Number) };
  }
  if (head === "solve" && rest.every(flag => flag === "--cache-bust")) {
    return { type: "solve", cacheBust: rest.length > 0 };
  }
  throw new Error(`Unknown query "${head}". Try: ${QUERY_USAGE}`);
}

const commandHeads = new Set(["move", ...simpleCommands]);
const queryHeads = new Set(["status", "moves", "reachable", "path", "pushes", "deadlocks", "solve"]);

// Parse one entered line into a discriminated intent: a domain command, a
// domain query, a host-local act (quit/help, TUI only), or null when blank.
// Malformed lines throw an Error naming the expected usage.
export function parseLine(text) {
  if (typeof text !== "string" || text.trim() === "") {
    return null;
  }
  const words = text.trim().toLowerCase().split(/\s+/);
  const [head] = words;
  if (head === "quit" || head === "exit") {
    return { kind: "local", type: "quit" };
  }
  if (head === "help") {
    return { kind: "local", type: "help" };
  }
  if (commandHeads.has(head)) {
    return { kind: "command", command: commandWords(words) };
  }
  if (queryHeads.has(head)) {
    return { kind: "query", query: queryWords(words) };
  }
  throw new Error(`Unknown command "${head}". Try: ${COMMAND_USAGE}, quit`);
}

// The TUI entry-line form: commands and host-local acts only. Queries are
// not typed commands at an interactive line; they throw here and are
// available through the query surfaces (stateless CLI, daemon queries).
export function parseCommandLine(text) {
  const line = parseLine(text);
  if (line == null) {
    return null;
  }
  if (line.kind === "local") {
    return { type: line.type };
  }
  if (line.kind === "command") {
    return line.command;
  }
  throw new Error(`Unknown command "${line.query.type}". Try: ${COMMAND_USAGE}, quit`);
}

function parseKind(text, kind) {
  try {
    const line = parseLine(text);
    return line?.kind === kind ? line[kind] : null;
  } catch {
    return null;
  }
}

export function parseCommandString(text) {
  return parseKind(text, "command");
}

export function parseQueryString(text) {
  return parseKind(text, "query");
}

function isCoordinatePair(value) {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isInteger);
}

// Accept an already-structured query (interactive clients) by validating it
// into the same canonical shape parseQueryString produces. Null on misuse.
export function normalizeQuery(query) {
  if (typeof query === "string") {
    return parseQueryString(query);
  }
  if (query == null || typeof query !== "object") {
    return null;
  }
  switch (query.type) {
    case "status":
    case "reachable":
    case "deadlocks":
      return { type: query.type };
    case "moves":
      return [query.info, query.illegal].every(flag => flag === undefined || typeof flag === "boolean")
        ? { type: "moves", info: query.info === true, illegal: query.illegal === true }
        : null;
    case "path":
      return isCoordinatePair(query.target) ? { type: "path", target: [...query.target] } : null;
    case "pushes":
      return query.target == null || isCoordinatePair(query.target)
        ? { type: "pushes", ...(query.target == null ? {} : { target: [...query.target] }) }
        : null;
    case "solve":
      return query.cacheBust === undefined || typeof query.cacheBust === "boolean"
        ? { type: "solve", cacheBust: query.cacheBust === true }
        : null;
    default:
      return null;
  }
}

function withoutCachedSolution(board) {
  const { attributes = {}, ...rest } = board;
  const { solution, solved, ...attrs } = attributes;
  return { ...rest, attributes: attrs };
}

// Configure a pure core query with its flags/arguments once (partial
// application), leaving a function that awaits only the payload: the
// dereferenced board. Running a query is then deref + configured function,
// returning JSON facts and never mutating the world.
export function configuredQuery(query) {
  switch (query?.type) {
    case "status":
      return board => status(board);
    case "moves":
      return board => moves(board, query.info === true, query.illegal === true);
    case "reachable":
      return board => reachable(board);
    case "path":
      return board => path(board, query.target);
    case "pushes":
      return query.target == null
        ? board => pushes(board)
        : board => pushes(board, query.target);
    case "deadlocks":
      return board => deadlocks(board);
    case "solve":
      return query.cacheBust === true
        ? board => solve(withoutCachedSolution(board))
        : board => solve(board);
    default:
      throw new Error(`Unknown query "${query?.type}". Try: ${QUERY_USAGE}`);
  }
}
