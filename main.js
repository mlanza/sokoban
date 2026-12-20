import _ from "./libs/atomic_/core.js";
import $ from "./libs/atomic_/shell.js";
import dom from "./libs/atomic_/dom.js";
import {reg} from "./libs/cmd.js";
import * as s from "./libs/sokoban/core.js";
import { connect, configFromSearch, rememberDaemonApiKey, stripApiKey } from "./libs/sokoban/main/client-selection.js";
import { takeOpenLevel } from "./libs/sokoban/main/open-level.js";
import { fromText } from "./libs/sokoban/load.js";
import { historyCommand } from "./libs/sokoban/main/controls.js";
import { levelTransition, resetTransition } from "./libs/sokoban/main/reset.js";
import { levelWalkEffects } from "./libs/sokoban/main/level-walk.js";
import { createSounds } from "./libs/sokoban/main/sounds.js";
import { soundLevels, soundSources, soundVolume } from "./libs/sokoban/main/sound-set.js";

const div = dom.tag('div');

const el = dom.sel1("#sokoban");
const board = dom.sel1("#board", el);
const lvl = dom.sel1("#lvl", el);
const src = dom.sel1("#source", el);
const moveCount = dom.sel1("#move-count", el);

// The board announces gameplay events ("walk", "push", "rumble",
// "yeah"); the shell turns them into short one-shots aligned with the
// walk/crate/bump animations.
const sounds = createSounds(soundSources, {volume: soundVolume, levels: soundLevels});
sounds.register(board, Object.keys(soundSources));

let $s;
let requestedSkin = null;
try {
  const config = configFromSearch(location.search, globalThis.localStorage);
  rememberDaemonApiKey(globalThis.localStorage, config);
  const strippedSearch = stripApiKey(location.search);
  if (strippedSearch != null) {
    history.replaceState(history.state, "", `${location.pathname}${strippedSearch}${location.hash}`);
  }
  requestedSkin = config.skin;
  if (config.skin === "cave") dom.addClass(document.body, "skin-cave");
  if (config.skin === "auto52") dom.addClass(document.body, "skin-auto52");
  const opened = takeOpenLevel(globalThis.sessionStorage);
  $s = await connect(config, opened == null ? {} : { load: fromText(opened.text) });
} catch (error) {
  const notice = document.createElement("p");
  notice.setAttribute("role", "alert");
  notice.textContent = error.message;
  el.prepend(notice);
  throw error;
}

window.addEventListener("pagehide", event => {
  if (!event.persisted) void $s.close();
});

// Overflow guard: CSS tiers (main.css) set the board's base zoom, but a
// viewport resized between tiers can still lop parts of the board off.
// Measure the board against the viewport and transition-scale it down
// (transform only, never up past the CSS tier) until it fits.
let boardScale = 1;
function fitBoard() {
  const rect = board.getBoundingClientRect();
  if (rect.width === 0 || boardScale === 0) return;
  const naturalWidth = rect.width / boardScale;
  const naturalHeight = rect.height / boardScale;
  const target = Math.max(0.1, Math.min(1,
    (window.innerWidth - 16) / naturalWidth,
    (window.innerHeight - rect.y - 8) / naturalHeight));
  if (Math.abs(target - boardScale) > 0.001) {
    boardScale = target;
    board.style.transform = target < 1 ? `scale(${target})` : "";
  }
}
// A resize can land mid-transition (zoom/transform animating), making
// the first measurement stale; re-check once transitions settle.
let fitTimer = null;
window.addEventListener("resize", () => {
  fitBoard();
  clearTimeout(fitTimer);
  fitTimer = setTimeout(() => requestAnimationFrame(fitBoard), 300);
}, { passive: true });
board.addEventListener("transitionend", fitBoard);

let solvedTimer = null;
let rumbleTimer = null;
let triumphTimer = null;
let yeahTimer = null;
let announcedSolved = false;
let historyOperation = null;
let walkingTimer = null;
let transitioning = false;
let commandQueue = Promise.resolve();

