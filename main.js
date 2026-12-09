import _ from "./libs/atomic_/core.js";
import $ from "./libs/atomic_/shell.js";
import dom from "./libs/atomic_/dom.js";
import {reg} from "./libs/cmd.js";
import * as s from "./sokoban/core.js";
import load from "./sokoban/load.js";
import * as c from "./sokoban/shell.js";
import { historyCommand } from "./browser-controls.js";

const div = dom.tag('div');

const params = new URLSearchParams(location.search);

function queryInt(name) {
  const value = params.get(name);
  if (value == null) {
    return null;
  }

  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

const level = _.maybe(queryInt("level"), _.add(_, -1)) || 0,
      from = queryInt("from"),
      to = queryInt("to");

const el = dom.sel1("#sokoban");
const board = dom.sel1("#board", el);
const lvl = dom.sel1("#lvl", el);
const src = dom.sel1("#source", el);

dom.text(dom.sel1("title"), `Level ${level + 1} | Sokoban`);
dom.text(dom.sel1("span", lvl), level + 1);

const $s = c.sokoban(s.init({
  file: "./levels.sok",
  level,
  from,
  to,
}), load); //headless component!

let solvedTimer = null;
let historyOperation = null;
let walkingTimer = null;

function setSolvedLabel(text) {
  dom.text(dom.sel1("#solved"), text);
}

reg({$s, s});

//wire up component
function syncStatus(state) {
  const { level, board: gameBoard, next } = state;

  dom.text(dom.sel1("title"), `Level ${level + 1} | Sokoban`);
  dom.text(dom.sel1("span", lvl), level + 1);

  if (solvedTimer != null) {
    clearTimeout(solvedTimer);
    solvedTimer = null;
  }

  const isSolved = gameBoard != null && s.solved(gameBoard);
  dom.toggleClass(document.body, "solved", isSolved);
  dom.toggleClass(document.body, "final-level", isSolved && next == null);
  setSolvedLabel(isSolved && next == null ? "You win!" : "Solved!");

  if (isSolved && next != null && historyOperation == null) {
    solvedTimer = setTimeout(function(){
      solvedTimer = null;
      _.act($s, {type: "next"});
    }, 3000);
  }
}

function animateWorker(current, previous) {
  const worker = dom.sel1("#worker", board);
  const rewinding = historyOperation === "undo";
  clearTimeout(walkingTimer);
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
    return;
  }
  board.style["display"] = "block";

  const { worker, crates, fixtures, source } = gameBoard;
  const [x, y] = worker;

  if (prior?.board) {
    const { board: priorBoard, level: priorLevel } = prior;
    if (level === priorLevel && _.eq(gameBoard.fixtures, priorBoard.fixtures)) {
      if (gameBoard.crates !== priorBoard.crates) {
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

  const lay = _.chain(fixtures, s.contents, _.mapa(function({ what, coords }){
    const [x, y] = coords;
    return div({
      "data-what": s.tile(what, fixtures, coords),
      "data-x": x,
      "data-y": y
    });
  }, _));

  const rows = _.count(fixtures),
        cols = _.chain(fixtures, _.first, _.count);

  dom.attr(board, "data-rows", rows);
  dom.attr(board, "data-cols", cols);

  dom.html(board,
    _.chain(lay,
      _.append(_, _.mapa(function([x, y]){
        return div({"data-what": "crate", "data-x": x, "data-y": y})
      }, crates)),
      _.append(_, div({"data-what": "worker", "data-x": x, "data-y": y})),
    ));

  dom.attr(dom.sel1("[data-what='worker']", board), "id", "worker");

  board.style["display"] = "block";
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
  _.act($s, {type: "prev"});
});

$.sub($keys, which(["ArrowDown", "ArrowRight"], true), function(e){
  e.preventDefault();
  _.act($s, {type: "next"});
});

$.sub($keys, _.filter(e => historyCommand(e) != null), function(e){
  e.preventDefault();
  historyOperation = historyCommand(e);
  try {
    _.act($s, {type: historyOperation});
  } catch {
    // Unavailable history is deliberately silent in the browser.
  } finally {
    historyOperation = null;
  }
});

$.sub($keys, which(["Escape"]), function(e){
  e.preventDefault();
  _.act($s, {type: "reset"});
});

function go(how){
  return function(e){
    e.preventDefault();
    const { board: gameBoard } = _.deref($s);
    if (gameBoard == null || s.solved(gameBoard)) {
      return;
    }
    _.act($s, {type: "move", details: {direction: how}});
  }
}

$.sub($keys, which(["ArrowUp"]), go("up"));
$.sub($keys, which(["ArrowDown"]), go("down"));
$.sub($keys, which(["ArrowLeft"]), go("left"));
$.sub($keys, which(["ArrowRight"]), go("right"));

await _.act($s, {type: "load"});
