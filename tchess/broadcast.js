/* ============================================================
   РАССЫЛКИ ИЗ ТЕЛЕГРАМ-БОТА

   /admin в боте открывает админ-меню:
     1. «Создать рассылку» — админ присылает ЛЮБОЕ сообщение (текст, фото,
        фото с подписью, видео, гифка, документ, аудио, голосовое, кружок,
        стикер…). Бот копирует его получателям методом copyMessage — поэтому
        поддерживается всё, что умеет Telegram, и форматирование сохраняется.
     2. Выбор аудитории: все, нажавшие /start, или конкретные люди
        (список с галочками либо ввод @username / числового ID).
     3. Предпросмотр и кнопка «Запустить рассылку» — защищена паролем.

   Подписчики — это те, кто нажал /start (таблица bot_subscribers).
   Люди, нажавшие /start ДО появления этой функции, в базе не числятся —
   они добавятся, когда нажмут /start снова.

   Переменные окружения (необязательные):
     BROADCAST_PASSWORD — пароль запуска (по умолчанию phantom-admin)
     BOT_ADMIN_IDS      — Telegram-ID админов через запятую; если задано,
                          /admin открывается только им
   ============================================================ */
"use strict";

const crypto = require("crypto");

const PAGE_SIZE = 8;
const SEND_DELAY_MS = 50;            // ~20 сообщений/сек — безопасно для лимита Telegram (30/сек)
const MAX_PASSWORD_ATTEMPTS = 3;
const LOCK_MS = 10 * 60 * 1000;
const PROGRESS_EVERY_MS = 3000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();

function safeEqual(a, b) {
  return crypto.timingSafeEqual(sha(a), sha(b));
}

