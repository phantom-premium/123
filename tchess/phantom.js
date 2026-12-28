/* ============================================================
   «Фантом» — соперник из очереди поиска.

   Если за несколько секунд поиска живого соперника не нашлось, сервер
   подсаживает игроку фантома: он выглядит как обычный игрок (имя,
   рейтинг рядом с рейтингом игрока), ходит с «человеческими» паузами и
   подстроен под силу игрока — см. cfgForRating в public/bot-engine.js.

   Переменные окружения:
     PHANTOM_ENABLED=0       — выключить фантомов полностью;
     PHANTOM_WAIT_MIN_MS     — минимум ожидания живого соперника (по умолчанию 4000);
     PHANTOM_WAIT_MAX_MS     — максимум ожидания (по умолчанию 10000).
   ============================================================ */

const NAMES = [
  "Алиса", "Петя", "Маша", "Дима", "Катя", "Артём", "Соня", "Егор", "Никита", "Полина",
  "Лёва", "Ксюша", "Игорь", "Настя", "Максим", "Вика", "Роман", "Даша", "Саня", "Оля",
  "Тимур", "Лиза", "Влад", "Яна", "Кирилл", "Аня", "Денис", "Эля", "Глеб", "Миша",
  "Ваня", "Рита", "Костя", "Таня", "Серёжа", "Ира", "Андрей", "Юля", "Паша", "Женя",
  "Дима_К", "Саша_М", "Chess_Max", "Ладья_07", "Пешка_Ф", "Король", "Ферзь_88", "Конь_Е4",
];

const PHANTOM_ENABLED = String(process.env.PHANTOM_ENABLED || "1") !== "0";
const WAIT_MIN = Number(process.env.PHANTOM_WAIT_MIN_MS) || 4000;
const WAIT_MAX = Math.max(WAIT_MIN, Number(process.env.PHANTOM_WAIT_MAX_MS) || 10000);

function phantomWaitMs() {
  return WAIT_MIN + Math.floor(Math.random() * (WAIT_MAX - WAIT_MIN + 1));
}

function pickPhantomName(exceptName) {
  const pool = NAMES.filter((n) => n !== exceptName);
  return pool[Math.floor(Math.random() * pool.length)];
}

// Рейтинг фантома — рядом с рейтингом игрока (±70), чтобы партия была ровной.
function phantomRating(playerRating) {
  const base = Number.isFinite(playerRating) ? playerRating : 1200;
  const r = Math.round(base + (Math.random() * 2 - 1) * 70);
  return Math.max(400, r);
}

// Пауза перед ходом: зависит от контроля времени, стадии партии и остатка на часах.
function phantomThinkMs({ tcBase, ply, left }) {
  const avg = Math.min(6, Math.max(0.5, (Number(tcBase) || 300) / 60)); // секунд
  const stage = ply < 8 ? 0.5 : 1;
  let d = avg * stage * (0.4 + Math.random() * 1.2) * 1000;
  if (Number.isFinite(left)) d = Math.min(d, left * 0.2);
  return Math.max(350, Math.round(d));
}

module.exports = { PHANTOM_ENABLED, NAMES, phantomWaitMs, pickPhantomName, phantomRating, phantomThinkMs };
