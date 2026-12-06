/* ============================================================
   ФИГУРЫ И ДОСКИ: векторные фигуры (SVG) вместо текстовых символов,
   несколько наборов фигур и цветовых тем доски. Выбор хранится на устройстве.
   Подключается в <head>: применяет сохранённый выбор до отрисовки страницы.
   pieceSvg("w"|"b", "p|n|b|r|q|k") → строка <svg> для вставки в клетку.
   ============================================================ */
(function () {
  "use strict";
  const SHAPES = {"p":[["b","M17.2 24 C17.2 28.2 15 31.2 13.6 34 L31.4 34 C30 31.2 27.8 28.2 27.8 24 Z"],["b","M12.3 34 L32.7 34 Q34.5 34 34.5 35.8 L34.5 37 Q34.5 38.8 32.7 38.8 L12.3 38.8 Q10.5 38.8 10.5 37 L10.5 35.8 Q10.5 34 12.3 34 Z"],["b","M16.8 21.2 L28.2 21.2 Q30 21.2 30 23 L30 23 Q30 24.8 28.2 24.8 L16.8 24.8 Q15 24.8 15 23 L15 23 Q15 21.2 16.8 21.2 Z"],["b","M17.1 14.6 C17.1 11.62 19.52 9.2 22.5 9.2 C25.48 9.2 27.9 11.62 27.9 14.6 C27.9 17.58 25.48 20 22.5 20 C19.52 20 17.1 17.58 17.1 14.6 Z"],["d","M19.4 12.8 C20 11.6 21.2 11 22.4 11"]],"r":[["b","M16 34 L17.1 20 L27.9 20 L29 34 Z"],["b","M12.3 34 L32.7 34 Q34.5 34 34.5 35.8 L34.5 37 Q34.5 38.8 32.7 38.8 L12.3 38.8 Q10.5 38.8 10.5 37 L10.5 35.8 Q10.5 34 12.3 34 Z"],["b","M13.6 20.4 L13.6 10.2 L18.2 10.2 L18.2 13.2 L20.9 13.2 L20.9 10.2 L24.1 10.2 L24.1 13.2 L26.8 13.2 L26.8 10.2 L31.4 10.2 L31.4 20.4 Z"],["d","M14.4 17 L30.6 17"],["d","M18 24.5 L27 24.5"]],"b":[["b","M18.6 28 C18.2 31 16 32.6 14.2 34 L30.8 34 C29 32.6 26.8 31 26.4 28 Z"],["b","M12.3 34 L32.7 34 Q34.5 34 34.5 35.8 L34.5 37 Q34.5 38.8 32.7 38.8 L12.3 38.8 Q10.5 38.8 10.5 37 L10.5 35.8 Q10.5 34 12.3 34 Z"],["b","M20.3 7.2 C20.3 5.98 21.28 5 22.5 5 C23.72 5 24.7 5.98 24.7 7.2 C24.7 8.42 23.72 9.4 22.5 9.4 C21.28 9.4 20.3 8.42 20.3 7.2 Z"],["b","M22.5 9.2 C27.4 12.8 29.8 16.6 29.8 20.2 C29.8 22.8 28 24.2 26.2 25.2 L18.8 25.2 C17 24.2 15.2 22.8 15.2 20.2 C15.2 16.6 17.6 12.8 22.5 9.2 Z"],["b","M17.2 25 L28.8 25 Q30.4 25 30.4 26.6 L30.4 26.6 Q30.4 28.2 28.8 28.2 L17.2 28.2 Q15.6 28.2 15.6 26.6 L15.6 26.6 Q15.6 25 17.2 25 Z"],["d","M21.2 14 L25.4 18.4"],["d","M23.4 12.2 L27.2 16"]],"n":[["b","M12.3 34 L32.7 34 Q34.5 34 34.5 35.8 L34.5 37 Q34.5 38.8 32.7 38.8 L12.3 38.8 Q10.5 38.8 10.5 37 L10.5 35.8 Q10.5 34 12.3 34 Z"],["b","M13.2 34 C13.2 30.4 14.6 27.8 17.4 25.2 C15.8 25.6 13.8 26.8 12.4 28.4 L10.4 27 C9.4 25.4 10 23.4 11.6 21.4 C13.2 19.4 14.8 17.6 15.4 15.2 L15 9.6 L18.4 12 C20 10.6 22.4 9.8 24.8 10.2 C31.4 11.4 34.8 17.6 34.2 25 C34 28.6 33.6 31.6 33.2 34 Z"],["d","M23.4 12.6 C27.8 14.2 30.4 18.2 30.6 24.2"],["d","M20.4 15.4 C23.8 17 25.8 19.6 26.2 23.8"],["e","M15.8 17.6 C15.8 16.99 16.29 16.5 16.9 16.5 C17.51 16.5 18 16.99 18 17.6 C18 18.21 17.51 18.7 16.9 18.7 C16.29 18.7 15.8 18.21 15.8 17.6 Z"],["e","M10.8 24.4 C10.8 24.01 11.11 23.7 11.5 23.7 C11.89 23.7 12.2 24.01 12.2 24.4 C12.2 24.79 11.89 25.1 11.5 25.1 C11.11 25.1 10.8 24.79 10.8 24.4 Z"]],"q":[["b","M12.3 34 L32.7 34 Q34.5 34 34.5 35.8 L34.5 37 Q34.5 38.8 32.7 38.8 L12.3 38.8 Q10.5 38.8 10.5 37 L10.5 35.8 Q10.5 34 12.3 34 Z"],["b","M14.4 30 L30.6 30 Q32.4 30 32.4 31.8 L32.4 32.6 Q32.4 34.4 30.6 34.4 L14.4 34.4 Q12.6 34.4 12.6 32.6 L12.6 31.8 Q12.6 30 14.4 30 Z"],["b","M11.4 14 L14.8 24.2 L16.8 13.6 L19.9 24.2 L22.5 12 L25.1 24.2 L28.2 13.6 L30.2 24.2 L33.6 14 L32.4 30 L12.6 30 Z"],["b","M9.3 12.4 C9.3 11.35 10.15 10.5 11.2 10.5 C12.25 10.5 13.1 11.35 13.1 12.4 C13.1 13.45 12.25 14.3 11.2 14.3 C10.15 14.3 9.3 13.45 9.3 12.4 Z"],["b","M14.9 11.4 C14.9 10.35 15.75 9.5 16.8 9.5 C17.85 9.5 18.7 10.35 18.7 11.4 C18.7 12.45 17.85 13.3 16.8 13.3 C15.75 13.3 14.9 12.45 14.9 11.4 Z"],["b","M20.4 9.8 C20.4 8.64 21.34 7.7 22.5 7.7 C23.66 7.7 24.6 8.64 24.6 9.8 C24.6 10.96 23.66 11.9 22.5 11.9 C21.34 11.9 20.4 10.96 20.4 9.8 Z"],["b","M26.3 11.4 C26.3 10.35 27.15 9.5 28.2 9.5 C29.25 9.5 30.1 10.35 30.1 11.4 C30.1 12.45 29.25 13.3 28.2 13.3 C27.15 13.3 26.3 12.45 26.3 11.4 Z"],["b","M31.9 12.4 C31.9 11.35 32.75 10.5 33.8 10.5 C34.85 10.5 35.7 11.35 35.7 12.4 C35.7 13.45 34.85 14.3 33.8 14.3 C32.75 14.3 31.9 13.45 31.9 12.4 Z"],["d","M13.6 27.2 L31.4 27.2"]],"k":[["b","M16.4 30.6 L14.2 34 L30.8 34 L28.6 30.6 Z"],["b","M12.3 34 L32.7 34 Q34.5 34 34.5 35.8 L34.5 37 Q34.5 38.8 32.7 38.8 L12.3 38.8 Q10.5 38.8 10.5 37 L10.5 35.8 Q10.5 34 12.3 34 Z"],["b","M22.5 12.4 C28.5 12.4 33.8 15.4 34 20.4 C34.2 24 31.6 26.2 30.4 27.6 L14.6 27.6 C13.4 26.2 10.8 24 11 20.4 C11.2 15.4 16.5 12.4 22.5 12.4 Z"],["b","M14.7 27.4 L30.3 27.4 Q32 27.4 32 29.1 L32 29.3 Q32 31 30.3 31 L14.7 31 Q13 31 13 29.3 L13 29.1 Q13 27.4 14.7 27.4 Z"],["b","M21 3.2 L24 3.2 L24 5.6 L26.8 5.6 L26.8 8.6 L24 8.6 L24 12.8 L21 12.8 L21 8.6 L18.2 8.6 L18.2 5.6 L21 5.6 Z"],["d","M15.4 20.6 C18 23.6 27 23.6 29.6 20.6"]]};

  /* Фигура = слои: b — корпус (заливка + обводка), d — линия-деталь, e — точка-деталь.
     Цвета задаёт CSS через переменные --pw-* (белые) и --pb-* (чёрные). */
  const cache = {};
  function pieceSvg(color, type) {
    const key = color + type;
    if (cache[key]) return cache[key];
    const layers = SHAPES[type] || SHAPES.p;
    const body = layers.map(function (l) { return '<path class="' + l[0] + '" d="' + l[1] + '"/>'; }).join("");
    return (cache[key] = '<svg class="pcs" viewBox="0 0 45 45" aria-hidden="true" focusable="false">' + body + "</svg>");
  }
  /* Готовая обёртка-фигура (для иконок вне доски). */
  function pieceHtml(color, type) {
    return '<span class="piece ' + (color === "w" ? "piece-white" : "piece-black") + '">' + pieceSvg(color, type) + "</span>";
  }

  /* ---------- наборы фигур ---------- */
  const PIECE_SETS = [
    { id: "classic",  name: "Классика", v: { "--pw-f": "#FBF7EC", "--pw-s": "#2B2118", "--pw-d": "#7A6A52", "--pb-f": "#4A3F35", "--pb-s": "#120D09", "--pb-d": "#D9CDB8", "--p-sw": "1.5" } },
    { id: "graphite", name: "Графит",   v: { "--pw-f": "#F3F4F7", "--pw-s": "#454C5A", "--pw-d": "#8A93A3", "--pb-f": "#3B414D", "--pb-s": "#14171D", "--pb-d": "#C3C9D4", "--p-sw": "1.5" } },
    { id: "flat",     name: "Плоские",  v: { "--pw-f": "#FFFDF6", "--pw-s": "#8A8068", "--pw-d": "#BDB29A", "--pb-f": "#2E333B", "--pb-s": "#14171C", "--pb-d": "#6A7280", "--p-sw": "1.1" } },
    { id: "gold",     name: "Золото",   v: { "--pw-f": "#F2D679", "--pw-s": "#6B4D0F", "--pw-d": "#8A6A1A", "--pb-f": "#2A2320", "--pb-s": "#C9A24B", "--pb-d": "#C9A24B", "--p-sw": "1.5" } },
    { id: "neon",     name: "Неон",     v: { "--pw-f": "#E6FBFF", "--pw-s": "#1FB6DC", "--pw-d": "#7FD8EE", "--pb-f": "#1A1030", "--pb-s": "#E655D2", "--pb-d": "#F08EE2", "--p-sw": "1.6",
                                          "--p-fw": "drop-shadow(0 0 3px rgba(31,182,220,.85))", "--p-fb": "drop-shadow(0 0 3px rgba(230,85,210,.85))" } },
  ];

  /* ---------- темы доски ---------- */
  const BOARDS = [
    { id: "classic",  name: "Классика", light: "#E7DCC3", dark: "#8C6A46", edge: "#C9A24B" },
    { id: "forest",   name: "Лесная",   light: "#EEEED2", dark: "#769656", edge: "#5C7A40" },
    { id: "ocean",    name: "Океан",    light: "#DEE3E6", dark: "#6F93AD", edge: "#587C96" },
    { id: "teal",     name: "Бирюза",   light: "#F0E9D6", dark: "#4F9A94", edge: "#3B7F79" },
    { id: "graphite", name: "Графит",   light: "#D9D9D9", dark: "#6B7280", edge: "#4B5563" },
    { id: "violet",   name: "Фиалка",   light: "#E9E0F3", dark: "#8B6FB0", edge: "#6F55A0" },
    { id: "rose",     name: "Роза",     light: "#F3E1E1", dark: "#C98089", edge: "#A9606B" },
  ];

  const KEY_P = "tchess_pieces", KEY_B = "tchess_board";
  const byId = (list, id) => list.find((x) => x.id === id);
  function load(key, list) {
    try { const v = localStorage.getItem(key); if (v && byId(list, v)) return v; } catch (e) {}
    return list[0].id;
  }
  let curP = load(KEY_P, PIECE_SETS), curB = load(KEY_B, BOARDS);

  function applyPieces(id, persist) {
    const set = byId(PIECE_SETS, id) || PIECE_SETS[0];
    const st = document.documentElement.style;
    ["--p-fw", "--p-fb"].forEach(function (k) { st.removeProperty(k); });
    Object.keys(set.v).forEach(function (k) { st.setProperty(k, set.v[k]); });
    document.documentElement.setAttribute("data-pieces", set.id);
    curP = set.id;
    if (persist) { try { localStorage.setItem(KEY_P, set.id); } catch (e) {} }
  }
  function applyBoard(id, persist) {
    const b = byId(BOARDS, id) || BOARDS[0];
    const st = document.documentElement.style;
    st.setProperty("--sq-light", b.light);
    st.setProperty("--sq-dark", b.dark);
    st.setProperty("--board-edge", b.edge);
    document.documentElement.setAttribute("data-board", b.id);
    curB = b.id;
    if (persist) { try { localStorage.setItem(KEY_B, b.id); } catch (e) {} }
  }
  applyPieces(curP, false);
  applyBoard(curB, false);

  /* ---------- экран выбора (профиль → Тема оформления) ---------- */
  function varsStyle(v) { return Object.keys(v).map(function (k) { return k + ":" + v[k]; }).join(";"); }

  function renderPickers() {
    const pBox = document.getElementById("pickPieces");
    const bBox = document.getElementById("pickBoards");
    if (pBox) {
      pBox.innerHTML = PIECE_SETS.map(function (s) {
        return '<button type="button" class="ap-opt' + (s.id === curP ? " active" : "") + '" role="radio" aria-checked="' + (s.id === curP) +
          '" data-piece-set="' + s.id + '" style="' + varsStyle(s.v) + '">' +
          '<span class="ap-prev"><span class="ap-sq l">' + pieceHtml("w", "n") + '</span><span class="ap-sq d">' + pieceHtml("b", "n") + "</span></span>" +
          '<span class="ap-name">' + s.name + "</span></button>";
      }).join("");
    }
    if (bBox) {
      bBox.innerHTML = BOARDS.map(function (b) {
        return '<button type="button" class="ap-opt' + (b.id === curB ? " active" : "") + '" role="radio" aria-checked="' + (b.id === curB) +
          '" data-board-theme="' + b.id + '" style="--sq-light:' + b.light + ";--sq-dark:" + b.dark + ";--board-edge:" + b.edge + '">' +
          '<span class="ap-board"><i class="l"></i><i class="d"></i><i class="d"></i><i class="l"></i></span>' +
          '<span class="ap-name">' + b.name + "</span></button>";
      }).join("");
    }
    // превью наборов фигур показываем на текущей доске
  }

  function hydrateIcons(root) {
    (root || document).querySelectorAll("[data-pc]").forEach(function (el) {
      const c = el.getAttribute("data-pc");
      el.classList.add("piece", c[0] === "w" ? "piece-white" : "piece-black");
      el.innerHTML = pieceSvg(c[0], c[1]);
      el.removeAttribute("data-pc");
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    renderPickers();
    hydrateIcons();
    const root = document.getElementById("page-profile");
    if (!root) return;
    root.addEventListener("click", function (e) {
      const p = e.target.closest("[data-piece-set]");
      const b = e.target.closest("[data-board-theme]");
      if (p) { applyPieces(p.dataset.pieceSet, true); renderPickers(); }
      else if (b) { applyBoard(b.dataset.boardTheme, true); renderPickers(); }
    });
  });

  window.pieceSvg = pieceSvg;
  window.pieceHtml = pieceHtml;
  window.TAppearance = { PIECE_SETS: PIECE_SETS, BOARDS: BOARDS, applyPieces: applyPieces, applyBoard: applyBoard };
})();