function setupBroadcast({ bot, storage, adminIds = [], password = "phantom-admin" }) {
  const admins = new Set(adminIds.map(String));
  const sessions = new Map();         // chatId -> состояние диалога
  const locks = new Map();            // chatId -> до какого времени заблокирован ввод пароля
  let running = null;                 // { stop: bool } — одна рассылка за раз

  const canUse = (userId) => admins.size === 0 || admins.has(String(userId));
  const sess = (chatId) => {
    if (!sessions.has(chatId)) sessions.set(chatId, { step: "idle", draft: null, audience: "all", selected: new Set(), page: 0, attempts: 0 });
    return sessions.get(chatId);
  };
  const reset = (chatId) => sessions.delete(chatId);

  const subName = (s) => (s.username ? "@" + s.username : "") || s.firstName || String(s.chatId);
  const subLabel = (s) => {
    const n = s.firstName || (s.username ? "@" + s.username : String(s.chatId));
    return n.length > 24 ? n.slice(0, 23) + "…" : n;
  };

  /* ---------- экраны ---------- */
  async function showMenu(chatId, extra = "") {
    const subs = await storage.listBotSubscribers();
    const text =
      "🛠 *Админ-меню бота*\n\n" +
      `Подписчиков (нажали /start): *${subs.length}*` +
      (extra ? "\n\n" + extra : "");
    return bot.sendMessage(chatId, text, {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: [
          [{ text: "📣 Создать рассылку", callback_data: "bc:new" }],
          [{ text: "✖ Закрыть", callback_data: "bc:close" }],
        ],
      },
    });
  }

  function summaryText(s, count) {
    const aud = s.audience === "all" ? "все подписчики" : `выбранные (${s.selected.size})`;
    return `📣 *Рассылка готова к запуску*\n\nАудитория: *${aud}*\nПолучателей: *${count}*\n\nВыше — предпросмотр сообщения.`;
  }

  async function recipientsFor(s) {
    const subs = await storage.listBotSubscribers();
    return s.audience === "all" ? subs : subs.filter((x) => s.selected.has(x.chatId));
  }

  async function askAudience(chatId) {
    const s = sess(chatId);
    s.step = "audience";
    return bot.sendMessage(chatId, "👥 Кому отправить?", {
      reply_markup: {
        inline_keyboard: [
          [{ text: "👥 Всем подписчикам", callback_data: "bc:aud:all" }],
          [{ text: "🎯 Выбрать конкретных", callback_data: "bc:aud:pick" }],
          [{ text: "✖ Отмена", callback_data: "bc:cancel" }],
        ],
      },
    });
  }

  async function showPicker(chatId, messageId) {
    const s = sess(chatId);
    s.step = "pick";
    const subs = await storage.listBotSubscribers();
    const pages = Math.max(1, Math.ceil(subs.length / PAGE_SIZE));
    s.page = Math.min(Math.max(0, s.page), pages - 1);
    const slice = subs.slice(s.page * PAGE_SIZE, (s.page + 1) * PAGE_SIZE);
    const rows = slice.map((u) => [{
      text: `${s.selected.has(u.chatId) ? "✅" : "▫️"} ${subLabel(u)}${u.username ? " · @" + u.username : ""}`,
      callback_data: "bc:t:" + u.chatId,
    }]);
    if (pages > 1) {
      rows.push([
        { text: "◀", callback_data: "bc:p:" + (s.page - 1) },
        { text: `${s.page + 1}/${pages}`, callback_data: "bc:noop" },
        { text: "▶", callback_data: "bc:p:" + (s.page + 1) },
      ]);
    }
    rows.push([{ text: "🔎 Ввести @username / ID", callback_data: "bc:ids" }]);
    rows.push([{ text: `Готово (выбрано: ${s.selected.size})`, callback_data: "bc:picked" }, { text: "✖ Отмена", callback_data: "bc:cancel" }]);
    const text = subs.length
      ? "🎯 Отметьте получателей. Можно также ввести @username или числовой ID."
      : "Пока никто не нажимал /start — выбирать некого.";
    const opts = { reply_markup: { inline_keyboard: rows } };
    if (messageId) {
      try { return await bot.editMessageText(text, { chat_id: chatId, message_id: messageId, ...opts }); } catch { /* «не изменилось» — не страшно */ return null; }
    }
    return bot.sendMessage(chatId, text, opts);
  }

  async function showConfirm(chatId) {
    const s = sess(chatId);
    const recipients = await recipientsFor(s);
    if (!recipients.length) {
      s.step = "audience";
      return bot.sendMessage(chatId, "⚠️ Получателей нет. Выберите аудиторию заново.", {
        reply_markup: { inline_keyboard: [[{ text: "👥 Всем", callback_data: "bc:aud:all" }, { text: "🎯 Выбрать", callback_data: "bc:aud:pick" }], [{ text: "✖ Отмена", callback_data: "bc:cancel" }]] },
      });
    }
    s.step = "confirm";
    // Предпросмотр: админ видит ровно то, что получат люди.
    try { await bot.copyMessage(chatId, s.draft.fromChat, s.draft.msgId); } catch (err) {
      return bot.sendMessage(chatId, "❌ Не удалось показать предпросмотр: " + describeErr(err));
    }
    return bot.sendMessage(chatId, summaryText(s, recipients.length), {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: [
          [{ text: "🚀 Запустить рассылку", callback_data: "bc:launch" }],
          [{ text: "✏️ Другое сообщение", callback_data: "bc:new" }, { text: "👥 Аудитория", callback_data: "bc:aud" }],
          [{ text: "✖ Отмена", callback_data: "bc:cancel" }],
        ],
      },
    });
  }

  function describeErr(err) {
    return (err && err.response && err.response.body && err.response.body.description) || (err && err.message) || "ошибка";
  }

  /* ---------- сама рассылка ---------- */
  async function runBroadcast(adminChat, draft, recipients) {
    const job = { stop: false };
    running = job;
    let sent = 0, blocked = 0, failed = 0, done = 0;
    const total = recipients.length;
    let progressMsg = null;
    let lastProgress = 0;
    const stopKb = { inline_keyboard: [[{ text: "⏹ Остановить", callback_data: "bc:stop" }]] };
    try {
      progressMsg = await bot.sendMessage(adminChat, `🚀 Рассылка идёт… 0/${total}`, { reply_markup: stopKb });
    } catch { /* без прогресса тоже работаем */ }

    for (const r of recipients) {
      if (job.stop) break;
      let attempt = 0;
      while (true) {
        try {
          await bot.copyMessage(r.chatId, draft.fromChat, draft.msgId);
          sent++;
          break;
        } catch (err) {
          const body = (err && err.response && err.response.body) || {};
          const code = body.error_code;
          if (code === 429 && attempt < 3) {          // слишком часто — ждём, сколько просит Telegram
            attempt++;
            await sleep(((body.parameters && body.parameters.retry_after) || 5) * 1000 + 500);
            continue;
          }
          if (code === 403 || (code === 400 && /chat not found|user is deactivated/i.test(body.description || ""))) {
            blocked++;                                  // человек заблокировал бота — больше не пишем
            try { await storage.setBotSubscriberBlocked(r.chatId, true); } catch { /* ignore */ }
          } else {
            failed++;
            console.error("⚠️ Рассылка:", r.chatId, describeErr(err));
          }
          break;
        }
      }
      done++;
      if (progressMsg && Date.now() - lastProgress > PROGRESS_EVERY_MS) {
        lastProgress = Date.now();
        bot.editMessageText(`🚀 Рассылка идёт… ${done}/${total}`, { chat_id: adminChat, message_id: progressMsg.message_id, reply_markup: stopKb }).catch(() => {});
      }
      await sleep(SEND_DELAY_MS);
    }

    running = null;
    const head = job.stop ? "⏹ Рассылка остановлена" : "✅ Рассылка завершена";
    const report = `${head}\n\nДоставлено: ${sent}\nЗаблокировали бота: ${blocked}\nОшибок: ${failed}\nОбработано: ${done} из ${total}`;
    if (progressMsg) bot.editMessageText(report, { chat_id: adminChat, message_id: progressMsg.message_id }).catch(() => bot.sendMessage(adminChat, report).catch(() => {}));
    else bot.sendMessage(adminChat, report).catch(() => {});
    return { sent, blocked, failed, done, total };
  }

  /* ---------- вход ---------- */
  bot.onText(/^\/admin(@\w+)?\s*$/, async (msg) => {
    if (msg.chat.type !== "private") return;
    if (!canUse(msg.from.id)) return bot.sendMessage(msg.chat.id, "Нет доступа.");
    reset(msg.chat.id);
    await showMenu(msg.chat.id);
  });

  /* ---------- кнопки ---------- */
  bot.on("callback_query", async (q) => {
    const data = String(q.data || "");
    if (!data.startsWith("bc:")) return;
    const chatId = q.message && q.message.chat.id;
    const answer = (text, alert) => bot.answerCallbackQuery(q.id, text ? { text, show_alert: Boolean(alert) } : {}).catch(() => {});
    if (!chatId || !canUse(q.from.id)) return answer("Нет доступа", true);
    const s = sess(chatId);
    const [, cmd, arg] = data.split(":");

    try {
      switch (cmd) {
        case "noop": return answer();
        case "close": reset(chatId); bot.deleteMessage(chatId, q.message.message_id).catch(() => {}); return answer();
        case "cancel": reset(chatId); await answer("Отменено"); return showMenu(chatId, "Рассылка отменена.");
        case "stop":
          if (running) { running.stop = true; return answer("Останавливаю…"); }
          return answer("Рассылка не запущена");
        case "new":
          if (running) return answer("Дождитесь окончания текущей рассылки", true);
          s.step = "content"; s.draft = null; s.audience = "all"; s.selected = new Set(); s.page = 0; s.attempts = 0;
          await answer();
          return bot.sendMessage(chatId,
            "📝 Пришлите сообщение для рассылки одним сообщением: текст, фото, фото с текстом, видео, гифку, документ, голосовое, кружок или стикер.\n\n" +
            "Форматирование и подпись сохранятся. Альбом из нескольких фото отправится только по одному — присылайте по одному сообщению.",
            { reply_markup: { inline_keyboard: [[{ text: "✖ Отмена", callback_data: "bc:cancel" }]] } });
        case "aud":
          if (arg === "all") { s.audience = "all"; await answer(); return showConfirm(chatId); }
          if (arg === "pick") { s.audience = "selected"; await answer(); return showPicker(chatId); }
          await answer(); return askAudience(chatId);
        case "t": {
          const id = Number(arg);
          if (s.selected.has(id)) s.selected.delete(id); else s.selected.add(id);
          await answer();
          return showPicker(chatId, q.message.message_id);
        }
        case "p": s.page = Number(arg) || 0; await answer(); return showPicker(chatId, q.message.message_id);
        case "ids":
          s.step = "ids";
          await answer();
          return bot.sendMessage(chatId, "🔎 Пришлите @username или числовые ID (несколько — через пробел, запятую или с новой строки). Подойдут только те, кто нажал /start.");
        case "picked":
          if (!s.selected.size) return answer("Никто не выбран", true);
          await answer(); return showConfirm(chatId);
        case "launch": {
          if (running) return answer("Рассылка уже идёт", true);
          if (!s.draft || s.step !== "confirm") return answer("Сначала создайте рассылку", true);
          const lockedUntil = locks.get(chatId) || 0;
          if (Date.now() < lockedUntil) return answer(`Слишком много попыток. Подождите ${Math.ceil((lockedUntil - Date.now()) / 60000)} мин.`, true);
          s.step = "password";
          await answer();
          return bot.sendMessage(chatId, "🔐 Введите пароль для запуска рассылки (сообщение с паролем будет удалено).",
            { reply_markup: { inline_keyboard: [[{ text: "✖ Отмена", callback_data: "bc:cancel" }]] } });
        }
        default: return answer();
      }
    } catch (err) {
      console.error("❌ broadcast callback:", describeErr(err));
      answer("Ошибка: " + describeErr(err), true);
    }
  });

  /* ---------- обычные сообщения админа в процессе диалога ---------- */
  bot.on("message", async (msg) => {
    if (!msg.chat || msg.chat.type !== "private" || !msg.from) return;
    const chatId = msg.chat.id;
    const s = sessions.get(chatId);
    if (!s || s.step === "idle" || !canUse(msg.from.id)) return;
    if (typeof msg.text === "string" && msg.text.startsWith("/")) return;   // команды обрабатываются отдельно

    try {
      if (s.step === "content") {
        s.draft = { fromChat: chatId, msgId: msg.message_id };
        s.audience = "all";
        return askAudience(chatId);
      }

      if (s.step === "ids") {
        const tokens = String(msg.text || "").split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
        const subs = await storage.listBotSubscribers();
        const found = [], missing = [];
        for (const t of tokens) {
          const u = /^\d+$/.test(t)
            ? subs.find((x) => x.chatId === Number(t))
            : subs.find((x) => x.username && x.username.toLowerCase() === t.replace(/^@/, "").toLowerCase());
          if (u) { s.selected.add(u.chatId); found.push(subName(u)); } else missing.push(t);
        }
        s.step = "pick";
        let text = found.length ? `✅ Добавлено: ${found.join(", ")}` : "Никого не нашёл.";
        if (missing.length) text += `\n⚠️ Не найдены (не нажимали /start): ${missing.join(", ")}`;
        await bot.sendMessage(chatId, text);
        return showPicker(chatId);
      }

      if (s.step === "password") {
        // Сообщение с паролем стираем из чата в любом случае.
        bot.deleteMessage(chatId, msg.message_id).catch(() => {});
        const ok = typeof msg.text === "string" && safeEqual(msg.text.trim(), password);
        if (!ok) {
          s.attempts++;
          if (s.attempts >= MAX_PASSWORD_ATTEMPTS) {
            locks.set(chatId, Date.now() + LOCK_MS);
            reset(chatId);
            return bot.sendMessage(chatId, "⛔ Неверный пароль. Запуск заблокирован на 10 минут.");
          }
          return bot.sendMessage(chatId, `❌ Неверный пароль. Осталось попыток: ${MAX_PASSWORD_ATTEMPTS - s.attempts}.`);
        }
        if (running) return bot.sendMessage(chatId, "Рассылка уже идёт.");
        const recipients = await recipientsFor(s);
        const draft = s.draft;
        reset(chatId);
        locks.delete(chatId);
        if (!recipients.length) return bot.sendMessage(chatId, "Получателей нет.");
        await bot.sendMessage(chatId, "🔓 Пароль принят. Запускаю рассылку.");
        runBroadcast(chatId, draft, recipients).catch((err) => {
          running = null;
          console.error("❌ Рассылка:", err.message);
          bot.sendMessage(chatId, "❌ Рассылка прервана: " + err.message).catch(() => {});
        });
      }
    } catch (err) {
      console.error("❌ broadcast message:", describeErr(err));
      bot.sendMessage(chatId, "❌ Ошибка: " + describeErr(err)).catch(() => {});
    }
  });

  /* ---------- блокировка/разблокировка бота пользователем ---------- */
  bot.on("my_chat_member", (u) => {
    try {
      if (!u.chat || u.chat.type !== "private") return;
      const status = u.new_chat_member && u.new_chat_member.status;
      if (status === "kicked") storage.setBotSubscriberBlocked(u.chat.id, true).catch(() => {});
      else if (status === "member") storage.setBotSubscriberBlocked(u.chat.id, false).catch(() => {});
    } catch { /* ignore */ }
  });

  return { runBroadcast, _sessions: sessions };
}

module.exports = { setupBroadcast };
