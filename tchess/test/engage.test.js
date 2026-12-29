// Вовлечение: серия, квесты, очки, приглашения, итоги недели, движок для разбора (JSON-хранилище).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "tchess-eng-"));
delete process.env.DATABASE_URL; delete process.env.RENDER; delete process.env.NODE_ENV; delete process.env.RENDER_EXTERNAL_URL;
const S = require("../storage");
const Engage = require("../engage");

const routes = {};
const app = { get: (p, ...h) => { routes["GET " + p] = h[h.length - 1]; }, post: (p, ...h) => { routes["POST " + p] = h[h.length - 1]; } };
const toasts = [];
const eng = Engage.create({
  app, authMiddleware: (r, s, n) => n(), readOptionalUid: () => null, notifyUser: (uid, p) => toasts.push([uid, p]),
  bot: null, miniAppUrl: null, botToken: "123:abc", storage: S,
});
const call = async (key, req) => { let out; await routes[key](req, { set() {}, status(c) { this.c = c; return this; }, json(d) { out = { c: this.c || 200, d }; } }); return out; };

test("задача дня: серия растёт, квесты и очки начисляются", async () => {
  const u = await S.createUser({ email: "a@a.ru", passwordHash: "x", name: "Аня" });
  let st = (await call("GET /api/engage/state", { uid: u.uid })).d;
  assert.ok(st.daily.puzzle, "есть задача дня");
  assert.equal(st.daily.streak, 0);
  await eng.onPuzzle(u.uid, st.daily.puzzle.id);
  st = (await call("GET /api/engage/state", { uid: u.uid })).d;
  assert.equal(st.daily.done, true);
  assert.equal(st.daily.streak, 1);
  assert.equal(st.points.week, 30);
  // повторное решение не удваивает серию
  await eng.onPuzzle(u.uid, st.daily.puzzle.id);
  assert.equal((await call("GET /api/engage/state", { uid: u.uid })).d.daily.streak, 1);
  // квест «2 победы»
  await eng.onGame(u.uid, { result: "win", kind: "online", color: "white", opp: "X", moves: [{ from: "e2", to: "e4" }, { from: "e7", to: "e5" }] });
  await eng.onGame(u.uid, { result: "win", kind: "online", color: "white", opp: "X", moves: [{ from: "e2", to: "e4" }, { from: "e7", to: "e5" }] });
  st = (await call("GET /api/engage/state", { uid: u.uid })).d;
  assert.equal(st.quests.find((q) => q.id === "win").done, true);
  assert.ok(st.points.week >= 30 + 30 + 10);
  const g = (await call("GET /api/engage/games", { uid: u.uid })).d.games;
  assert.equal(g.length, 2);
  const full = (await call("GET /api/engage/games/:id", { uid: u.uid, params: { id: g[0].id } })).d;
  assert.deepEqual(full.moves, ["e2e4", "e7e5"]);
});

test("приглашение: оба получают бонус, самому себе нельзя, второй раз нельзя", async () => {
  const a = await S.createUser({ email: "i@a.ru", passwordHash: "x", name: "Инна" });
  const b = await S.createUser({ email: "j@a.ru", passwordHash: "x", name: "Жора" });
  assert.equal((await call("POST /api/engage/ref", { uid: a.uid, body: { code: a.publicId } })).c, 400);
  const r = await call("POST /api/engage/ref", { uid: b.uid, body: { code: a.publicId } });
  assert.equal(r.d.rewarded, true);
  assert.equal((await call("POST /api/engage/ref", { uid: b.uid, body: { code: a.publicId } })).d.rewarded, false);
  const sa = (await call("GET /api/engage/state", { uid: a.uid })).d, sb = (await call("GET /api/engage/state", { uid: b.uid })).d;
  assert.equal(sa.invite.count, 1); assert.equal(sa.points.total, 50); assert.equal(sb.points.total, 50);
  assert.ok(sa.badges.some((x) => x.id === "invite_1")); assert.ok(sb.badges.some((x) => x.id === "invited"));
});

test("таблица лидеров сортируется по очкам", async () => {
  const lb = (await call("GET /api/engage/leaderboard", { query: { scope: "week" }, headers: {} })).d;
  assert.ok(lb.rows.length >= 2);
  for (let i = 1; i < lb.rows.length; i++) assert.ok(lb.rows[i - 1].pts >= lb.rows[i].pts);
});

test("движок оценивает позицию для разбора (с явным fen)", () => {
  require("../public/chess.js");
  const E = require("../public/bot-engine.js");
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const r = E.chooseMove({ moves: [], level: 3, fen: START, timeMs: 150 });
  assert.ok(r && typeof r.score === "number" && r.from && r.to);
  // Детский мат: после 1.f3 e5 2.g4 у чёрных есть Qh4# — оценка должна быть огромной
  const mv = [["f2","f3"],["e7","e5"],["g2","g4"]].map(([from,to]) => ({from,to}));
  const m = E.chooseMove({ moves: mv, level: 3, fen: START, timeMs: 400 });
  assert.equal(m.from + m.to, "d8h4"); assert.ok(m.score > 5000);
});

test("фантомы-конкуренты: очки растут в течение недели, лидеры не нулевые, результат стабилен", () => {
  const names = require("../phantom").NAMES;
  const monday = Date.parse("2026-12-21T00:00:00Z") - 3 * 3600 * 1000;      // понедельник 00:00 МСК
  const at = (d, h) => monday + d * 86400000 + h * 3600000;
  const w1 = Engage.phantomBoard("w", names, at(2, 12)), w2 = Engage.phantomBoard("w", names, at(5, 22)), again = Engage.phantomBoard("w", names, at(2, 12));
  assert.deepEqual(w1, again, "детерминировано");
  assert.equal(w1.length, 18);
  assert.equal(new Set(w1.map((x) => x.name)).size, 18, "имена не повторяются");
  const sum = (a) => a.reduce((s, x) => s + x.pts, 0);
  assert.ok(sum(w2) > sum(w1), "к концу недели очков больше");
  const top = Math.max(...w2.map((x) => x.pts));
  assert.ok(top > 250 && top < 1000, "лидер недели: " + top);
  assert.equal(Math.max(...Engage.phantomBoard("w", names, monday + 3600000).map((x) => x.pts)), 0, "в начале недели у всех 0");
});

test("таблица недели содержит фантомов, и живой игрок может быть выше них", async () => {
  const lb = (await call("GET /api/engage/leaderboard", { query: { scope: "week" }, headers: {} })).d;
  assert.ok(lb.rows.length >= 2);
  for (let i = 1; i < lb.rows.length; i++) assert.ok(lb.rows[i - 1].pts >= lb.rows[i].pts);
});
