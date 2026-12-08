import _ from "./libs/atomic_/core.js";
import $ from "./libs/atomic_/shell.js";
import dom from "./libs/atomic_/dom.js";
import {reg} from "./libs/cmd.js";
import {parse} from "./sok/parse.js";
import * as s from "./sokoban/core.js";
import boot from "./sokoban/boot.js";
import * as c from "./sokoban/shell.js";

const div = dom.tag('div');

const params = new URLSearchParams(location.search),
      level = _.maybe(params.get("level"), parseInt, _.add(_, -1)) || 0;

const el = dom.sel1("#sokoban");
const board = dom.sel1("#board", el);
const lvl = dom.sel1("#lvl", el);
const src = dom.sel1("#source", el);

dom.text(dom.sel1("title"), `Level ${level + 1} | Sokoban`);
dom.text(dom.sel1("span", lvl), level + 1);

const $s = c.sokoban(s.init({
  file: "./levels.sok",
  level,
}), boot, catalog); //headless component!

const catalog = {
  resolve(state, index) {
    if (state.source == null) {
      return null;
    }

    const model = s.structureSok(parse(state.source));
    const current = s.levelAt(model.levels, index);

    if (current == null) {
      return null;
    }

    const { prev, next } = s.surrounding(model.levels, index);
    return { current, prev, next };
  },
};

let solvedTimer = null;

function loadLevel(index) {
  _.act($s, {
    type: "load",
    details: {
      level: index,
      events: [],
    },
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
  const state = _.deref($s);
  loadLevel(state.level);
});

$.on($s, "loaded", function(){
  const state = _.deref($s);

  dom.text(dom.sel1("title"), `Level ${state.level + 1} | Sokoban`);
  dom.text(dom.sel1("span", lvl), state.level + 1);

  if (solvedTimer != null) {
    clearTimeout(solvedTimer);
    solvedTimer = null;
  }

  dom.removeClass(document.body, "solved");
});

$.on($s, "solved", function(){
  dom.addClass(document.body, "solved");

  if (solvedTimer != null) {
    clearTimeout(solvedTimer);
  }

  solvedTimer = setTimeout(function(){
    solvedTimer = null;
    if (_.deref($s).next != null) {
      _.act($s, {type: "next"});
    }
  }, 3000);
});

$.sub($s, function([curr, prior]){
  const boardState = curr.board;
  if (boardState == null) {
    return;
  }

  const {worker, crates, fixtures, source} = boardState;
  const [x, y] = worker;

  if (prior?.board && curr.level === prior.level) {
    const priorBoard = prior.board;
    if (boardState.crates !== priorBoard.crates) {
      $.eachIndexed(function(idx, crate){
        const [x, y] = crate;
        const old = priorBoard.crates[idx];
        if (_.notEq(crate, old)) {
          $.doto(dom.sel1(`[data-what='crate'][data-x='${old[0]}'][data-y='${old[1]}']`, board),
            dom.attr(_, "data-x", x),
            dom.attr(_, "data-y", y));
        }
      }, boardState.crates);
    }
    if (boardState.worker !== priorBoard.worker) {
      $.doto(dom.sel1("#worker", board),
        dom.attr(_, "data-x", x),
        dom.attr(_, "data-y", y));
    }
  } else {
    dom.attr(src, "href", source);
    src.addEventListener("click", async function(evt) {
      if (window.Neutralino) {
        evt.preventDefault();
        await Neutralino.os.open(src.href);
      }
    });

    const lay = _.chain(fixtures, s.contents, _.mapa(function({what, coords}){
      const [x, y] = coords;
      return div({
        "data-what": s.tile(what, fixtures, coords),
        "data-x": x,
        "data-y": y
      });
    }, _));

    const rows = _.count(fixtures),
          cols = _.chain(fixtures, _.first, _.count);

    $.doto(board,
      dom.attr(_, "data-rows", rows),
      dom.attr(_, "data-cols", cols));

    dom.html(board,
      _.chain(lay,
        _.append(_, _.mapa(function([x, y]){
          return div({"data-what": "crate", "data-x": x, "data-y": y})
        }, crates)),
        _.append(_, div({"data-what": "worker", "data-x": x, "data-y": y})),
      ));

    dom.attr(dom.sel1("[data-what='worker']", board), "id", "worker");

    board.style["display"] = "block";
  }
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
