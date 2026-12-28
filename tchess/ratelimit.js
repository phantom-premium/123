/* Простое ограничение частоты запросов в памяти (без зависимостей).
   Скользящего окна нет — используется фиксированное окно на ключ: этого достаточно,
   чтобы спам и перебор паролей упирались в 429, а честные игроки лимита не замечали. */
"use strict";

function createLimiter({ windowMs, max, now = Date.now }) {
  const hits = new Map(); // key -> { start, n }
  const timer = setInterval(() => {
    const t = now();
    for (const [k, v] of hits) if (t - v.start >= windowMs) hits.delete(k);
  }, Math.max(windowMs, 10000));
  if (timer.unref) timer.unref();
  return {
    hit(key) {
      const t = now();
      let v = hits.get(key);
      if (!v || t - v.start >= windowMs) { v = { start: t, n: 0 }; hits.set(key, v); }
      v.n += 1;
      return v.n <= max ? { ok: true, left: max - v.n } : { ok: false, retryAfter: Math.ceil((v.start + windowMs - t) / 1000) };
    },
    size: () => hits.size,
  };
}

/* Express-middleware. keyFn по умолчанию — IP клиента. */
function limitMiddleware(opts, keyFn = (req) => req.ip || (req.socket && req.socket.remoteAddress) || "?") {
  const lim = createLimiter(opts);
  return (req, res, next) => {
    const r = lim.hit(keyFn(req));
    if (r.ok) return next();
    res.set("Retry-After", String(r.retryAfter));
    res.status(429).json({ error: "rate_limited", retryAfter: r.retryAfter });
  };
}

module.exports = { createLimiter, limitMiddleware };
