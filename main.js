import _ from "./libs/atomic_/core.js";
import $ from "./libs/atomic_/shell.js";
import dom from "./libs/atomic_/dom.js";
import {reg} from "./libs/cmd.js";
import * as s from "./sokoban/core.js";
import boot from "./sokoban/boot.js";
import * as c from "./sokoban/shell.js";
import sourceCatalog from "./sokoban/catalog.js";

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

const catalog = sourceCatalog();

const $s = c.sokoban(s.init({
  file: "./levels.sok",
  level,
  from,
  to,
}), boot, catalog); //headless component!

let solvedTimer = null;

function setSolvedLabel(text) {
  dom.text(dom.sel1("#solved"), text);
}

function loadLevel(level) {
  _.act($s, {
    type: "load",
    details: { level },
  });
}

reg({$s, s});

//wire up component
$.on($s, "reset", function(){
  dom.addClass(dom.sel1("#worker", board), "slump");

  setTimeout(function(){
    location.reload(true);
  },1000);
});

$.on($s, "booted", function(){
  const { level } = _.deref($s);
  loadLevel(level);
});

$.on($s, "loaded", function(){
  const { level } = _.deref($s);

  dom.text(dom.sel1("title"), `Level ${level + 1} | Sokoban`);
  dom.text(dom.sel1("span", lvl), level + 1);

  if (solvedTimer != null) {
    clearTimeout(solvedTimer);
    solvedTimer = null;
  }

  dom.removeClass(document.body, "solved");
  dom.removeClass(document.body, "final-level");
  setSolvedLabel("Solved!");
});

$.on($s, "solved", function(){
  const { next } = _.deref($s);

  dom.addClass(document.body, "solved");
  dom.toggleClass(document.body, "final-level", next == null);
  setSolvedLabel(next == null ? "You win!" : "Solved!");

  if (solvedTimer != null) {
    clearTimeout(solvedTimer);
  }

  solvedTimer = setTimeout(function(){
    solvedTimer = null;
    if (next != null) {
      _.act($s, {type: "next"});
    }
  }, 3000);
});

$.sub($s, function([curr, prior]){
  const { board: gameBoard, level } = curr;
  if (gameBoard == null) {
    return;
  }

  const { worker, crates, fixtures, source } = gameBoard;
  const [x, y] = worker;

  if (prior?.board) {
    const { board: priorBoard, level: priorLevel } = prior;
    if (level === priorLevel) {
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
      if (gameBoard.worker !== priorBoard.worker) {
        $.doto(dom.sel1("#worker", board),
          dom.attr(_, "data-x", x),
          dom.attr(_, "data-y", y));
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
    return _.includes(keys, e.key) && e.shiftKey === shift;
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

$.sub($keys, which(["Escape"]), function(e){
  e.preventDefault();
  _.act($s, {type: "reset"});
});

function debounce(func, timeout){
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => { func.apply(this, args); }, timeout);
  };
}

function go(how){
  const stand = debounce(function(){
    dom.removeClass(dom.sel1("#worker", el), "walk");
  }, 250);
  return function(e){
    e.preventDefault();
    _.act($s, {type: "move", details: {direction: how}});
    const worker = dom.sel1("#worker", el);
    dom.addClass(worker, "walk");
    _.includes(["left", "right"], how) && dom.attr(worker, "data-facing", how);
    stand();
  }
}

const unsub = _.does(
  $.sub($keys, which(["ArrowUp"]), go("up")),
  $.sub($keys, which(["ArrowDown"]), go("down")),
  $.sub($keys, which(["ArrowLeft"]), go("left")),
  $.sub($keys, which(["ArrowRight"]), go("right")));

$.on($s, "solved", unsub);

await _.act($s, {type: "boot"});