function submit(command, history = null) {
  // Ignore new input during the visual transition instead of replaying stale keys.
  if (transitioning) return commandQueue;
  commandQueue = commandQueue.then(async () => {
    historyOperation = history;
    try {
      const worker = dom.sel1("#worker", board);
      const animating = ["reset", "next", "prev"].includes(command.type) && worker != null && $s.capabilities.includes(command.type);
      if (animating) {
        transitioning = true;
        clearTimeout(solvedTimer);
        solvedTimer = null;
        clearTimeout(walkingTimer);
        walkingTimer = null;
        dom.addClass(board, "resetting");
        dom.removeClass(worker, "walk", "rewind");
        const perform = () => $.dispatch($s, command);
        // Level changes walk the worker to the incoming board's start
        // tile when that tile is known ahead (level selection is pure
        // core data, not world state the transition keeps); otherwise
        // they keep the plain whole-board fade. Reset is unchanged.
        let walkEffects = null;
        if (command.type === "next" || command.type === "prev") {
          try {
            const state = _.deref($s);
            const target = state.level + (command.type === "next" ? 1 : -1);
            const dest = s.selection(state, target)?.board?.worker ?? null;
            if (dest != null) {
              walkEffects = levelWalkEffects({ board, worker, from: state.board.worker, to: dest, perform });
            }
          } catch {
            walkEffects = null;
          }
        }
        const transition = command.type === "reset" ? resetTransition : levelTransition;
        await transition(walkEffects ?? {
          slump() { dom.addClass(worker, "slump"); },
          hide() { dom.addClass(board, "reset-hidden"); },
          perform,
          show() {
            dom.removeClass(worker, "slump");
            dom.removeClass(board, "reset-hidden");
          },
          cleanup() {
            dom.removeClass(worker, "slump");
            dom.removeClass(board, "reset-hidden", "resetting");
          },
        });
      } else {
        await $.dispatch($s, command);
      }
    } catch (error) {
      // Unavailable embedded history stays deliberately silent.
      if (!(history != null && error instanceof RangeError)) {
        setSolvedLabel(error.message);
        console.error(error.message);
      }
    } finally {
      transitioning = false;
      historyOperation = null;
    }
  });
  return commandQueue;
}

function setSolvedLabel(text) {
  dom.text(dom.sel1("#solved"), text);
}

reg({$s, s});

//wire up component
function syncStatus(state) {
  const { level, title, board: gameBoard, next } = state;

  const collection = title ?? "Sokoban";
  dom.text(dom.sel1("title"), collection === "Sokoban" ? "Sokoban" : `${collection} — Sokoban`);
  dom.text(dom.sel1("span", lvl), level + 1);
  dom.text(moveCount, state.moves ?? 0);

  if (solvedTimer != null) {
    clearTimeout(solvedTimer);
    solvedTimer = null;
  }

  const isSolved = gameBoard != null && s.solved(gameBoard);
  // The bump that announces a solve lives in main.css (.5s delay), so the
  // rumble rides it. Levels with a next level get the triumph right after;
  // the final level gets the spoken cheer instead, at the 3s leap.
  if (isSolved !== announcedSolved) {
    announcedSolved = isSolved;
    clearTimeout(rumbleTimer);
    clearTimeout(triumphTimer);
    clearTimeout(yeahTimer);
    rumbleTimer = null;
    triumphTimer = null;
    yeahTimer = null;
    if (isSolved) {
      rumbleTimer = setTimeout(function(){
        rumbleTimer = null;
        board.dispatchEvent(new Event("rumble"));
      }, 500);
      if (next == null) {
        yeahTimer = setTimeout(function(){
          yeahTimer = null;
          board.dispatchEvent(new Event("yeah"));
        }, 3000);
      } else {
        triumphTimer = setTimeout(function(){
          triumphTimer = null;
          board.dispatchEvent(new Event("triumph"));
        }, 800);
      }
    }
  }
  dom.toggleClass(document.body, "solved", isSolved);
  dom.toggleClass(document.body, "final-level", isSolved && next == null);
  // Effective skin: an explicit ?skin= in the URL overrides the level's
  // Skin attribute (from the .sok file's top-level :: Skin:, propagated
  // by structureSok); hazmat is the final default.
  const knownSkin = (s) => s === "cave" || s === "auto52" || s === "hazmat" ? s : null;
  const skin = requestedSkin ?? knownSkin(gameBoard?.skin) ?? "hazmat";
  dom.toggleClass(document.body, "skin-cave", skin === "cave");
  dom.toggleClass(document.body, "skin-auto52", skin === "auto52");
  setSolvedLabel(isSolved && next == null ? "You win!" : "Solved!");

  if (isSolved && next != null && historyOperation == null && $s.capabilities.includes("next")) {
    solvedTimer = setTimeout(function(){
      solvedTimer = null;
      void submit({type: "next"});
    }, 3000);
  }
}

function animateWorker(current, previous) {
  if (transitioning) return;
  const worker = dom.sel1("#worker", board);
  const rewinding = historyOperation === "undo";
  clearTimeout(walkingTimer);
  board.dispatchEvent(new Event("walk"));
  dom.addClass(worker, "walk");
  dom.toggleClass(worker, "rewind", rewinding);
  const dx = current[0] - previous[0];
  if (dx !== 0) {
    const facingRight = rewinding ? dx < 0 : dx > 0;
    dom.attr(worker, "data-facing", facingRight ? "right" : "left");
  }
  walkingTimer = setTimeout(function () {
    dom.removeClass(worker, "walk", "rewind");
    walkingTimer = null;
  }, 300);
}

