"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), path = require("path"), vm = require("vm");

function load() {
  const ctx = { console, document: { addEventListener() {}, getElementById() { return null; } }, window: {}, navigator: {}, Worker: function () {}, ico: () => "", pieceHtml: () => "", pieceSvg: () => "" };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../public/chess.js"), "utf8") + "\n;this.Chess = typeof Chess !== 'undefined' ? Chess : this.Chess;", ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../public/editor.js"), "utf8"), ctx);
  return ctx.BoardEditor._test;
}

test("начальная позиция проходит туда и обратно", () => {
  const t = load();
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  assert.equal(t.roundtrip(start), start);
  assert.equal(t.validate().ok, true);
});

test("рокировка без ладьи пропадает из FEN", () => {
  const t = load();
  assert.equal(t.roundtrip("4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1"), "4k3/8/8/8/8/8/8/4K3 w - - 0 1");
});

test("без короля и с пешкой на 8-й линии — ошибка", () => {
  const t = load();
  t.roundtrip("8/8/8/8/8/8/8/4K3 w - - 0 1");
  assert.equal(t.validate().ok, false);
  t.roundtrip("P3k3/8/8/8/8/8/8/4K3 w - - 0 1");
  assert.equal(t.validate().ok, false);
});

test("шах стороне, которая не ходит, — невозможная позиция", () => {
  const t = load();
  t.roundtrip("4k3/8/8/8/8/8/4R3/4K3 w - - 0 1"); // чёрный король под шахом, а ход белых
  assert.equal(t.validate().ok, false);
});

test("мат определяется", () => {
  const t = load();
  t.roundtrip("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1");
  const v = t.validate();
  assert.equal(v.ok, true); assert.equal(v.info, "Мат");
});

test("взятие на проходе остаётся, только если возможно", () => {
  const t = load();
  assert.match(t.roundtrip("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1"), / w - d6 /);
  assert.match(t.roundtrip("4k3/8/8/8/8/8/8/4K3 w - d6 0 1"), / w - - /);
});
