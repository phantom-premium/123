// Фантомы-участники турнира: число 20–40, постепенная запись, партии между собой, итоговые места.
const test = require("node:test");
const assert = require("node:assert");
const Engine = require("../tournament-engine");
const Phantom = require("../phantom");
const TPmod = require("../tournament-phantoms");

const kv = new Map();
const storage = { kvGet: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)) : null), kvSet: async (k, v) => { kv.set(k, JSON.stringify(v)); } };
const TP = TPmod.create({ storage, names: Phantom.NAMES, modes: { get: () => ({ base: 180, inc: 2 }) } });
const mk = (id, startsAt) => ({ id, stage: "single", status: "registration", startsAt, durationMin: 30, tc: "blitz_3_2" });

test("число фантомов 20–40 и они записываются постепенно", async () => {
  for (const id of ["nightly-2026-12-22", "nightly-2026-12-24", "nightly-2026-12-26", "t_abc", "t_xyz"]) {
    const t = mk(id, Date.now() + 24 * 3600 * 1000);
    const all = await TP.players(t, Number.MAX_SAFE_INTEGER);
    assert.ok(all.length >= 20 && all.length <= 40, `${id}: ${all.length}`);
    assert.equal(new Set(all.map((p) => p.name)).size, all.length, "имена не повторяются");
  }
  const t = mk("nightly-x", Date.now() + 3 * 3600 * 1000);
  const early = await TP.count(t, t.startsAt - 40 * 3600 * 1000), late = await TP.count(t, t.startsAt - 6 * 60 * 1000);
  assert.ok(early < late, "ближе к старту участников больше");
});

test("не-single турнир фантомов не получает", async () => {
  const t = { ...mk("cup-q", Date.now()), stage: "qualifier" };
  assert.equal(await TP.count(t), 0);
});

test("во время арены фантомы играют, очки растут, места считаются вместе с живыми", async () => {
  const start = Date.now() - 2 * 60 * 1000;
  const t = { ...mk("nightly-run", start), status: "running" };
  let now = start + 60 * 1000;
  for (let i = 0; i < 400; i++) { now += 5000; if (now >= Engine.endsAt(t)) break; await TP.tick(t, now); }
  const rows = await TP.players(t, now);
  const played = rows.filter((p) => p.games > 0);
  assert.ok(played.length >= 15, "большинство фантомов сыграло: " + played.length);
  assert.ok(rows.every((p) => p.score >= 0 && p.wins + p.draws + p.losses === p.games));
  // живой игрок сыграл одну партию и выиграл
  const human = { uid: "u1", score: 2, games: 1, wins: 1, draws: 0, losses: 0, streak: 1, perf: 1200, joinedAt: start, place: null };
  const fin = await TP.finalize(t, [human]);
  assert.equal(fin.real.length, 1);
  assert.ok(fin.real[0].place >= 1 && fin.real[0].place <= played.length + 1);
  assert.ok((await TP.players(t, Number.MAX_SAFE_INTEGER)).filter((p) => p.games > 0).every((p) => p.place >= 1));
});

test("живому игроку подсаживается ближайший по рейтингу фантом; итог записывается", async () => {
  const start = Date.now() - 10 * 60 * 1000;
  const t = { ...mk("nightly-take", start), status: "running" };
  await TP.ensure(t);
  const now = start + 12 * 60 * 1000;
  const ph = TP.takeFor(t, 1300, now);
  assert.ok(ph && TP.isPhantomUid(ph.uid));
  assert.equal(TP.busyCount(t.id) >= 1, true);
  const before = ph.score;
  TP.settle(t.id, ph.uid, { result: "win", plies: 40, oppRating: 1300 });
  assert.equal(ph.score, before + Engine.WIN_POINTS);
  assert.equal(ph.inRoom, false);
});
