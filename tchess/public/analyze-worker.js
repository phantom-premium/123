/* Web Worker разбора партии: оценивает позиции тем же движком, что и бот.
   Запрос: { id, moves:[{from,to,promotion?}], timeMs } → ответ: { id, score, best:{from,to,promotion?} | null }
   score — в сотых долях пешки с точки зрения того, чей ход в позиции. */
importScripts("bot-engine.js");

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

self.onmessage = function (e) {
  const { id, moves, timeMs, fen } = e.data || {};
  try {
    // fen передаём явно: так движок не «играет живой дебют», а честно считает глубину.
    const r = self.BotEngine.chooseMove({ moves: moves || [], level: 3, fen: fen || START_FEN, timeMs: timeMs || 200 });
    if (!r) { self.postMessage({ id, score: null, best: null }); return; }
    const best = { from: r.from, to: r.to };
    if (r.promotion) best.promotion = r.promotion;
    self.postMessage({ id, score: r.score, best });
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
