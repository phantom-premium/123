/* ============================================================
   ВОВЛЕЧЕНИЕ: задача дня и серия, квесты, очки, недельный и сезонный
   рейтинг, приглашения друзей, напоминания в Telegram, история партий
   для разбора/повтора, вечерние турниры по расписанию.

   Все данные лежат в storage.kvGet/kvSet (ключи u:<uid>, g:<uid>,
   lb:w:<понедельник>, lb:s:<ГГГГ-ММ>, meta). Новых колонок в старых
   таблицах нет: обновление кода ничего не ломает.
   ============================================================ */
"use strict";

const crypto = require("crypto");

const TZ_MS = (Number(process.env.TZ_OFFSET_HOURS) || 3) * 3600 * 1000; // по умолчанию — Москва
const NIGHTLY_HOUR = Number(process.env.NIGHTLY_HOUR) || 20;            // вечерний турнир в 20:00
const NIGHTLY_DAYS = String(process.env.NIGHTLY_DAYS || "2,4,6").split(",").map((x) => Number(x.trim())).filter((x) => x >= 0 && x <= 6);
const REMIND_FROM_HOUR = Number(process.env.REMIND_FROM_HOUR) || 18;    // напоминать о серии с 18:00
const REMIND_TO_HOUR = 23;

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

