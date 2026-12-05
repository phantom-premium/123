/* ============================================================
   ТЕМЫ ЗАДАЧ (вилка, связка, мат в 1 …). Общий модуль: клиент и сервер.
   id хранится в базе — не переименовывайте существующие, только добавляйте новые.
   ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PuzzleThemes = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const LIST = [
    { id: "mate1",     name: "Мат в 1 ход",           icon: "crown" },
    { id: "mate2",     name: "Мат в 2 хода",          icon: "crown" },
    { id: "mate3",     name: "Мат в 3+ хода",         icon: "crown" },
    { id: "backrank",  name: "Мат на последней линии", icon: "backrank" },
    { id: "fork",      name: "Вилка",                 icon: "fork" },
    { id: "pin",       name: "Связка",                icon: "pin" },
    { id: "skewer",    name: "Сквозной удар",         icon: "skewer" },
    { id: "discover",  name: "Вскрытое нападение",    icon: "eye" },
    { id: "deflect",   name: "Отвлечение",            icon: "split" },
    { id: "promotion", name: "Превращение пешки",     icon: "arrowup" },
    { id: "capture",   name: "Выигрыш материала",     icon: "target" },
    { id: "other",     name: "Другое",                icon: "grid" },
  ];
  const BY_ID = new Map(LIST.map((t) => [t.id, t]));

  function normalize(id) { return BY_ID.has(id) ? id : null; }
  function get(id) { return BY_ID.get(id) || BY_ID.get("other"); }

  // Для задач без темы (созданных до появления тем) угадываем по названию.
  function guess(tag) {
    const t = String(tag || "").toLowerCase();
    if (/мат в 1\b|мат в одн/.test(t)) return "mate1";
    if (/мат в 2/.test(t)) return "mate2";
    if (/мат в [3-9]/.test(t)) return "mate3";
    if (/последн.*(линии|горизонтал)/.test(t)) return "backrank";
    if (/вилк/.test(t)) return "fork";
    if (/связк/.test(t)) return "pin";
    if (/сквозн|рентген/.test(t)) return "skewer";
    if (/вскрыт/.test(t)) return "discover";
    if (/отвлечен/.test(t)) return "deflect";
    if (/превращ|проход.*пешк/.test(t)) return "promotion";
    if (/заберите|выигра|фигур/.test(t)) return "capture";
    return "other";
  }
  function resolve(theme, tag) { return normalize(theme) || guess(tag); }

  return { LIST, get, normalize, guess, resolve };
});
