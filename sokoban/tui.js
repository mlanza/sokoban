// Interactive terminal shell: owns stdin keys, the alternate screen, and
// frame rendering. It knows nothing about HTTP or game rules — the injected
// client supplies getState/onChange/act, and the injected views turn state
// into lines. Rendering is whole-frame redraws only; there is no animation.
import { ansi } from "jsr:@cliffy/ansi";
import { parse as parseKeyCode } from "jsr:@cliffy/keycode";
import { defaultViews } from "./tui-views.js";

// Cliffy core ansi has no alternate-screen or home sequences; these two
// portable VT sequences stay literal. Everything else goes through Cliffy.
const ALT_ON = "\x1b[?1049h";
const ALT_OFF = "\x1b[?1049l";
const HOME = "\x1b[H";
const ERASE_TO_EOL = ansi.eraseLineEnd().toString();
const COMMAND_HINT = "commands: move <up|down|left|right>, next, prev, reset, undo, redo, quit";

const directions = { up: "up", down: "down", left: "left", right: "right" };

export const CURSOR_BLINK_MS = 530;

export function parseCommandLine(text) {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const [head, ...rest] = trimmed.split(/\s+/);
  // Accept the intermittent CLI's flag spellings too (--move up, --next, ...).
  const word = head.replace(/^--/, "").toLowerCase();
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

// Default key source: raw stdin chunks parsed by Cliffy keycode. Reading
// chunks ourselves (rather than a key-event iterator) keeps every key in a
// burst — fast typing and pasted commands arrive intact.
async function* stdinKeys() {
  try { Deno.stdin.setRaw(true); } catch {}
  const reader = Deno.stdin.readable.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      for (const parsed of parseKeyCode(decoder.decode(value, { stream: true }))) {
        yield { key: parsed.name, char: parsed.char, ctrlKey: parsed.ctrl, metaKey: parsed.meta, shiftKey: parsed.shift };
      }
    }
  } finally {
    try { Deno.stdin.setRaw(false); } catch {}
    reader.releaseLock();
  }
}

function visibleLength(line) {
  return [...line.replaceAll(/\x1b\[[0-9;]*[A-Za-z]/g, "")].length;
}

function defaultSize() {
  try {
    return Deno.consoleSize();
  } catch {
    return null;
  }
}

export async function runTui({ client, keys, write, size = defaultSize, views = defaultViews, kbd = false, blinkMs = CURSOR_BLINK_MS }) {
  const encoder = new TextEncoder();
  const out = write ?? (text => Deno.stdout.writeSync(encoder.encode(text)));
  const keyStream = keys ?? stdinKeys();
  let buffer = "";
  let cursor = 0;
  const hintText = () => `${COMMAND_HINT}${kbd ? " · arrow keys move" : ""} · Ctrl-Z undo · Ctrl-Y redo · Ctrl-C quits`;
  let notice = hintText();
  let scheduled = false;
  let cursorVisible = true;

  function render() {
    const state = client.getState();
    const viewport = size() ?? null;
    const columns = viewport?.columns ?? Infinity;
    const rowsLimit = viewport?.rows ?? Infinity;
    const callView = view => view(state, viewport);
    // Layout by declared minimums: keep dropping optional views (right
    // column first, then the notice, then non-essential main views) until
    // the stack fits; essential views (the board) are never dropped.
    let activeMain = views.filter(view => view.placement !== "right");
    let activeRight = views.filter(view => view.placement === "right");
    let showNotice = notice !== "";
    const minimumOf = view => view.minimum?.(state) ?? { width: 0, height: 1 };
    const widthNeed = () => Math.max(0, ...activeMain.map(view => minimumOf(view).width))
      + (activeRight.length > 0 ? 2 + Math.max(0, ...activeRight.map(view => minimumOf(view).width)) : 0);
    const heightNeed = () => Math.max(
      activeMain.reduce((sum, view) => sum + minimumOf(view).height, 0),
      activeRight.reduce((sum, view) => sum + minimumOf(view).height, 0),
    ) + (showNotice ? 1 : 0) + 1;
    while (widthNeed() > columns || heightNeed() > rowsLimit) {
      if (activeRight.length > 0) activeRight.pop();
      else if (showNotice) showNotice = false;
      else {
        const droppable = activeMain.map((view, index) => [view, index]).filter(([view]) => !view.essential).at(-1);
        if (droppable == null) break;
        activeMain.splice(droppable[1], 1);
      }
    }
    const leftLines = activeMain.flatMap(callView);
    const rightLines = activeRight.flatMap(callView);
    const leftWidth = Math.max(0, ...leftLines.map(visibleLength));
    const rightWidth = Math.max(0, ...rightLines.map(visibleLength));
    const gutter = viewport?.columns == null ? 2 : Math.max(2, viewport.columns - leftWidth - rightWidth);
    const lines = Array.from({ length: Math.max(leftLines.length, rightLines.length) }, (_unused, index) => {
      const left = leftLines[index] ?? "";
      if (rightLines[index] == null) return left;
      const right = `${" ".repeat(rightWidth - visibleLength(rightLines[index]))}${rightLines[index]}`;
      return `${left}${" ".repeat(leftWidth - visibleLength(left))}${" ".repeat(gutter)}${right}`;
    });
    if (showNotice) lines.push(notice);
    const atCursor = buffer[cursor] ?? " ";
    const shownCursor = cursorVisible ? `\x1b[7m${atCursor}\x1b[0m` : atCursor;
    const input = `> ${buffer.slice(0, cursor)}${shownCursor}${buffer.slice(cursor + 1)}`;
    const body = [...lines, input];
    const rows = viewport?.rows;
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

  const blinkTimer = blinkMs == null ? null : setInterval(() => {
    cursorVisible = !cursorVisible;
    schedule();
  }, blinkMs);
  blinkTimer?.unref?.();
  try { Deno.addSignalListener("SIGWINCH", schedule); } catch {}
  out(ALT_ON);
  const unsubscribe = client.onChange(schedule);
  render();
  try {
    for await (const event of keyStream) {
      const ctrl = event.ctrlKey ?? event.ctrl ?? false;
      const meta = event.metaKey ?? event.meta ?? false;
      const key = event.key === "return" ? "enter" : event.key === "space" ? " " : event.key ?? event.char ?? "";
      if (ctrl && (key === "c" || (key === "d" && buffer === ""))) break;
      const lowered = key.toLowerCase();
      if ((ctrl || meta) && (lowered === "z" || lowered === "y") && (lowered === "z" || !event.shiftKey)) {
        notice = "";
        try {
          await client.act({ type: lowered === "z" && !event.shiftKey ? "undo" : "redo" });
        } catch (error) {
          notice = error.message;
        }
        render();
        continue;
      }
      if (kbd && key in directions && !ctrl && !meta) {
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
          notice = hintText();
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
      const printable = event.char ?? key;
      if (printable.length === 1 && !ctrl && !meta) {
        buffer = buffer.slice(0, cursor) + printable + buffer.slice(cursor);
        cursor++;
        render();
      }
    }
  } finally {
    if (blinkTimer != null) clearInterval(blinkTimer);
    try { Deno.removeSignalListener("SIGWINCH", schedule); } catch {}
    unsubscribe?.();
    out(ansi.cursorShow().toString() + ALT_OFF);
  }
}
