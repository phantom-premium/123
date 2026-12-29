/* Редактор доски: расставить фигуры, выбрать чей ход и рокировки, получить/вставить FEN.
   BoardEditor.open({ fen?, applyLabel?, onApply?(fen) }) — onApply показывает кнопку «применить»
   (используется в админ-форме задач). Подсказка движка считается в воркере разбора. */
"use strict";
(function () {
  const FILES = "abcdefgh";
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const EMPTY = "8/8/8/8/8/8/8/8 w - - 0 1";
  const ORDER = ["k", "q", "r", "b", "n", "p"];
  const S = { grid: null, turn: "w", castle: { K: 1, Q: 1, k: 1, q: 1 }, ep: "", tool: "move", sel: null, flip: false, undo: [], onApply: null, applyLabel: "", hint: null, worker: null, hintTok: 0, initial: START };
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function parseFen(raw) {
    const parts = String(raw || "").trim().split(/\s+/);
    if (!parts[0]) return null;
    const ranks = parts[0].split("/");
    if (ranks.length !== 8) return null;
    const grid = [];
    for (const rk of ranks) {
      const row = [];
      for (const ch of rk) {
        if (/[1-8]/.test(ch)) for (let k = 0; k < Number(ch); k++) row.push(null);
        else if (/[pnbrqkPNBRQK]/.test(ch)) row.push((ch === ch.toUpperCase() ? "w" : "b") + ch.toLowerCase());
        else return null;
      }
      if (row.length !== 8) return null;
      grid.push(row);
    }
    const turn = parts[1] === "b" ? "b" : "w";
    const c = parts[2] || "-";
    const castle = { K: c.includes("K") ? 1 : 0, Q: c.includes("Q") ? 1 : 0, k: c.includes("k") ? 1 : 0, q: c.includes("q") ? 1 : 0 };
    const ep = /^[a-h][36]$/.test(parts[3] || "") ? parts[3][0] : "";
    return { grid, turn, castle, ep };
  }
  const cloneGrid = (g) => g.map((r) => r.slice());
  const at = (g, f, rank) => g[8 - rank][f];

  // рокировка возможна только если король и ладья стоят на своих местах
  function castleOk(k) {
    const g = S.grid;
    if (k === "K") return at(g, 4, 1) === "wk" && at(g, 7, 1) === "wr";
    if (k === "Q") return at(g, 4, 1) === "wk" && at(g, 0, 1) === "wr";
    if (k === "k") return at(g, 4, 8) === "bk" && at(g, 7, 8) === "br";
    return at(g, 4, 8) === "bk" && at(g, 0, 8) === "br";
  }
  function epOk() {
    if (S.ep === "") return false;
    const f = FILES.indexOf(S.ep), g = S.grid;
    if (S.turn === "w") return at(g, f, 5) === "bp" && !at(g, f, 6) && !at(g, f, 7);
    return at(g, f, 4) === "wp" && !at(g, f, 3) && !at(g, f, 2);
  }
  function toFen() {
    const place = S.grid.map((row) => { let s = "", n = 0; for (const p of row) { if (!p) n++; else { if (n) { s += n; n = 0; } s += p[0] === "w" ? p[1].toUpperCase() : p[1]; } } return s + (n || ""); }).join("/");
    const c = ["K", "Q", "k", "q"].filter((k) => S.castle[k] && castleOk(k)).join("") || "-";
    const ep = epOk() ? S.ep + (S.turn === "w" ? "6" : "3") : "-";
    return `${place} ${S.turn} ${c} ${ep} 0 1`;
  }

  function validate(fen) {
    const flat = S.grid.flat();
    const cnt = (p) => flat.filter((x) => x === p).length;
    const errs = [], warns = [];
    if (cnt("wk") !== 1 || cnt("bk") !== 1) errs.push("Нужно ровно по одному королю каждого цвета");
    if (S.grid[0].concat(S.grid[7]).some((p) => p && p[1] === "p")) errs.push("Пешки не могут стоять на 1-й и 8-й горизонталях");
    if (cnt("wp") > 8 || cnt("bp") > 8) errs.push("Пешек одного цвета не больше восьми");
    if (flat.filter((p) => p && p[0] === "w").length > 16 || flat.filter((p) => p && p[0] === "b").length > 16) errs.push("Фигур одного цвета не больше шестнадцати");
    let info = "";
    if (!errs.length && typeof Chess === "function") {
      try {
        const f = fen.split(" "); f[1] = f[1] === "w" ? "b" : "w"; f[3] = "-";
        if (new Chess(f.join(" ")).in_check()) errs.push("Король стороны, которая не ходит, под шахом — такая позиция невозможна");
        else {
          const g = new Chess(fen);
          if (g.in_checkmate()) info = "Мат";
          else if (g.in_stalemate()) info = "Пат";
          else if (g.in_check()) info = "Шах";
        }
      } catch { errs.push("Движок не принял позицию"); }
    }
    if (S.ep && !epOk()) warns.push("Взятие на проходе не подходит к этой расстановке и не попадёт в FEN");
    return { ok: !errs.length, errs, warns, info };
  }

  function snap() { S.undo.push({ grid: cloneGrid(S.grid), turn: S.turn, castle: { ...S.castle }, ep: S.ep }); if (S.undo.length > 60) S.undo.shift(); }
  function setState(p) { S.grid = p.grid; S.turn = p.turn; S.castle = p.castle; S.ep = p.ep; S.sel = null; S.hint = null; stopHint(); }

  function ensure() {
    let el = $("beOverlay"); if (el) return el;
    el = document.createElement("div");
    el.id = "beOverlay"; el.className = "rv-ov"; el.hidden = true;
    document.body.appendChild(el);
    el.addEventListener("click", onClick);
    el.addEventListener("input", onInput);
    el.addEventListener("pointerdown", (e) => { if (startErase(e)) return; if (window.PieceDrag) PieceDrag.begin(e, dragSource(e)); });
    el.addEventListener("contextmenu", (e) => { if (e.target.closest(".be-card .board, .be-palette")) e.preventDefault(); });
    return el;
  }

  function render() {
    const el = ensure();
    const pal = (c) => ORDER.map((t) => `<button type="button" class="be-tool${S.tool === c + t ? " on" : ""}" data-tool="${c}${t}" aria-label="${c === "w" ? "Белая" : "Чёрная"} фигура">${pieceHtml(c, t)}</button>`).join("");
    el.innerHTML = `<div class="rv-card be-card">
      <div class="rv-bar"><div><b>Редактор доски</b><small>Расставьте позицию и скопируйте FEN</small></div><button class="eng-x" type="button" data-be="close" aria-label="Закрыть">${ico("x")}</button></div>
      <div class="board-wrap rv-wrap"><div class="board" id="beBoard"></div></div>
      <div class="be-palette">${pal("w")}${pal("b")}</div>
      <div class="be-tools2">
        <button type="button" class="be-tool wide${S.tool === "move" ? " on" : ""}" data-tool="move">Двигать</button>
        <button type="button" class="be-tool wide${S.tool === "erase" ? " on" : ""}" data-tool="erase">Ластик</button>
        <button type="button" class="be-tool wide" data-be="undo">Отмена</button>
        <button type="button" class="be-tool wide" data-be="flip">${ico("flip")} Развернуть</button>
      </div>
      <div class="be-row">
        <button type="button" class="seg-btn${S.turn === "w" ? " active" : ""}" data-be-turn="w">Ход белых</button>
        <button type="button" class="seg-btn${S.turn === "b" ? " active" : ""}" data-be-turn="b">Ход чёрных</button>
      </div>
      <div class="be-castle" id="beCastle"></div>
      <div class="be-row">
        <button type="button" class="btn btn-secondary btn-sm" data-be="start">Начальная</button>
        <button type="button" class="btn btn-secondary btn-sm" data-be="clear">Очистить</button>
        <button type="button" class="btn btn-secondary btn-sm" data-be="reset">Сбросить</button>
      </div>
      <label class="auth-label" for="beFen">FEN</label>
      <input class="auth-input admin-mono" id="beFen" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" />
      <div class="be-status" id="beStatus"></div>
      <div class="be-row">
        <button type="button" class="btn btn-secondary" data-be="copy">Копировать FEN</button>
        <button type="button" class="btn btn-secondary" data-be="hint">Лучший ход движка</button>
      </div>
      <div class="be-hint" id="beHint"></div>
      ${S.onApply ? `<button type="button" class="btn btn-primary btn-block" data-be="apply">${esc(S.applyLabel || "Использовать позицию")}</button>` : ""}
    </div>`;
    paint();
  }

  // обновляем всё, кроме поля FEN, пока в нём печатают
  function paint(keepFen) {
    const b = $("beBoard"); if (!b) return;
    let html = "";
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const rr = S.flip ? 7 - r : r, cc = S.flip ? 7 - c : c;
      const name = FILES[cc] + (8 - rr), p = S.grid[rr][cc];
      let cls = "sq " + ((cc + (8 - rr)) % 2 === 0 ? "light" : "dark");
      if (S.sel === name) cls += " selected";
      if (S.hint && (name === S.hint.from || name === S.hint.to)) cls += " rv-best";
      html += `<div class="${cls}" data-sq="${name}">${p ? `<span class="piece ${p[0] === "w" ? "piece-white" : "piece-black"}">${pieceSvg(p[0], p[1])}</span>` : ""}</div>`;
    }
    b.innerHTML = html;
    b.classList.toggle("erasing", S.tool === "erase");
    const fen = toFen(), v = validate(fen);
    const cs = $("beCastle");
    if (cs) {
      const lbl = { K: "Белые O-O", Q: "Белые O-O-O", k: "Чёрные O-O", q: "Чёрные O-O-O" };
      const epOpts = ['<option value="">—</option>'].concat([...FILES].map((f) => `<option value="${f}"${S.ep === f ? " selected" : ""}>${f}${S.turn === "w" ? 6 : 3}</option>`)).join("");
      cs.innerHTML = ["K", "Q", "k", "q"].map((k) => { const ok = castleOk(k); return `<label class="be-chk${ok ? "" : " off"}"><input type="checkbox" data-be-castle="${k}" ${S.castle[k] && ok ? "checked" : ""} ${ok ? "" : "disabled"}/> ${lbl[k]}</label>`; }).join("")
        + `<label class="be-chk">Взятие на проходе <select data-be-ep>${epOpts}</select></label>`;
    }
    const fi = $("beFen"); if (fi && !keepFen) fi.value = fen;
    const st = $("beStatus");
    st.className = "be-status " + (v.ok ? "ok" : "err");
    st.innerHTML = v.ok ? `Позиция корректна${v.info ? " · " + v.info : ""}${v.warns.map((w) => `<br><small>${esc(w)}</small>`).join("")}` : v.errs.map(esc).join("<br>");
    document.querySelectorAll("#beOverlay [data-tool]").forEach((t) => t.classList.toggle("on", t.dataset.tool === S.tool));
    document.querySelectorAll("#beOverlay [data-be-turn]").forEach((t) => t.classList.toggle("active", t.dataset.beTurn === S.turn));
  }

  function onSquare(name) {
    const f = FILES.indexOf(name[0]), r = 8 - Number(name[1]);
    S.hint = null; const hb = $("beHint"); if (hb) hb.textContent = "";
    if (S.tool === "erase") { if (S.grid[r][f]) { snap(); S.grid[r][f] = null; } }
    else if (S.tool !== "move") {
      const p = S.tool; // например "wk"
      if (S.grid[r][f] === p) { snap(); S.grid[r][f] = null; }   // повторный тап убирает такую же фигуру
      else { snap(); S.grid[r][f] = p; }
    } else {
      if (S.sel) {
        if (S.sel === name) S.sel = null;
        else {
          const sf = FILES.indexOf(S.sel[0]), sr = 8 - Number(S.sel[1]);
          snap(); S.grid[r][f] = S.grid[sr][sf]; S.grid[sr][sf] = null; S.sel = null;
        }
      } else if (S.grid[r][f]) S.sel = name;
    }
    paint();
  }

  /* Ластик: зажали и ведём по доске — стираются все фигуры на пути.
     Весь проход отменяется одним нажатием «Отмена». */
  function startErase(e) {
    const board = $("beBoard");
    if (S.tool !== "erase" || !board || !board.contains(e.target)) return false;
    if (e.pointerType === "mouse" && e.button !== 0) return false;
    let x = e.clientX, y = e.clientY, saved = false;
    const step = board.getBoundingClientRect().width / 32;
    const eraseAt = (px, py) => {
      const sq = document.elementFromPoint(px, py)?.closest("#beBoard [data-sq]");
      if (!sq) return false;
      const r = 8 - Number(sq.dataset.sq[1]), f = FILES.indexOf(sq.dataset.sq[0]);
      if (!S.grid[r][f]) return false;
      if (!saved) { snap(); saved = true; }
      S.grid[r][f] = null;
      return true;
    };
    const clearHint = () => { S.hint = null; const h = $("beHint"); if (h) h.textContent = ""; };
    if (eraseAt(x, y)) { clearHint(); paint(); }
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      // идём по отрезку мелкими шагами, чтобы быстрый взмах не пропускал клетки
      const n = Math.max(1, Math.ceil(Math.hypot(ev.clientX - x, ev.clientY - y) / step));
      let changed = false;
      for (let i = 1; i <= n; i++) changed = eraseAt(x + (ev.clientX - x) * i / n, y + (ev.clientY - y) * i / n) || changed;
      x = ev.clientX; y = ev.clientY;
      if (changed) { clearHint(); paint(); }
    };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
    try { board.setPointerCapture(e.pointerId); } catch {}
    return true;
  }

  /* Перетаскивание: фигуру с доски можно переставить (или вынести за доску — убрать),
     фигуру из палитры — поставить на любую клетку. */
  function dragSource(e) {
    const sq = e.target.closest("#beBoard [data-sq]");
    const tool = sq ? null : e.target.closest(".be-palette [data-tool]");
    if (!(sq && sq.querySelector(".piece")) && !tool) return null;
    const name = sq && sq.dataset.sq;
    const pos = (n) => [8 - Number(n[1]), FILES.indexOf(n[0])];
    const piece = sq ? S.grid[pos(name)[0]][pos(name)[1]] : tool.dataset.tool;
    const origin = () => document.querySelector(sq ? `#beBoard [data-sq="${name}"]` : `.be-palette [data-tool="${piece}"]`);
    return {
      root: $("beOverlay"),
      keepOrigin: !sq,   // в палитре фигура остаётся на месте
      cell: () => $("beBoard").getBoundingClientRect().width / 8,
      origin,
      start() { S.sel = null; S.hint = null; const h = $("beHint"); if (h) h.textContent = ""; paint(); return origin(); },
      alive: () => !$("beOverlay").hidden,
      squareAt: (x, y) => PieceDrag.under(x, y, "#beBoard [data-sq]"),
      drop(target) {
        const to = target && target.dataset.sq;
        if (to === name) return origin();
        if (!to && !sq) return origin();   // из палитры мимо доски — ничего не делаем
        snap();
        if (sq) { const [r, f] = pos(name); S.grid[r][f] = null; }
        if (to) { const [r, f] = pos(to); S.grid[r][f] = piece; }
        paint();
        return to ? document.querySelector(`#beBoard [data-sq="${to}"]`) : null;
      },
    };
  }

  function onClick(e) {
    const sq = e.target.closest("[data-sq]"); if (sq) return onSquare(sq.dataset.sq);
    const tool = e.target.closest("[data-tool]"); if (tool) { S.tool = tool.dataset.tool; S.sel = null; return paint(true); }
    const turn = e.target.closest("[data-be-turn]"); if (turn) { snap(); S.turn = turn.dataset.beTurn; S.hint = null; return paint(); }
    const b = e.target.closest("[data-be]"); if (!b) return;
    const act = b.dataset.be;
    if (act === "close") return close();
    if (act === "flip") { S.flip = !S.flip; return paint(true); }
    if (act === "undo") { const u = S.undo.pop(); if (u) { S.grid = u.grid; S.turn = u.turn; S.castle = u.castle; S.ep = u.ep; S.sel = null; S.hint = null; } return paint(); }
    if (act === "start") { snap(); setState(parseFen(START)); return paint(); }
    if (act === "clear") { snap(); setState(parseFen(EMPTY)); return paint(); }
    if (act === "reset") { snap(); setState(parseFen(S.initial) || parseFen(START)); return paint(); }
    if (act === "copy") return copyFen();
    if (act === "hint") return askHint();
    if (act === "apply") {
      const v = validate(toFen());
      if (!v.ok) { if (typeof showToast === "function") showToast("Сначала исправьте позицию"); return; }
      const fn = S.onApply; close(); if (fn) fn(toFen());
    }
  }

  function onInput(e) {
    const t = e.target;
    if (t.id === "beFen") { const p = parseFen(t.value); if (p) { snap(); setState(p); paint(true); } return; }
    if (t.dataset.beCastle) { S.castle[t.dataset.beCastle] = t.checked ? 1 : 0; return paint(); }
    if (t.dataset.beEp !== undefined) { S.ep = t.value; return paint(); }
  }

  async function copyFen() {
    const fen = toFen();
    try { await navigator.clipboard.writeText(fen); if (typeof showToast === "function") showToast("FEN скопирован"); }
    catch { const i = $("beFen"); if (i) { i.focus(); i.select(); } if (typeof showToast === "function") showToast("Выделено — скопируйте вручную"); }
  }

  function stopHint() { S.hintTok++; if (S.worker) { try { S.worker.terminate(); } catch {} S.worker = null; } }
  function askHint() {
    const fen = toFen(), v = validate(fen), box = $("beHint");
    if (!v.ok) { box.textContent = "Сначала исправьте позицию"; return; }
    if (v.info === "Мат" || v.info === "Пат") { box.textContent = "В позиции нет ходов"; return; }
    stopHint(); const tok = S.hintTok;
    box.textContent = "Считаю…";
    let w; try { w = new Worker("analyze-worker.js"); } catch { box.textContent = "Движок недоступен"; return; }
    S.worker = w;
    w.onmessage = (ev) => {
      if (tok !== S.hintTok) return;
      const d = ev.data || {};
      stopHint();
      if (d.error || !d.best) { box.textContent = "Не удалось найти ход"; return; }
      let san = d.best.from + d.best.to;
      try { const g = new Chess(fen); const m = g.move({ from: d.best.from, to: d.best.to, promotion: d.best.promotion || "q" }); if (m) san = m.san; } catch {}
      const sc = d.score == null ? null : (S.turn === "w" ? d.score : -d.score) / 100; // с точки зрения белых
      S.hint = d.best; paint(true);
      box.innerHTML = `Лучший ход: <b>${esc(san)}</b>${sc == null ? "" : ` · оценка ${sc > 0 ? "+" : ""}${sc.toFixed(1)} (за белых)`}<br><small>Оценка приблизительная.</small>`;
    };
    w.onerror = () => { if (tok === S.hintTok) { box.textContent = "Не удалось посчитать"; stopHint(); } };
    w.postMessage({ id: 1, moves: [], fen, timeMs: 1200 });
  }

  function close() {
    stopHint();
    const el = $("beOverlay"); if (el) el.hidden = true;
    document.body.classList.remove("rv-open");
  }

  function open(opts) {
    opts = opts || {};
    const p = parseFen(opts.fen) || parseFen(START);
    S.initial = opts.fen && parseFen(opts.fen) ? String(opts.fen) : START;
    S.undo = []; S.tool = "move"; S.flip = false;
    S.onApply = typeof opts.onApply === "function" ? opts.onApply : null;
    S.applyLabel = opts.applyLabel || "";
    setState(p);
    const el = ensure(); el.hidden = false; document.body.classList.add("rv-open");
    render();
  }

  window.BoardEditor = { open, close,
    // для тестов: загрузить FEN и вернуть то, что получится на выходе
    _test: { roundtrip(fen) { const p = parseFen(fen); if (!p) return null; setState(p); return toFen(); }, validate() { return validate(toFen()); } } };
  document.addEventListener("DOMContentLoaded", () => {
    const b = document.getElementById("btnBoardEditor"); if (b) b.addEventListener("click", () => open());
    const a = document.getElementById("adminOpenEditor");
    if (a) a.addEventListener("click", () => {
      const inp = document.getElementById("adminFen");
      open({ fen: inp && inp.value.trim() ? inp.value : START, applyLabel: "Использовать в задаче", onApply: (fen) => { if (inp) { inp.value = fen; inp.dispatchEvent(new Event("input", { bubbles: true })); } } });
    });
  });
})();