$.sub($s, function([curr, prior]){
  syncStatus(curr);
  const { board: gameBoard, level } = curr;
  if (gameBoard == null) {
    board.style["display"] = "none";
    dom.html(board, "");
    dom.removeClass(board, "small", "medium", "large");
    boardScale = 1;
    board.style.transform = "";
    return;
  }
  board.style["display"] = "block";

  const { worker, crates, fixtures, source } = gameBoard;
  const [x, y] = worker;

  if (prior?.board) {
    const { board: priorBoard, level: priorLevel } = prior;
    if (level === priorLevel && _.eq(gameBoard.fixtures, priorBoard.fixtures)) {
      if (gameBoard.crates !== priorBoard.crates) {
        board.dispatchEvent(new Event("push"));
        $.eachIndexed(function(idx, crate){
          const [x, y] = crate;
          const old = priorBoard.crates[idx];
          if (_.notEq(crate, old)) {
            $.doto(dom.sel1(`[data-what='crate'][data-x='${old[0]}'][data-y='${old[1]}']`, board),
              dom.attr(_, "data-x", x),
              dom.attr(_, "data-y", y));
          }
        }, gameBoard.crates);
      }
      if (_.notEq(gameBoard.worker, priorBoard.worker)) {
        $.doto(dom.sel1("#worker", board),
          dom.attr(_, "data-x", x),
          dom.attr(_, "data-y", y));
        animateWorker(gameBoard.worker, priorBoard.worker);
      }
      return;
    }
  }

  dom.attr(src, "href", source);
  src.addEventListener("click", async function(evt) {
    if (window.Neutralino) {
      evt.preventDefault();
      await Neutralino.os.open(src.href);
    }
  });

  // Floor outside the walls is not drawn: ground fixtures that are
  // not orthogonally connected to the worker (sealed void pockets
  // left as spaces by conversion) render as void, not floor. The
  // play area is the worker-connected component over ground/dest
  // fixtures (crates sit on ground/dest fixtures, so rooms joined
  // only through a crate still count as connected).
  const enclosed = new Set([`${x},${y}`]);
  const stack = [[x, y]];
  while (stack.length > 0) {
    const [cx, cy] = stack.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      const next = fixtures[ny]?.[nx];
      const key = `${nx},${ny}`;
      if ((next === " " || next === ".") && !enclosed.has(key)) {
        enclosed.add(key);
        stack.push([nx, ny]);
      }
    }
  }

  const lay = _.chain(fixtures, s.contents, _.mapa(function({ what, coords }){
    const [x, y] = coords;
    return div({
      "data-what": what === " " && !enclosed.has(`${x},${y}`) ? "void" : s.tile(what, fixtures, coords),
      "data-x": x,
      "data-y": y
    });
  }, _));

  const rows = _.count(fixtures),
        cols = _.chain(fixtures, _.first, _.count);

  dom.attr(board, "data-rows", rows);
  dom.attr(board, "data-cols", cols);
  // Board-size tier for CSS scaling (see main.css): the larger dimension
  // decides — small up to 10, medium 11-19, large 20 or more.
  const longest = Math.max(rows, cols);
  dom.removeClass(board, "small", "medium", "large");
  dom.addClass(board, longest <= 10 ? "small" : longest < 20 ? "medium" : "large");

  dom.html(board,
    _.chain(lay,
      _.append(_, _.mapa(function([x, y]){
        return div({"data-what": "crate", "data-x": x, "data-y": y})
      }, crates)),
      _.append(_, div({"data-what": "worker", "data-x": x, "data-y": y})),
    ));

  dom.attr(dom.sel1("[data-what='worker']", board), "id", "worker");

  board.style["display"] = "block";
  boardScale = 1;
  board.style.transform = "";
  fitBoard();
});

//wire up controls
const $keys = $.chan(document, "keydown");

function which(keys, shift = false){
  return _.filter(function(e){
    return _.includes(keys, e.key) && e.shiftKey === shift && !e.ctrlKey && !e.metaKey && !e.altKey;
  });
}

$.sub($keys, which(["ArrowUp", "ArrowLeft"], true), function(e){
  e.preventDefault();
  void submit({type: "prev"});
});

$.sub($keys, which(["ArrowDown", "ArrowRight"], true), function(e){
  e.preventDefault();
  void submit({type: "next"});
});

$.sub($keys, _.filter(e => historyCommand(e) != null), function(e){
  e.preventDefault();
  const history = historyCommand(e);
  void submit({type: history}, history);
});

$.sub($keys, which(["Escape"]), function(e){
  e.preventDefault();
  void submit({type: "reset"});
});

function go(how){
  return function(e){
    e.preventDefault();
    const { board: gameBoard } = _.deref($s);
    if (gameBoard == null || s.solved(gameBoard)) {
      return;
    }
    void submit({type: "move", details: {directions: [how]}});
  }
}

$.sub($keys, which(["ArrowUp"]), go("up"));
$.sub($keys, which(["ArrowDown"]), go("down"));
$.sub($keys, which(["ArrowLeft"]), go("left"));
$.sub($keys, which(["ArrowRight"]), go("right"));
