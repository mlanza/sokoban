// Interactive terminal shell: owns stdin keys, the alternate screen, and
// frame rendering. It knows nothing about HTTP or game rules — the injected
// client supplies getState/onChange/act, and the injected views turn state
// into lines. Rendering is whole-frame redraws only; there is no animation.
import { ansi } from "jsr:@cliffy/ansi";
import { keypress } from "jsr:@cliffy/keypress";
import { defaultViews } from "./tui-views.js";

// Cliffy core ansi has no alternate-screen or home sequences; these two
// portable VT sequences stay literal. Everything else goes through Cliffy.
const ALT_ON = "\x1b[?1049h";
const ALT_OFF = "\x1b[?1049l";
const HOME = "\x1b[H";
const ERASE_TO_EOL = ansi.eraseLineEnd().toString();
const HINT = "commands: move <up|down|left|right>, next, prev, reset, undo, redo, quit · arrow keys move · Ctrl-C quits";

const directions = { up: "up", down: "down", left: "left", right: "right" };

export function parseCommandLine(text) {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const [head, ...rest] = trimmed.split(/\s+/);
  const word = head.toLowerCase();
  if (word === "quit" || word === "exit") return { type: "quit" };
  if (word === "help") return { type: "help" };
  if (word === "move") {
    const direction = rest[0]?.toLowerCase();
    if (rest.length === 1 && direction in directions) {
      return { type: "move", details: { direction } };
    }
    throw new Error("Usage: move <up|down|left|right>");
  }
  if (word in directions && rest.length === 0) {
    return { type: "move", details: { direction: word } };
  }
  if (["next", "prev", "reset", "undo", "redo"].includes(word) && rest.length === 0) {
    return { type: word };
  }
  throw new Error(`Unknown command "${head}". Try: move <direction>, next, prev, reset, undo, redo, quit`);
}

function defaultSize() {
  try {
    return Deno.consoleSize();
  } catch {
    return null;
  }
}

export async function runTui({ client, keys, write, size = defaultSize, views = defaultViews }) {
  const encoder = new TextEncoder();
  const out = write ?? (text => Deno.stdout.writeSync(encoder.encode(text)));
  const keyStream = keys ?? keypress();
  let buffer = "";
  let cursor = 0;
  let notice = HINT;
  let scheduled = false;

  function render() {
    const state = client.getState();
    const lines = views.flatMap(view => view(state));
    if (notice !== "") lines.push(notice);
    const input = `> ${buffer}`;
    const body = [...lines, input];
    const rows = size()?.rows;
    if (rows != null && rows > body.length) {
      body.splice(lines.length, 0, ...Array(rows - body.length).fill(""));
    }
    const frame = HOME + body.map((line, index) => `${line}${ERASE_TO_EOL}${index < body.length - 1 ? "\r\n" : ""}`).join("")
      + `\x1b[${3 + cursor}G`;
    out(frame);
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      render();
    });
  }

  out(ALT_ON + ansi.cursorHide().toString());
  const unsubscribe = client.onChange(schedule);
  render();
  try {
    for await (const event of keyStream) {
      const key = event.key;
      if (event.ctrlKey && (key === "c" || (key === "d" && buffer === ""))) break;
      if (key in directions && !event.ctrlKey && !event.metaKey) {
        notice = "";
        try {
          await client.act({ type: "move", details: { direction: key } });
        } catch (error) {
          notice = error.message;
        }
        render();
        continue;
      }
      if (key === "enter" || key === "\r" || key === "\n") {
        const text = buffer;
        buffer = "";
        cursor = 0;
        let command;
        try {
          command = parseCommandLine(text);
        } catch (error) {
          notice = error.message;
          render();
          continue;
        }
        if (command == null) {
          render();
          continue;
        }
        if (command.type === "quit") break;
        if (command.type === "help") {
          notice = HINT;
          render();
          continue;
        }
        notice = "";
        try {
          await client.act(command);
        } catch (error) {
          notice = error.message;
        }
        render();
        continue;
      }
      if (key === "backspace" || key === "\x7f" || key === "\b") {
        if (cursor > 0) {
          buffer = buffer.slice(0, cursor - 1) + buffer.slice(cursor);
          cursor--;
        }
        render();
        continue;
      }
      if (key === "home") {
        cursor = 0;
        render();
        continue;
      }
      if (key === "end") {
        cursor = buffer.length;
        render();
        continue;
      }
      if (key.length === 1 && !event.ctrlKey && !event.metaKey) {
        buffer = buffer.slice(0, cursor) + key + buffer.slice(cursor);
        cursor++;
        render();
      }
    }
  } finally {
    unsubscribe?.();
    out(ansi.cursorShow().toString() + ALT_OFF);
  }
}
