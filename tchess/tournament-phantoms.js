/* ============================================================
   ФАНТОМЫ-УЧАСТНИКИ ТУРНИРОВ

   Чтобы турнир не выглядел пустым, к нему «записываются» 20–40
   фантомов (число зависит от id турнира). Они:
     • постепенно появляются в списке участников до старта;
     • во время арены играют друг с другом (результат — по рейтингу,
       очки считаются теми же правилами арены);
     • дают соперника живому игроку, если тот ждёт дольше нескольких секунд
       (сама партия идёт через обычный Phantom-сокет в server.js).

   Фантомы живут только в хранилище engage_kv (ключ tp:<id турнира>) —
   в таблицах игроков и пользователей их нет. Идентификаторы начинаются с
   «guest-», поэтому достижения, рейтинг и история партий их игнорируют.

   Включено для турниров стадии «single» (вечерние и обычные арены);
   отключить совсем: TOURNAMENT_PHANTOMS=0.
   ============================================================ */
"use strict";

const crypto = require("crypto");
const Engine = require("./tournament-engine");

const ENABLED = String(process.env.TOURNAMENT_PHANTOMS || "1") !== "0";
const MIN_N = Number(process.env.TOURNAMENT_PHANTOMS_MIN) || 20;
const MAX_N = Math.max(MIN_N, Number(process.env.TOURNAMENT_PHANTOMS_MAX) || 40);
const HOUR = 3600 * 1000;

