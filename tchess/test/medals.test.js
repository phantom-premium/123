// Медали, которые выдаёт админ: выдать, увидеть, забрать (JSON-хранилище).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "tchess-med-"));
delete process.env.DATABASE_URL; delete process.env.RENDER; delete process.env.NODE_ENV; delete process.env.RENDER_EXTERNAL_URL;
const S = require("../storage");

test("медаль выдаётся, виден у игрока, у другого — нет, и забирается", async () => {
  const a = await S.grantMedal({ uid: "u1", tier: "gold", title: "Победитель 2026", grantedBy: "admin" });
  await S.grantMedal({ uid: "u1", tier: "crystal", title: "Легенда" });
  await S.grantMedal({ uid: "u2", tier: "bronze", title: "Бронза" });
  const mine = await S.listUserMedals("u1");
  assert.deepStrictEqual(mine.map((m) => m.title), ["Победитель 2026", "Легенда"]);
  assert.strictEqual((await S.listUserMedals("u2")).length, 1);
  assert.strictEqual(await S.revokeMedal(a.id), true);
  assert.strictEqual(await S.revokeMedal(a.id), false, "повторно забрать нельзя");
  assert.deepStrictEqual((await S.listUserMedals("u1")).map((m) => m.title), ["Легенда"]);
  assert.strictEqual((await S.listUserMedals("u2")).length, 1, "у других ничего не пропало");
});