const dayStr = (ms = Date.now()) => new Date(ms + TZ_MS).toISOString().slice(0, 10);
const addDays = (d, n) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dayStartMs = (d) => Date.parse(d + "T00:00:00Z") - TZ_MS;
const weekStr = (ms = Date.now()) => { const d = dayStr(ms); const dow = (new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7; return addDays(d, -dow); };
const seasonStr = (ms = Date.now()) => dayStr(ms).slice(0, 7);
const seasonName = (key) => `Сезон · ${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
const nextMonthStart = (key) => { const y = Number(key.slice(0, 4)), m = Number(key.slice(5, 7)); return Date.UTC(m === 12 ? y + 1 : y, m % 12, 1) - TZ_MS; };

const QUESTS = [
  { id: "win", title: "Выиграй 2 партии", goal: 2, pts: 30 },
  { id: "puz", title: "Реши 3 задачи", goal: 3, pts: 30 },
  { id: "play", title: "Сыграй 3 партии", goal: 3, pts: 20 },
];
const DAILY_PTS = 30;
const STREAK_BONUS = { 3: 20, 7: 50, 14: 100, 30: 200 };
const REF_PTS = 50;
const MAX_FREEZES = 2;

/* Лиги: по итогам недели очки >= порога поднимают на ступень, очень мало очков — опускают. */
const LEAGUES = [
  { id: "bronze", name: "Бронзовая лига", icon: "medal", up: 80 },
  { id: "silver", name: "Серебряная лига", icon: "medal", up: 120 },
  { id: "gold", name: "Золотая лига", icon: "trophy", up: 160 },
  { id: "crystal", name: "Хрустальная лига", icon: "crown", up: null },
];
const LEAGUE_DOWN_BELOW = 30;

const BADGES = {
  streak_3: { title: "Огонёк · 3 дня", icon: "flame" },
  streak_7: { title: "Неделя без пропусков", icon: "flame" },
  streak_14: { title: "Две недели подряд", icon: "flame" },
  streak_30: { title: "Месяц в огне", icon: "mountain" },
  quests_all: { title: "Все квесты дня", icon: "target" },
  invited: { title: "Пришёл по приглашению", icon: "userplus" },
  invite_1: { title: "Первый друг", icon: "users" },
  invite_3: { title: "Душа компании · 3 друга", icon: "sparkles" },
  invite_10: { title: "Капитан команды · 10 друзей", icon: "crown" },
};

/* ---- фантомы-конкуренты в недельной и сезонной таблице ----
   Очки считаются от ключа периода и времени (ничего не хранится): каждый фантом
   «играет» по-своему — есть активные дни и пропуски, очки набегают в течение дня.
   Лидеры недоступны за один вечер, но догнать их можно, если играть каждый день. */
const PH_FALLBACK_NAMES = ["Алиса", "Петя", "Маша", "Дима", "Катя", "Артём", "Соня", "Егор", "Никита", "Полина", "Лёва", "Ксюша", "Игорь", "Настя", "Максим", "Вика", "Роман", "Даша", "Саня", "Оля", "Тимур", "Лиза", "Влад", "Яна"];
const DAY_MS = 24 * 3600 * 1000;
const daysInMonth = (key) => new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0)).getUTCDate();
function rngFor(seed) { // mulberry32
  let a = parseInt(crypto.createHash("sha1").update(String(seed)).digest("hex").slice(0, 8), 16) >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function phantomBoard(kind, names, now = Date.now()) {
  const key = kind === "w" ? weekStr(now) : seasonStr(now);
  const startMs = kind === "w" ? dayStartMs(key) : dayStartMs(key + "-01");
  const days = kind === "w" ? 7 : daysInMonth(key);
  const n = kind === "w" ? 18 : 22;
  const base = kind === "w" ? 640 : 2300;
  const r = rngFor(`phb:${kind}:${key}`);
  const pool = names.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const idx = Math.max(0, Math.min(days - 1, Math.floor((now - startMs) / DAY_MS)));
  const within = ((now - startMs) / DAY_MS) - idx;                      // доля текущих суток
  const frac = Math.max(0, Math.min(1, (within - 0.35) / 0.5));         // очки набегают с ~8:30 до ~20:30
  const rows = [];
  for (let i = 0; i < n; i++) {
    const target = base * Math.exp(-i * 0.17) * (0.85 + 0.3 * r());
    const w = Array.from({ length: days }, () => (r() < 0.14 ? 0 : 0.25 + Math.pow(r(), 1.4)));
    const sum = w.reduce((x, y) => x + y, 0) || 1;
    let pts = 0;
    for (let d = 0; d < idx; d++) pts += target * w[d] / sum;
    pts += target * w[idx] / sum * frac;
    rows.push({ uid: `ph:${kind}:${key}:${i}`, name: pool[i % pool.length], pts: Math.round(pts), phantom: true });
  }
  return rows;
}

function create(deps) {
  const { app, authMiddleware, storage, notifyUser, bot, miniAppUrl, botToken } = deps;
  const { kvGet, kvSet, kvList, getUser, getUserByPublicId, listPuzzles, grantMedal } = storage;

  /* ---- простая очередь на ключ: чтение-изменение-запись не пересекаются ---- */
  const chains = new Map();
  function withLock(key, fn) {
    const prev = chains.get(key) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    chains.set(key, next);
    next.finally(() => { if (chains.get(key) === next) chains.delete(key); }).catch(() => {});
    return next;
  }

  const blankUser = () => ({ streak: 0, best: 0, lastDay: null, points: 0, q: null, badges: [], invited: 0, refBy: null, tg: null, remindedDay: null, name: "", freezes: 0, freezeMonth: null, freezeEarnWeek: null, frozen: 0, league: 0, leagueWeek: null });
  const loadU = async (uid) => ({ ...blankUser(), ...((await kvGet("u:" + uid)) || {}) });
  const saveU = (uid, u) => kvSet("u:" + uid, u);

  // Подарок: раз в месяц +1 заморозка серии (до MAX_FREEZES).
  function tickPerks(u) {
    const m = seasonStr();
    if (u.freezeMonth !== m) { u.freezeMonth = m; if ((u.freezes || 0) < MAX_FREEZES) u.freezes = (u.freezes || 0) + 1; }
  }
  // Итоги недели: сравниваем очки прошлой недели с порогом лиги (лениво, при заходе игрока).
  async function settleLeague(uid, u) {
    const cur = weekStr();
    if (!u.leagueWeek) { u.leagueWeek = cur; return null; }
    if (u.leagueWeek >= cur) return null;
    const prev = addDays(cur, -7);
    const missed = Math.max(0, Math.round((Date.parse(prev) - Date.parse(u.leagueWeek)) / (7 * DAY_MS))); // полностью пропущенные недели
    const lb = (await kvGet(`lb:w:${prev}`)) || {};
    const pts = (lb[uid] && lb[uid].pts) || 0;
    const before = u.league || 0;
    let L = before;
    L = Math.max(0, L - missed);                                  // пропуск недели = спуск на ступень
    const lg = LEAGUES[L];
    if (u.leagueWeek <= prev) {
      if (lg.up && pts >= lg.up) L += 1;
      else if (L > 0 && pts < LEAGUE_DOWN_BELOW) L -= 1;
    }
    u.league = L; u.leagueWeek = cur;
    return L === before ? null : { from: before, to: L, pts };
  }
  const questDoc = (u, today) => {
    if (!u.q || u.q.day !== today) u.q = { day: today, p: { win: 0, play: 0, puz: 0 }, done: {}, puzIds: [], all: false };
    return u.q;
  };

  let botUsername = null;
  if (bot && bot.getMe) bot.getMe().then((me) => { botUsername = me.username; }).catch(() => {});
  const inviteLink = (publicId) => (botUsername ? `https://t.me/${botUsername}?start=ref_${publicId}` : (miniAppUrl ? `${miniAppUrl}?ref=${publicId}` : null));

  /* ---- ежедневная задача ---- */
  async function dailyPuzzle(today) {
    const list = (await listPuzzles()).slice().sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!list.length) return null;
    const h = parseInt(crypto.createHash("sha1").update("daily:" + today).digest("hex").slice(0, 8), 16);
    return list[h % list.length];
  }

  function giveBadge(u, id) {
    if (u.badges.some((b) => b.id === id) || !BADGES[id]) return false;
    u.badges.push({ id, at: Date.now() });
    return true;
  }
  const toast = (uid, text) => { try { notifyUser(uid, { type: "engage_toast", text }); } catch {} };

  /* ---- очки: пользователь + неделя + сезон ---- */
  async function addPoints(uid, n, u) {
    if (!n) return;
    u.points += n;
    const name = u.name || "Игрок";
    for (const key of ["lb:w:" + weekStr(), "lb:s:" + seasonStr()]) {
      await withLock(key, async () => {
        const lb = (await kvGet(key)) || {};
        const cur = lb[uid] || { pts: 0, name };
        cur.pts += n; cur.name = name;
        lb[uid] = cur;
        await kvSet(key, lb);
      });
    }
  }

  async function awardQuests(uid, u) {
    const q = u.q; let msg = [];
    for (const d of QUESTS) {
      if (!q.done[d.id] && q.p[d.id] >= d.goal) {
        q.done[d.id] = true; await addPoints(uid, d.pts, u);
        msg.push(`Квест выполнен: ${d.title} · +${d.pts}`);
      }
    }
    if (!q.all && QUESTS.every((d) => q.done[d.id])) {
      q.all = true; giveBadge(u, "quests_all"); await addPoints(uid, 20, u);
      msg.push("Все квесты дня! · +20 и значок");
      if ((u.freezes || 0) < MAX_FREEZES && u.freezeEarnWeek !== weekStr()) { u.freezes = (u.freezes || 0) + 1; u.freezeEarnWeek = weekStr(); msg.push("Заморозка серии получена"); }
    }
    msg.forEach((m) => toast(uid, m));
  }

  async function touchName(uid, u) {
    const user = await getUser(uid);
    if (user && user.name) u.name = user.name;
    return user;
  }

  /* ---- ХУКИ: вызываются из server.js ---- */
  async function onGame(uid, info) {
    if (!uid || String(uid).startsWith("guest")) return;
    return withLock("u:" + uid, async () => {
      const today = dayStr();
      const u = await loadU(uid);
      await touchName(uid, u);
      const q = questDoc(u, today);
      q.p.play++;
      if (info.result === "win") q.p.win++;
      const pts = info.result === "win" ? (info.kind === "bot" ? 1 : 5) : info.result === "draw" ? (info.kind === "bot" ? 0 : 2) : 0;
      await addPoints(uid, pts, u);
      await awardQuests(uid, u);
      await saveU(uid, u);
      if (Array.isArray(info.moves) && info.moves.length >= 2) await recordGame(uid, info);
    });
  }

  async function onPuzzle(uid, puzzleId) {
    if (!uid) return;
    return withLock("u:" + uid, async () => {
      const today = dayStr();
      const u = await loadU(uid);
      await touchName(uid, u); tickPerks(u);
      const q = questDoc(u, today);
      if (!q.puzIds.includes(puzzleId)) q.puzIds.push(puzzleId);
      q.p.puz = q.puzIds.length;
      const daily = await dailyPuzzle(today);
      if (daily && daily.id === puzzleId && u.lastDay !== today) {
        const gap1 = u.lastDay === addDays(today, -1);
        const gap2 = !gap1 && u.lastDay === addDays(today, -2) && u.streak > 0 && (u.freezes || 0) > 0;
        if (gap2) { u.freezes -= 1; u.frozen = (u.frozen || 0) + 1; toast(uid, `Заморозка спасла серию: ${u.streak + 1}-й день! Осталось заморозок: ${u.freezes}`); }
        u.streak = ((gap1 || gap2) ? u.streak : 0) + 1;
        u.best = Math.max(u.best, u.streak);
        u.lastDay = today;
        await addPoints(uid, DAILY_PTS, u);
        toast(uid, `Задача дня решена! Серия: ${u.streak} · +${DAILY_PTS}`);
        const bonus = STREAK_BONUS[u.streak];
        if (bonus) { await addPoints(uid, bonus, u); if (giveBadge(u, "streak_" + u.streak)) toast(uid, `Новый значок: ${BADGES["streak_" + u.streak].title} · +${bonus}`); }
      }
      await awardQuests(uid, u);
      await saveU(uid, u);
    });
  }

  /* ---- история партий для разбора/повтора ---- */
  const encMove = (m) => String(m.from) + String(m.to) + (m.promotion ? String(m.promotion) : "");
  async function recordGame(uid, info) {
    const key = "g:" + uid;
    await withLock(key, async () => {
      const doc = (await kvGet(key)) || { games: [] };
      doc.games.unshift({
        id: crypto.randomBytes(5).toString("hex"), date: Date.now(), color: info.color, result: info.result, reason: info.reason || "",
        opp: String(info.opp || "Соперник").slice(0, 40), oppRating: info.oppRating || null, delta: info.delta || 0,
        tc: info.tc || "", kind: info.kind || "online", moves: info.moves.map(encMove),
      });
      doc.games = doc.games.slice(0, 25);
      await kvSet(key, doc);
    });
  }

  /* ---- расписание периодов: награды за прошлую неделю/сезон ---- */
  async function settle() {
    await withLock("meta", async () => {
      const meta = (await kvGet("meta")) || {};
      const wk = weekStr(), se = seasonStr();
      let dirty = false;
      if (!meta.week) { meta.week = wk; meta.season = se; dirty = true; }
      if (meta.week !== wk) { await settlePeriod("w", meta.week); meta.week = wk; dirty = true; }
      if (meta.season !== se) { await settlePeriod("s", meta.season); meta.season = se; dirty = true; }
      if (dirty) await kvSet("meta", meta);
    });
  }
  async function settlePeriod(kind, key) {
    const lb = (await kvGet(`lb:${kind}:${key}`)) || {};
    const top = Object.entries(lb).filter(([, v]) => v.pts > 0).sort((a, b) => b[1].pts - a[1].pts).slice(0, 3);
    const tiers = ["gold", "silver", "bronze"];
    for (let i = 0; i < top.length; i++) {
      const [uid, v] = top[i];
      const label = kind === "w" ? `Топ-${i + 1} недели` : `${seasonName(key)} · ${i + 1} место`;
      try {
        await grantMedal({ uid, tier: tiers[i], title: label.slice(0, 40), grantedBy: null });
        notifyUser(uid, { type: "medal", title: label, tier: tiers[i] });
        const u = await loadU(uid);
        if (u.tg && bot) bot.sendMessage(u.tg, `${label}! Вы набрали ${v.pts} очков. Награда уже в профиле.`).catch(() => {});
      } catch (e) { console.error("⚠️ settle:", e.message); }
    }
    if (top.length) console.log(`🏁 Итоги ${kind === "w" ? "недели" : "сезона"} ${key}: награждено ${top.length}`);
  }

  /* ---- Telegram: проверка initData, напоминания о серии ---- */
  function verifyInitData(initData) {
    if (!botToken || !initData) return null;
    const params = new URLSearchParams(String(initData));
    const hash = params.get("hash"); params.delete("hash");
    if (!hash) return null;
    const check = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("\n");
    const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
    const calc = crypto.createHmac("sha256", secret).update(check).digest("hex");
    const a = Buffer.from(calc), b = Buffer.from(hash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    if (Date.now() / 1000 - Number(params.get("auth_date") || 0) > 3 * 86400) return null;
    try { return JSON.parse(params.get("user") || "null"); } catch { return null; }
  }

  async function reminderTick() {
    if (!bot) return;
    const now = Date.now(), today = dayStr(now), yday = addDays(today, -1);
    const hour = new Date(now + TZ_MS).getUTCHours();
    if (hour < REMIND_FROM_HOUR || hour >= REMIND_TO_HOUR) return;
    const all = await kvList("u:");
    for (const { key, value: u } of all) {
      if (!u || !u.tg || !(u.streak > 0) || u.lastDay !== yday || u.remindedDay === today) continue;
      const uid = key.slice(2);
      await withLock(key, async () => {
        const cur = await loadU(uid);
        if (cur.remindedDay === today || cur.lastDay === today) return;
        cur.remindedDay = today;
        await saveU(uid, cur);
        const opts = miniAppUrl ? { reply_markup: { inline_keyboard: [[{ text: "Решить задачу дня", web_app: { url: miniAppUrl } }]] } } : {};
        try { await bot.sendMessage(cur.tg, `Серия ${cur.streak} ${plural(cur.streak, "день", "дня", "дней")} под угрозой!\nРешите задачу дня до полуночи, чтобы не потерять огонёк.`, opts); }
        catch (e) { if (/blocked|deactivated|chat not found/i.test(String(e.message))) { cur.tg = null; await saveU(uid, cur); } }
      });
    }
  }
  const plural = (n, a, b, c) => { n = Math.abs(n) % 100; const m = n % 10; return n > 10 && n < 20 ? c : m > 1 && m < 5 ? b : m === 1 ? a : c; };

  /* ---- вечерние турниры по расписанию ---- */
  async function ensureNightly() {
    const { createTournament, getTournament, refreshTournamentCache } = deps;
    if (!createTournament) return;
    let created = false;
    const today = dayStr();
    for (const d of [today, addDays(today, 1), addDays(today, 2), addDays(today, 3)]) {
      // Турниры — 3 раза в неделю (по умолчанию вт, чт, сб); NIGHTLY_DAYS="2,4,6" (0 — воскресенье)
      const dow = new Date(d + "T00:00:00Z").getUTCDay();
      if (!NIGHTLY_DAYS.includes(dow)) continue;
      const startsAt = dayStartMs(d) + NIGHTLY_HOUR * 3600 * 1000;
      if (startsAt < Date.now() + 5 * 60 * 1000) continue;
      const id = "nightly-" + d;
      if (await getTournament(id)) continue;
      await createTournament({
        id, title: "Вечерний турнир", subtitle: `Арена · ${NIGHTLY_HOUR}:00`,
        description: "Ежедневный блиц-турнир на арене.\nПартии подбираются автоматически, пока идёт время турнира. Победа — 2 очка, ничья — 1, поражение — 0. Серия побед даёт двойные очки.\nНажмите «Участвовать», а к началу — «В БОЙ».",
        stage: "single", status: "registration", startsAt, durationMin: 30, tc: "blitz_3_2", maxPlayers: 300, parentId: null, qualifyTop: 16,
      });
      created = true;
      console.log(`🌙 Создан вечерний турнир ${id}`);
    }
    if (created && refreshTournamentCache) await refreshTournamentCache();
  }

  /* ---- состояние для клиента ---- */
  const phNames = () => (deps.names && deps.names.length >= 20 ? deps.names : PH_FALLBACK_NAMES);
  // Общая таблица: живые игроки + фантомы-конкуренты, по очкам (при равенстве живые выше).
  async function mergedBoard(kind) {
    const lb = (await kvGet(`lb:${kind}:${kind === "w" ? weekStr() : seasonStr()}`)) || {};
    const real = Object.entries(lb).filter(([, v]) => v.pts > 0).map(([uid, v]) => ({ uid, name: v.name || "Игрок", pts: v.pts, phantom: false }));
    return real.concat(phantomBoard(kind, phNames()).filter((x) => x.pts > 0)).sort((a, b) => b.pts - a.pts || Number(a.phantom) - Number(b.phantom));
  }
  async function rankOf(kind, uid) {
    const sorted = await mergedBoard(kind);
    const i = sorted.findIndex((x) => x.uid === uid);
    return { rank: i === -1 ? null : i + 1, pts: i === -1 ? 0 : sorted[i].pts, total: sorted.length };
  }

  app.get("/api/engage/state", authMiddleware, async (req, res) => {
    try {
      const uid = req.uid, today = dayStr();
      await settle();
      const out = await withLock("u:" + uid, async () => {
        const u = await loadU(uid);
        const user = await touchName(uid, u);
        const q = questDoc(u, today);
        tickPerks(u);
        const leagueMove = await settleLeague(uid, u);
        await saveU(uid, u);
        return { u, q, user, leagueMove };
      });
      const { u, q, user, leagueMove } = out;
      const puzzle = await dailyPuzzle(today);
      const done = u.lastDay === today;
      if (leagueMove) toast(uid, leagueMove.to > leagueMove.from ? `Повышение! ${LEAGUES[leagueMove.to].name}` : `Лига недели: ${LEAGUES[leagueMove.to].name}. Набирайте очки — вернётесь!`);
      const frozenSave = u.lastDay === addDays(today, -2) && u.streak > 0 && (u.freezes || 0) > 0;
      const alive = u.lastDay === today || u.lastDay === addDays(today, -1) || frozenSave;
      const [w, s] = await Promise.all([rankOf("w", uid), rankOf("s", uid)]);
      res.set("Cache-Control", "no-store");
      res.json({
        day: today,
        daily: {
          puzzle: puzzle ? { id: puzzle.id, fen: puzzle.fen, tag: puzzle.tag, hint: puzzle.hint, theme: puzzle.theme, solution: puzzle.solution } : null,
          done, streak: alive ? u.streak : 0, best: u.best, atRisk: !done && alive && u.streak > 0, freezes: u.freezes || 0, maxFreezes: MAX_FREEZES, freezeSaves: Boolean(frozenSave && !done),
          msToEnd: dayStartMs(addDays(today, 1)) - Date.now(),
        },
        quests: QUESTS.map((d) => ({ id: d.id, title: d.title, goal: d.goal, pts: d.pts, progress: Math.min(d.goal, q.p[d.id] || 0), done: Boolean(q.done[d.id]) })),
        points: { total: u.points, week: w.pts, season: s.pts },
        rank: { week: w.rank, season: s.rank },
        week: { key: weekStr(), endsAt: dayStartMs(addDays(weekStr(), 7)) },
        season: { key: seasonStr(), name: seasonName(seasonStr()), endsAt: nextMonthStart(seasonStr()) },
        badges: u.badges.map((b) => ({ id: b.id, at: b.at, ...BADGES[b.id] })).filter((b) => b.title),
        invite: { link: user ? inviteLink(user.publicId) : null, code: user ? user.publicId : null, count: u.invited, reward: REF_PTS },
        tgLinked: Boolean(u.tg),
        league: { idx: u.league || 0, id: LEAGUES[u.league || 0].id, name: LEAGUES[u.league || 0].name, icon: LEAGUES[u.league || 0].icon, goal: LEAGUES[u.league || 0].up, weekPts: w.pts, downBelow: (u.league || 0) > 0 ? LEAGUE_DOWN_BELOW : null, total: LEAGUES.length },
      });
    } catch (err) {
      console.error("❌ /api/engage/state:", err.message);
      res.status(500).json({ error: "storage_error" });
    }
  });

  app.get("/api/engage/leaderboard", async (req, res) => {
    try {
      await settle();
      const scope = req.query.scope === "season" ? "season" : "week";
      const sorted = await mergedBoard(scope === "week" ? "w" : "s");
      let me = null;
      if (deps.readOptionalUid) {
        const uid = deps.readOptionalUid(req);
        if (uid) { const i = sorted.findIndex((x) => x.uid === uid); me = { uid, rank: i === -1 ? null : i + 1, pts: i === -1 ? 0 : sorted[i].pts }; }
      }
      res.set("Cache-Control", "no-store");
      res.json({
        scope, title: scope === "week" ? "Неделя" : seasonName(seasonStr()),
        endsAt: scope === "week" ? dayStartMs(addDays(weekStr(), 7)) : nextMonthStart(seasonStr()),
        rewards: scope === "week" ? "Три лучших игрока недели получают медаль в профиль" : "Три лучших игрока сезона получают медаль в профиль",
        total: sorted.length, me,
        rows: sorted.slice(0, 50).map((x, i) => ({ place: i + 1, uid: x.uid, name: x.name, pts: x.pts })),
      });
    } catch (err) {
      console.error("❌ /api/engage/leaderboard:", err.message);
      res.status(500).json({ error: "storage_error" });
    }
  });

  app.post("/api/engage/tg", authMiddleware, async (req, res) => {
    try {
      const tgUser = verifyInitData((req.body || {}).initData);
      if (!tgUser || !tgUser.id) return res.status(400).json({ error: "bad_init_data" });
      await withLock("u:" + req.uid, async () => { const u = await loadU(req.uid); u.tg = Number(tgUser.id); await saveU(req.uid, u); });
      res.json({ ok: true });
    } catch (err) {
      console.error("❌ /api/engage/tg:", err.message);
      res.status(500).json({ error: "storage_error" });
    }
  });

  app.post("/api/engage/ref", authMiddleware, async (req, res) => {
    try {
      const code = storage.normPublicId((req.body || {}).code || "");
      if (!code) return res.status(400).json({ error: "bad_code" });
      const inviter = await getUserByPublicId(code);
      const me = await getUser(req.uid);
      if (!inviter || !me || inviter.uid === me.uid) return res.status(400).json({ error: "bad_code" });
      let rewarded = false;
      await withLock("u:" + me.uid, async () => {
        const u = await loadU(me.uid);
        if (u.refBy || (me.gamesPlayed || 0) > 3) return;
        u.refBy = inviter.uid; u.name = me.name || u.name;
        giveBadge(u, "invited");
        await addPoints(me.uid, REF_PTS, u);
        await saveU(me.uid, u);
        rewarded = true;
      });
      if (rewarded) {
        await withLock("u:" + inviter.uid, async () => {
          const iu = await loadU(inviter.uid);
          iu.name = inviter.name || iu.name;
          iu.invited++;
          await addPoints(inviter.uid, REF_PTS, iu);
          const id = { 1: "invite_1", 3: "invite_3", 10: "invite_10" }[iu.invited];
          if (id) giveBadge(iu, id);
          await saveU(inviter.uid, iu);
          toast(inviter.uid, `${me.name || "Друг"} зашёл по вашей ссылке · +${REF_PTS} очков${id ? " и значок" : ""}`);
          if (iu.tg && bot) bot.sendMessage(iu.tg, `${me.name || "Друг"} присоединился по вашему приглашению! +${REF_PTS} очков.`).catch(() => {});
        });
        toast(me.uid, `Бонус за приглашение: +${REF_PTS} очков и значок`);
      }
      res.json({ ok: true, rewarded });
    } catch (err) {
      console.error("❌ /api/engage/ref:", err.message);
      res.status(500).json({ error: "storage_error" });
    }
  });

  app.get("/api/engage/games", authMiddleware, async (req, res) => {
    try {
      const doc = (await kvGet("g:" + req.uid)) || { games: [] };
      res.set("Cache-Control", "no-store");
      res.json({ games: doc.games.map(({ moves, ...g }) => ({ ...g, plies: moves.length })) });
    } catch (err) {
      console.error("❌ /api/engage/games:", err.message);
      res.status(500).json({ error: "storage_error" });
    }
  });

  app.get("/api/engage/games/:id", authMiddleware, async (req, res) => {
    try {
      const doc = (await kvGet("g:" + req.uid)) || { games: [] };
      const g = doc.games.find((x) => x.id === req.params.id);
      if (!g) return res.status(404).json({ error: "not_found" });
      res.json(g);
    } catch (err) {
      console.error("❌ /api/engage/games/:id:", err.message);
      res.status(500).json({ error: "storage_error" });
    }
  });

  function start() {
    const safe = (fn, name) => () => fn().catch((e) => console.error(`⚠️ ${name}:`, e.message));
    setInterval(safe(reminderTick, "напоминания"), 10 * 60 * 1000).unref();
    setInterval(safe(ensureNightly, "вечерние турниры"), 30 * 60 * 1000).unref();
    setInterval(safe(settle, "итоги периодов"), 60 * 60 * 1000).unref();
    setTimeout(safe(ensureNightly, "вечерние турниры"), 5000).unref();
    setTimeout(safe(settle, "итоги периодов"), 8000).unref();
  }

  return { onGame, onPuzzle, start, inviteLink, helpers: { dayStr, weekStr, seasonStr, addDays, dayStartMs, verifyInitData } };
}

module.exports = { create, QUESTS, BADGES, phantomBoard };
