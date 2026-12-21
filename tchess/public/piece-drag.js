/* ============================================================
   ПЕРЕТАСКИВАНИЕ ФИГУР
   Зажали свою фигуру и потянули — она «поднимается» над пальцем,
   увеличивается и наклоняется (отстаёт от движения, как в живую).
   Под пальцем подсвечивается клетка тёмным кругом. Отпустили на
   разрешённой клетке — ход выполнен; на другой — фигура возвращается.
   Обычные нажатия «выбрал — нажал на клетку» работают как раньше.
   Вся логика ходов остаётся в app.js (onSquareClick / executeMove).
   ============================================================ */
(function () {
  "use strict";
  const MOVE_THRESHOLD = 6;     // px: меньше — считаем нажатием, а не перетаскиванием
  const LIFT_SCALE = 1.8;       // во сколько раз фигура увеличивается в руке
  const MAX_TILT = 18;          // максимальный наклон, градусы
  const TILT_PER_PX_S = 0.012;  // градусов наклона на 1 px/с горизонтальной скорости

  let pending = null;           // нажали на фигуру, но ещё не потянули
  let drag = null;              // активное перетаскивание
  let suppressClickUntil = 0;

  const $board = () => document.getElementById("board");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function squareEl(name) {
    return $board().querySelector('.sq[data-square="' + name + '"]');
  }
  function centerOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  }

  /* ---------- старт ---------- */
  function onPointerDown(e) {
    if (drag || pending) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const sq = e.target.closest && e.target.closest(".sq");
    if (!sq || !sq.querySelector(".piece")) return;
    if (typeof canMoveNow !== "function" || !(canMoveNow() || canPremoveNow())) return;
    if (!isMyPiece(game.get(sq.dataset.square))) return;

    pending = { id: e.pointerId, square: sq.dataset.square, x0: e.clientX, y0: e.clientY, type: e.pointerType };
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerCancel);
  }

  function startDrag(e) {
    const square = pending.square;
    const type = pending.type;
    pending = null;

    // Выбираем фигуру и рисуем подсказки ходов (как при обычном нажатии).
    selectedSquare = square;
    legalTargets = movesForSelection(square);
    renderBoard();

    const origSq = squareEl(square);
    const origPiece = origSq && origSq.querySelector(".piece");
    if (!origPiece) return cancelAll();

    const origC = centerOf(origSq);
    const cell = origC.w;

    const ghost = document.createElement("div");
    ghost.className = "drag-ghost";
    ghost.style.width = cell + "px";
    ghost.style.height = cell + "px";
    const gp = origPiece.cloneNode(true);
    gp.classList.remove("drag-origin");
    ghost.appendChild(gp);

    const halo = document.createElement("div");
    halo.className = "drag-halo";
    const hs = cell * 1.9;
    halo.style.width = halo.style.height = hs + "px";

    document.body.append(halo, ghost);
    document.body.classList.add("is-dragging");
    try { $board().setPointerCapture(e.pointerId); } catch (_) {}

    drag = {
      id: e.pointerId, square, ghost, halo, cell, hs,
      lift: type === "mouse" ? cell * 0.35 : cell * 1.0,   // на пальце фигуру видно над ним
      px: e.clientX, py: e.clientY,                         // где указатель
      x: origC.x, y: origC.y,                               // где фигура сейчас (плавно догоняет)
      scale: 1, angle: 0, vx: 0,
      settle: null, last: performance.now(), raf: 0,
    };
    origPiece.classList.add("drag-origin");
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (_) {} }
    drag.raf = requestAnimationFrame(tick);
  }

  /* ---------- кадр анимации ---------- */
  function tick(now) {
    if (!drag) return;
    const d = drag;
    const dt = Math.min(0.05, Math.max(0.001, (now - d.last) / 1000));
    d.last = now;

    // Если доску перерисовали (пришёл ход соперника и т.п.) — отменяем и не мешаем.
    const op = squareEl(d.square) && squareEl(d.square).querySelector(".piece");
    if (!d.settle) {
      if (!op || typeof canMoveNow !== "function" || !(canMoveNow() || canPremoveNow())) return cancelAll();
      op.classList.add("drag-origin");
    }

    let tx, ty, ts, ta;
    if (d.settle) {            // фигура опускается на клетку
      tx = d.settle.x; ty = d.settle.y; ts = 1; ta = 0;
    } else {
      tx = d.px; ty = d.py - d.lift; ts = LIFT_SCALE; ta = null;
    }

    const kPos = 1 - Math.exp(-dt * (d.settle ? 26 : 24));
    const nx = d.x + (tx - d.x) * kPos;
    const ny = d.y + (ty - d.y) * kPos;
    const vx = (nx - d.x) / dt;                     // px/с
    d.vx += (vx - d.vx) * (1 - Math.exp(-dt * 14)); // сглаженная скорость
    d.x = nx; d.y = ny;

    d.scale += (ts - d.scale) * (1 - Math.exp(-dt * 20));

    // Наклон: фигура «отстаёт» — при движении вправо верх уходит влево, и наоборот.
    if (ta === null) ta = clamp(-d.vx * TILT_PER_PX_S, -MAX_TILT, MAX_TILT);
    d.angle += (ta - d.angle) * (1 - Math.exp(-dt * 16));

    d.ghost.style.transform =
      "translate(" + (d.x - d.cell / 2) + "px," + (d.y - d.cell / 2) + "px) rotate(" + d.angle.toFixed(2) + "deg) scale(" + d.scale.toFixed(3) + ")";

    // Круг под пальцем — на центре клетки, над которой находится указатель.
    if (!d.settle) {
      const under = document.elementFromPoint(d.px, d.py);
      const sqEl = under && under.closest ? under.closest("#board .sq") : null;
      if (sqEl) {
        const c = centerOf(sqEl);
        d.halo.style.transform = "translate(" + (c.x - d.hs / 2) + "px," + (c.y - d.hs / 2) + "px)";
        d.halo.classList.add("on");
      } else d.halo.classList.remove("on");
    }

    d.raf = requestAnimationFrame(tick);
  }

  /* ---------- события ---------- */
  function onPointerMove(e) {
    if (pending && e.pointerId === pending.id) {
      if (Math.hypot(e.clientX - pending.x0, e.clientY - pending.y0) > MOVE_THRESHOLD) startDrag(e);
      return;
    }
    if (drag && e.pointerId === drag.id && !drag.settle) {
      drag.px = e.clientX; drag.py = e.clientY;
      if (e.cancelable) e.preventDefault();
    }
  }

  function onPointerUp(e) {
    if (pending && e.pointerId === pending.id) { detach(); pending = null; return; } // обычное нажатие
    if (!drag || e.pointerId !== drag.id) return;
    drag.px = e.clientX; drag.py = e.clientY;
    suppressClickUntil = performance.now() + 400;

    const under = document.elementFromPoint(e.clientX, e.clientY);
    const sqEl = under && under.closest ? under.closest("#board .sq") : null;
    const to = sqEl ? sqEl.dataset.square : null;
    const legal = to && to !== drag.square && legalTargets.some((t) => t.to === to);

    const finalSq = legal ? sqEl : squareEl(drag.square);
    const c = finalSq ? centerOf(finalSq) : { x: drag.x, y: drag.y };
    drag.settle = { x: c.x, y: c.y };
    drag.halo.classList.remove("on");
    const ref = drag;
    detach();

    if (legal) onSquareClick(to);   // выполнит ход так же, как нажатие по клетке
    // иначе фигура вернётся на место, выбор и подсказки остаются

    setTimeout(() => finish(ref), 170);
  }

  function onPointerCancel(e) {
    if (pending && e.pointerId === pending.id) { detach(); pending = null; return; }
    if (drag && e.pointerId === drag.id) cancelAll();
  }

  function detach() {
    document.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("pointerup", onPointerUp);
    document.removeEventListener("pointercancel", onPointerCancel);
  }

  function finish(d) {
    cancelAnimationFrame(d.raf);
    d.ghost.remove(); d.halo.remove();
    if (drag === d) drag = null;
    document.body.classList.remove("is-dragging");
    const op = $board() && $board().querySelector(".piece.drag-origin");
    if (op) op.classList.remove("drag-origin");
  }

  function cancelAll() {
    detach(); pending = null;
    if (drag) finish(drag);
    document.body.classList.remove("is-dragging");
  }

  document.addEventListener("DOMContentLoaded", () => {
    const board = $board();
    if (!board) return;
    board.addEventListener("pointerdown", onPointerDown);
    // После перетаскивания браузер шлёт «click» — гасим, чтобы не сбить выбор.
    board.addEventListener("click", (e) => {
      if (performance.now() < suppressClickUntil) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    board.addEventListener("contextmenu", (e) => { if (drag || pending) e.preventDefault(); });
  });
})();
