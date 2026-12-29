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
  let suppressRoot = null;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const $board = () => document.getElementById("board");
  const under = (x, y, sel) => {
    const el = document.elementFromPoint(x, y);
    return el && el.closest ? el.closest(sel) : null;
  };
  function centerOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  }

  /* ---------- источник: доска партии ----------
     Источник описывает, что тащим и что делать при отпускании:
       root            элемент, внутри которого после перетаскивания гасим «click»
       start()         начало; вернуть элемент, откуда взяли фигуру
       origin()        тот же элемент сейчас (доску могли перерисовать)
       alive()         можно ли продолжать
       squareAt(x, y)  клетка под указателем
       drop(sq)        отпустили; вернуть элемент, на который опустить фигуру (null — просто убрать) */
  function gameSource(e) {
    const sq = e.target.closest && e.target.closest("#board .sq");
    if (!sq || !sq.querySelector(".piece")) return null;
    const movable = () => typeof canMoveNow === "function" && (canMoveNow() || canPremoveNow());
    if (!movable() || !isMyPiece(game.get(sq.dataset.square))) return null;

    const square = sq.dataset.square;
    const origin = () => $board().querySelector('.sq[data-square="' + square + '"]');
    return {
      root: $board(),
      origin,
      start() {
        // Выбираем фигуру и рисуем подсказки ходов (как при обычном нажатии).
        selectedSquare = square;
        legalTargets = movesForSelection(square);
        renderBoard();
        return origin();
      },
      alive: movable,
      squareAt: (x, y) => under(x, y, "#board .sq"),
      drop(sqEl) {
        const to = sqEl ? sqEl.dataset.square : null;
        if (to && to !== square && legalTargets.some((t) => t.to === to)) {
          onSquareClick(to);   // выполнит ход так же, как нажатие по клетке
          // ход перерисовал доску: старая клетка уже удалена, берём новую
          return $board().querySelector('.sq[data-square="' + to + '"]');
        }
        return origin();       // фигура вернётся на место, выбор и подсказки остаются
      },
    };
  }

  /* ---------- старт ---------- */
  function begin(e, source) {
    if (drag || pending) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!source) return;

    pending = { id: e.pointerId, source, x0: e.clientX, y0: e.clientY, type: e.pointerType };
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerCancel);
  }

  function startDrag(e) {
    const source = pending.source;
    const type = pending.type;
    pending = null;

    const origEl = source.start();
    const origPiece = origEl && origEl.querySelector(".piece");
    if (!origPiece) return cancelAll();

    const origC = centerOf(origEl);
    const cell = source.cell ? source.cell() : origC.w;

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

    // сразу ставим на место, иначе до первого кадра фигура оказывается в углу экрана
    ghost.style.transform = "translate(" + (origC.x - cell / 2) + "px," + (origC.y - cell / 2) + "px)";
    document.body.append(halo, ghost);
    document.body.classList.add("is-dragging");
    try { source.root.setPointerCapture(e.pointerId); } catch (_) {}

    drag = {
      id: e.pointerId, source, ghost, halo, cell, hs,
      lift: type === "mouse" ? cell * 0.35 : cell * 1.0,   // на пальце фигуру видно над ним
      px: e.clientX, py: e.clientY,                         // где указатель
      x: origC.x, y: origC.y,                               // где фигура сейчас (плавно догоняет)
      scale: 1, angle: 0, vx: 0,
      settle: null, last: performance.now(), raf: 0,
    };
    if (!source.keepOrigin) origPiece.classList.add("drag-origin");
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
    if (!d.settle) {
      const o = d.source.origin(), op = o && o.querySelector(".piece");
      if (!op || !d.source.alive()) return cancelAll();
      if (!d.source.keepOrigin) op.classList.add("drag-origin");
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
      const sqEl = d.source.squareAt(d.px, d.py);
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
    suppressRoot = drag.source.root;

    const ref = drag;
    detach();
    const finalEl = ref.source.drop(ref.source.squareAt(e.clientX, e.clientY));
    const c = finalEl ? centerOf(finalEl) : null;
    ref.halo.classList.remove("on");
    if (!c) return finish(ref);
    ref.settle = { x: c.x, y: c.y };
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
    document.querySelectorAll(".piece.drag-origin").forEach((p) => p.classList.remove("drag-origin"));
  }

  function cancelAll() {
    detach(); pending = null;
    if (drag) finish(drag);
    document.body.classList.remove("is-dragging");
  }

  // После перетаскивания браузер шлёт «click» — гасим, чтобы не сбить выбор.
  document.addEventListener("click", (e) => {
    if (performance.now() < suppressClickUntil && suppressRoot && suppressRoot.contains(e.target)) {
      e.stopPropagation(); e.preventDefault();
    }
  }, true);

  // Редактор доски подключает свои источники через этот вызов.
  window.PieceDrag = { begin, under };

  document.addEventListener("DOMContentLoaded", () => {
    const board = $board();
    if (!board) return;
    board.addEventListener("pointerdown", (e) => begin(e, gameSource(e)));
    board.addEventListener("contextmenu", (e) => { if (drag || pending) e.preventDefault(); });
  });
})();