function rng(seed) { // mulberry32
  let a = parseInt(crypto.createHash("sha1").update(String(seed)).digest("hex").slice(0, 8), 16) >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function create({ storage, names, modes }) {
  const { kvGet, kvSet } = storage;
  const rosters = new Map(); // tid -> { list, dirty }

  const eligible = (t) => ENABLED && t && t.stage === "single";

  function generate(t) {
    const r = rng("tp:" + t.id);
    const n = MIN_N + Math.floor(r() * (MAX_N - MIN_N + 1));
    const pool = names.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const tag = crypto.createHash("sha1").update(t.id).digest("hex").slice(0, 5);
    const start = Number(t.startsAt), end = Engine.endsAt(t);
    const dur = end - start;
    const list = [];
    for (let i = 0; i < n; i++) {
      const g = (r() + r() + r() + r()) / 4 - 0.5;                 // примерно нормальное, [-0.5; 0.5]
      const rating = Math.max(700, Math.min(2050, Math.round(1250 + g * 900)));
      list.push({
        uid: `guest-tph-${tag}-${i}`,
        name: pool[i] || `${pool[i % pool.length]}_${i}`,
        rating,
        // появляются в списке участников за двое суток до старта, чем ближе старт — тем больше
        joinAt: Math.round(start - 48 * HOUR + Math.pow(r(), 0.6) * (48 * HOUR - 5 * 60 * 1000)),
        // выходят в бой в первые минуты арены; часть уходит раньше конца
        from: Math.round(start + r() * Math.min(8 * 60 * 1000, dur * 0.25)),
        to: r() < 0.3 ? Math.round(end - r() * dur * 0.5) : end,
        score: 0, games: 0, wins: 0, draws: 0, losses: 0, streak: 0, perf: 0, place: null,
        busyUntil: 0, pending: null, inRoom: false,
      });
    }
    return list;
  }

  async function ensure(t) {
    if (!eligible(t)) return null;
    let ro = rosters.get(t.id);
    if (ro) return ro;
    const saved = await kvGet("tp:" + t.id);
    ro = { list: saved && Array.isArray(saved.list) ? saved.list : generate(t), dirty: !saved };
    // в памяти мог появиться за время ожидания чтения
    if (rosters.has(t.id)) return rosters.get(t.id);
    rosters.set(t.id, ro);
    if (ro.dirty) await flush(t.id);
    return ro;
  }
  async function flush(tid) {
    const ro = rosters.get(tid);
    if (!ro || !ro.dirty) return;
    ro.dirty = false;
    await kvSet("tp:" + tid, { list: ro.list });
  }

  const visible = (ro, now) => ro.list.filter((p) => p.joinAt <= now);

  /** Строки для таблицы: в той же форме, что у игроков турнира. */
  async function players(t, now = Date.now()) {
    const ro = await ensure(t);
    if (!ro) return [];
    return visible(ro, now).map((p) => ({
      tournamentId: t.id, uid: p.uid, joinedAt: p.joinAt, score: p.score, games: p.games, wins: p.wins, draws: p.draws, losses: p.losses,
      streak: p.streak, perf: p.perf, active: true, place: p.place, lastOpp: null,
      phantom: true, name: p.name, rating: p.rating, busy: p.inRoom || Boolean(p.pending),
    }));
  }
  async function count(t, now = Date.now()) {
    const ro = await ensure(t);
    return ro ? visible(ro, now).length : 0;
  }
  const isPhantomUid = (uid) => typeof uid === "string" && uid.startsWith("guest-tph-");
  function busyCount(tid) {
    const ro = rosters.get(tid);
    return ro ? ro.list.filter((p) => p.inRoom || p.pending).length : 0;
  }

  /* ---- симуляция партий между фантомами ---- */
  function applyResult(p, result, plies, oppRating) {
    const calc = Engine.arenaPoints(p.streak || 0, result, plies);
    p.score += calc.points; p.streak = calc.streak; p.games++;
    if (result === "win") { p.wins++; p.perf += Math.max(0, Math.round(oppRating || 0)); }
    else if (result === "draw") p.draws++; else p.losses++;
  }

  async function tick(t, now = Date.now()) {
    const ro = await ensure(t);
    if (!ro || t.status !== "running") return;
    // 1) завершаем партии, время которых вышло
    for (const p of ro.list) {
      if (p.pending && now >= p.busyUntil) { applyResult(p, p.pending.result, p.pending.plies, p.pending.oppRating); p.pending = null; ro.dirty = true; }
    }
    if (!Engine.isPairingOpen(t, now)) { await flush(t.id); return; }
    // 2) готовые к игре выходят на новую партию (не все сразу)
    const idle = ro.list.filter((p) => p.joinAt <= now && now >= p.from && now < p.to && !p.pending && !p.inRoom && now >= p.busyUntil && Math.random() < 0.55);
    idle.sort((a, b) => a.rating - b.rating);
    const tc = modes ? modes.get(t.tc) : { base: 180, inc: 2 };
    const gameSec = (tc.base * 2 + (tc.inc || 0) * 30) * (0.35 + Math.random() * 0.3) + 20;
    for (let i = 0; i + 1 < idle.length; i += 2) {
      const a = idle[i], b = idle[i + 1];
      const e = 1 / (1 + Math.pow(10, (b.rating - a.rating) / 400));
      const x = Math.random();
      const ra = x < 0.08 ? "draw" : x < 0.08 + (1 - 0.08) * e ? "win" : "loss";
      const rb = ra === "win" ? "loss" : ra === "loss" ? "win" : "draw";
      const plies = 24 + Math.floor(Math.random() * 70);
      const until = now + Math.round(gameSec * 1000 * (0.8 + Math.random() * 0.4));
      a.pending = { result: ra, plies, oppRating: b.rating }; b.pending = { result: rb, plies, oppRating: a.rating };
      a.busyUntil = b.busyUntil = until;
      ro.dirty = true;
    }
    await flush(t.id);
  }

  /** Подбор соперника живому игроку (синхронно, по данным в памяти). */
  function takeFor(t, rating, now = Date.now()) {
    const ro = rosters.get(t.id);
    if (!ro || !Engine.isPairingOpen(t, now)) return null;
    let best = null, bd = Infinity;
    for (const p of ro.list) {
      if (p.joinAt > now || now < p.from || now >= p.to || p.pending || p.inRoom || now < p.busyUntil) continue;
      const d = Math.abs(p.rating - rating) + Math.random() * 60;
      if (d < bd) { bd = d; best = p; }
    }
    if (best) { best.inRoom = true; ro.dirty = true; }
    return best;
  }
  function release(tid, uid, pauseMs = 20000) {
    const ro = rosters.get(tid); if (!ro) return;
    const p = ro.list.find((x) => x.uid === uid); if (!p) return;
    p.inRoom = false; p.busyUntil = Date.now() + pauseMs; ro.dirty = true;
  }
  /** Итог партии живого игрока с фантомом. */
  function settle(tid, uid, { result, plies, oppRating }) {
    const ro = rosters.get(tid); if (!ro) return null;
    const p = ro.list.find((x) => x.uid === uid); if (!p) return null;
    applyResult(p, result, plies, oppRating);
    release(tid, uid, 8000 + Math.floor(Math.random() * 20000));
    return p;
  }

  /** Итоговые места: живые игроки и фантомы в одном зачёте. */
  async function finalize(t, realPlayers) {
    const ro = await ensure(t);
    if (!ro) return { real: Engine.finalPlaces(realPlayers) };
    for (const p of ro.list) if (p.pending) { applyResult(p, p.pending.result, p.pending.plies, p.pending.oppRating); p.pending = null; }
    const all = realPlayers.concat(await players(t, Number.MAX_SAFE_INTEGER));
    const places = Engine.finalPlaces(all);
    const byUid = new Map(places.map((x) => [x.uid, x.place]));
    for (const p of ro.list) { p.place = byUid.get(p.uid) || null; p.inRoom = false; p.pending = null; }
    ro.dirty = true; await flush(t.id);
    return { real: places.filter((x) => !isPhantomUid(x.uid)) };
  }

  return { eligible, ensure, players, count, tick, takeFor, release, settle, finalize, isPhantomUid, busyCount, flush };
}

module.exports = { create };
