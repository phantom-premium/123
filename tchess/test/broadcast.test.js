// Рассылки: админ-меню в боте, выбор аудитории, пароль, доставка (бот подменён заглушкой).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "tchess-bc-"));
delete process.env.DATABASE_URL; delete process.env.RENDER; delete process.env.NODE_ENV; delete process.env.RENDER_EXTERNAL_URL;

const storage = require("../storage");
const { setupBroadcast } = require("../broadcast");

function makeBot() {
  const handlers = { text: [], on: {} };
  const log = { sent: [], copies: [], deleted: [], edits: [] };
  const bot = {
    onText: (re, fn) => handlers.text.push([re, fn]),
    on: (ev, fn) => { (handlers.on[ev] = handlers.on[ev] || []).push(fn); },
    sendMessage: async (chatId, text, opts) => { log.sent.push({ chatId, text, opts }); return { message_id: log.sent.length + 1000 }; },
    editMessageText: async (text, o) => { log.edits.push({ text, o }); return {}; },
    deleteMessage: async (c, m) => { log.deleted.push([c, m]); return true; },
    answerCallbackQuery: async () => true,
    copyMessage: async (to, from, id) => {
      if (bot.failFor && bot.failFor[to]) { const e = new Error("x"); e.response = { body: bot.failFor[to] }; throw e; }
      log.copies.push([to, from, id]); return {};
    },
  };
  const emit = async (ev, arg) => { for (const fn of handlers.on[ev] || []) await fn(arg); };
  const cmd = async (text, chatId = 1, from = 1) => {
    const msg = { chat: { id: chatId, type: "private" }, from: { id: from }, text, message_id: 1 };
    for (const [re, fn] of handlers.text) if (re.test(text)) await fn(msg);
  };
  const say = (text, id = 50, chatId = 1) => emit("message", { chat: { id: chatId, type: "private" }, from: { id: chatId }, text, message_id: id });
  const press = (data, chatId = 1) => emit("callback_query", { id: "q", data, from: { id: chatId }, message: { chat: { id: chatId }, message_id: 7 } });
  return { bot, log, cmd, say, press };
}

test("подписчики: сохраняются, повторный /start не дублирует, блокировка снимается", async () => {
  await storage.upsertBotSubscriber({ chatId: 11, username: "a", firstName: "A" });
  await storage.upsertBotSubscriber({ chatId: 11, username: "a2", firstName: "A" });
  await storage.upsertBotSubscriber({ chatId: 12, username: null, firstName: "B" });
  await storage.upsertBotSubscriber({ chatId: 13, username: "c", firstName: "C" });
  assert.strictEqual((await storage.listBotSubscribers()).length, 3);
  await storage.setBotSubscriberBlocked(13, true);
  assert.strictEqual((await storage.listBotSubscribers()).length, 2);
  assert.strictEqual((await storage.listBotSubscribers({ includeBlocked: true })).length, 3);
  await storage.upsertBotSubscriber({ chatId: 13, username: "c", firstName: "C" });
  assert.strictEqual((await storage.listBotSubscribers()).length, 3);
});

test("весь сценарий: пароль защищает запуск, неверный пароль ничего не отправляет", async () => {
  const { bot, log, cmd, say, press } = makeBot();
  setupBroadcast({ bot, storage, password: "phantom-admin" });
  await cmd("/admin");
  await press("bc:new");
  await say("Привет всем!", 77);
  await press("bc:aud:all");
  await press("bc:launch");
  await say("неверный", 90);
  assert.strictEqual(log.copies.filter((c) => c[0] !== 1).length, 0, "до верного пароля рассылки нет");
  assert.ok(log.deleted.some((d) => d[1] === 90), "сообщение с паролем удалено");
  await say("phantom-admin", 91);
  await new Promise((r) => setTimeout(r, 400));
  const delivered = log.copies.filter((c) => c[0] !== 1).map((c) => c[0]).sort();
  assert.deepStrictEqual(delivered, [11, 12, 13]);
  assert.ok(log.copies.every((c) => c[2] === 77));
});

test("три неверных пароля — блокировка запуска", async () => {
  const { bot, log, cmd, say, press } = makeBot();
  setupBroadcast({ bot, storage, password: "phantom-admin" });
  await cmd("/admin", 2, 2);
  await press("bc:new", 2); await say("текст", 10, 2); await press("bc:aud:all", 2); await press("bc:launch", 2);
  for (const p of ["a", "b", "c"]) await say(p, 20, 2);
  assert.ok(log.sent.some((m) => /заблокирован/.test(m.text)));
  await say("phantom-admin", 21, 2);
  assert.strictEqual(log.copies.filter((c) => c[0] !== 2).length, 0);
});

test("выбранные получатели: по кнопкам и по @username/ID; чужие не получают", async () => {
  const { bot, log, cmd, say, press } = makeBot();
  setupBroadcast({ bot, storage, password: "p" });
  await cmd("/admin", 3, 3);
  await press("bc:new", 3); await say("фото", 5, 3);
  await press("bc:aud:pick", 3);
  await press("bc:t:11", 3);
  await press("bc:ids", 3);
  await say("@C, 12, @nobody", 6, 3);
  await press("bc:picked", 3);
  await press("bc:launch", 3);
  await say("p", 7, 3);
  await new Promise((r) => setTimeout(r, 400));
  assert.deepStrictEqual(log.copies.filter((c) => c[0] !== 3).map((c) => c[0]).sort(), [11, 12, 13]);
  assert.ok(log.sent.some((m) => /nobody/.test(m.text)), "ненайденные показаны");
});

test("заблокировавший бота помечается и исключается из следующих рассылок", async () => {
  await storage.upsertBotSubscriber({ chatId: 21, username: "z", firstName: "Z" });
  const { bot, cmd, say, press } = makeBot();
  bot.failFor = { 21: { error_code: 403, description: "Forbidden: bot was blocked by the user" } };
  setupBroadcast({ bot, storage, password: "p" });
  await cmd("/admin", 4, 4);
  await press("bc:new", 4); await say("t", 5, 4); await press("bc:aud:all", 4); await press("bc:launch", 4); await say("p", 6, 4);
  await new Promise((r) => setTimeout(r, 600));
  assert.ok(!(await storage.listBotSubscribers()).some((s) => s.chatId === 21));
});

test("BOT_ADMIN_IDS: чужой не открывает меню", async () => {
  const { bot, log, cmd } = makeBot();
  setupBroadcast({ bot, storage, adminIds: ["999"], password: "p" });
  await cmd("/admin", 5, 5);
  assert.ok(log.sent.some((m) => /Нет доступа/.test(m.text)));
});
