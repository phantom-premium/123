/* ============================================================
   ИКОНКИ — единый набор линейных SVG вместо смайликов.
   ico("trophy")            → строка <svg class="ic">…</svg> (размер = font-size, цвет = currentColor)
   <i data-ico="trophy">    → в разметке заменяется на иконку при загрузке страницы
   ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else { const m = factory(); root.TIcons = m; root.ico = m.ico; }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const P = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M17 14c2.6 0 4.5 2 4.5 5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
    userplus: '<circle cx="10" cy="8" r="4"/><path d="M2.5 21c0-4.1 3.4-7.5 7.5-7.5"/><path d="M18 14v6M15 17h6"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H4v1.5A3.5 3.5 0 0 0 8 11M16 6h4v1.5A3.5 3.5 0 0 1 16 11"/><path d="M12 13v4M8 21h8M9.5 17h5"/>',
    pawn: '<circle cx="12" cy="7" r="3"/><path d="M10 11h4l1.5 6h-7z"/><path d="M6.5 21h11M8 17h8"/>',
    repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z"/>',
    crown: '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z"/>',
    medal: '<circle cx="12" cy="15" r="5.5"/><path d="M8.7 10.6L6.5 3h4L12 6M15.3 10.6L17.5 3h-4L12 6"/>',
    flame: '<path d="M12 22c4 0 7-2.8 7-7 0-3-1.8-5-3.5-7-.4 1.7-1.3 2.7-2.5 3 .3-3-.8-6-3.5-8.5C9.5 7 5 9.5 5 15c0 4.2 3 7 7 7z"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>',
    trending: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    rocket: '<path d="M5 15c-1.5 1.2-2 4-2 6 2 0 4.8-.5 6-2"/><path d="M12 15l-3-3c1-4 4-8 11-9 0 7-4 11-8 12z"/><circle cx="15.5" cy="8.5" r="1.3"/>',
    puzzle: '<path d="M4 8h4V6a2 2 0 1 1 4 0v2h4v4h-2a2 2 0 1 0 0 4h2v4H4V8z"/>',
    brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 4 3 3 0 0 0 1 5 3 3 0 0 0 4 3V4z"/><path d="M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 4 3 3 0 0 1-1 5 3 3 0 0 1-4 3V4z"/>',
    sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9 2.5h6"/>',
    landmark: '<path d="M3 9l9-6 9 6H3z"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V5M9 13v1.5M15 13v1.5M9 17.5h6"/><circle cx="12" cy="4" r="1"/>',
    snowflake: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2.5L15 4M9 20l3-2.5 3 2.5"/>',
    mountain: '<path d="M3 20l6.5-11 3.5 6 2-3L21 20H3z"/>',
    swords: '<path d="M5 3l8 8M3 5l3 3M19 3l-8 8M21 5l-3 3"/><path d="M9.5 13.5L5 18l-2 2 1 1 2-2 4.5-4.5M14.5 13.5L19 18l2 2-1 1-2-2-4.5-4.5"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2.2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    cap: '<path d="M2 9l10-5 10 5-10 5L2 9z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    // темы задач
    fork: '<path d="M12 21v-8M12 13L6 7M12 13l6-6"/><circle cx="6" cy="5.5" r="1.8"/><circle cx="18" cy="5.5" r="1.8"/>',
    pin: '<path d="M12 21v-6"/><path d="M8 15h8l-1-6 2-3H7l2 3-1 6z"/>',
    skewer: '<path d="M3 12h16M15 8l4 4-4 4"/><circle cx="7" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    split: '<path d="M4 12h8l6-6M12 12l6 6"/>',
    arrowup: '<path d="M12 20V5M6 11l6-6 6 6"/>',
    backrank: '<path d="M3 20h18M5 20v-6h14v6M8 14V9h8v5"/>',
    grid: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
    // интерфейс: управление, реакции
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevL: '<path d="M15 5l-7 7 7 7"/>',
    chevR: '<path d="M9 5l7 7-7 7"/>',
    skipL: '<path d="M7 5v14"/><path d="M19 5l-8 7 8 7z"/>',
    skipR: '<path d="M17 5v14"/><path d="M5 5l8 7-8 7z"/>',
    play: '<path d="M7 4.5v15l12-7.5-12-7.5z"/>',
    pause: '<path d="M8.5 5v14M15.5 5v14"/>',
    flip: '<path d="M8 4v14M4 14l4 4 4-4"/><path d="M16 20V6M12 10l4-4 4 4"/>',
    share: '<circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="18" cy="18" r="2.4"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    thumb: '<path d="M7 11v9H4v-9h3z"/><path d="M7 11l4-7c1.7 0 2.6 1.2 2.3 2.8L12.8 9H19a2 2 0 0 1 2 2.3l-1.2 6.5A2.5 2.5 0 0 1 17.3 20H7"/>',
    laugh: '<circle cx="12" cy="12" r="9"/><path d="M8 13.5c1 3 7 3 8 0z"/><path d="M8.5 9.5h.01M15.5 9.5h.01" stroke-width="2.6"/>',
    wow: '<circle cx="12" cy="12" r="9"/><path d="M8.5 9.5h.01M15.5 9.5h.01" stroke-width="2.6"/><ellipse cx="12" cy="15.6" rx="2" ry="2.6"/>',
    sad: '<circle cx="12" cy="12" r="9"/><path d="M8.5 9.5h.01M15.5 9.5h.01" stroke-width="2.6"/><path d="M8.5 16.5c1-1.8 6-1.8 7 0"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  };

  function ico(name, size) {
    const body = P[name] || P.grid;
    const s = size ? ` style="font-size:${Number(size)}px"` : "";
    return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"${s}>${body}</svg>`;
  }

  function hydrate(rootEl) {
    (rootEl || document).querySelectorAll("[data-ico]").forEach((el) => {
      el.outerHTML = ico(el.getAttribute("data-ico"), el.getAttribute("data-size"));
    });
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => hydrate());
    else hydrate();
  }
  return { ico, hydrate, NAMES: Object.keys(P) };
});
