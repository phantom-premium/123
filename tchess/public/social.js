/* ============================================================
   ДРУЗЬЯ · ПРОФИЛИ · ДОСТИЖЕНИЯ · ПРИГЛАШЕНИЯ
   Загружается после app.js и пользуется его глобальными функциями
   (authToken, sendWS, showToast, mountTcPicker, escapeHtml …).
   ============================================================ */
"use strict";

const SOC = { friends: null, ownProfile: null, inviteTo: null, invitePending: null, invitePopId: null, invitePopTimer: null, achQueue: [], achBusy: false };

const $id = (id) => document.getElementById(id);
const esc = (v) => escapeHtml(v);

async function sapi(method, url, body) {
  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch {}
    return { ok: res.ok, status: res.status, data: data || {} };
  } catch {
    return { ok: false, status: 0, data: { error: "network" } };
  }
}

function avatarHtml(name, size = "") {
  let h = 0;
  for (const ch of String(name || "?")) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const letter = esc(String(name || "?").trim().charAt(0).toUpperCase() || "?");
  return `<span class="mini-avatar ${size}" style="--h:${h}">${letter}</span>`;
}

function isLoggedIn() { return Boolean(isSyncedAccount && authToken); }

/* ---------------- ДРУЗЬЯ ---------------- */

function onFriendsPageShown() {
  const logged = isLoggedIn();
  $id("friendsGuest").hidden = logged;
  $id("friendsBody").hidden = !logged;
  if (logged) { loadFriends(); loadUsers(true); }
}

async function loadFriends() {
  if (!isLoggedIn()) return;
  const r = await sapi("GET", "/api/friends");
  if (!r.ok) return;
  SOC.friends = r.data;
  renderFriends();
}

function setFriendsBadge(n) {
  const b = $id("friendsBadge");
  if (!b) return;
  b.textContent = n;
  b.hidden = !n;
}

function playerRow(u, actionsHtml) {
  const dot = `<i class="online-dot ${u.online ? "on" : ""}" title="${u.online ? "в сети" : "не в сети"}"></i>`;
  return `
    <div class="friend-row" data-uid="${esc(u.uid)}" data-pid="${esc(u.publicId || "")}">
      <button class="friend-main" type="button" data-act="profile">
        ${avatarHtml(u.name)}
        <span class="friend-text">
          <span class="friend-name">${esc(u.name)} ${dot}</span>
          <span class="friend-meta">${u.rating != null ? "★ " + esc(u.rating) + " · " : ""}@${esc(u.publicId || "")}</span>
        </span>
      </button>
      <span class="friend-actions">${actionsHtml || ""}</span>
    </div>`;
}

function renderFriends() {
  const d = SOC.friends || { friends: [], incoming: [], outgoing: [] };
  setFriendsBadge(d.incoming.length);

  const pb = $id("friendPlateBadge");
  pb.hidden = !d.incoming.length;
  pb.textContent = d.incoming.length;

  $id("friendIncomingBlock").hidden = !d.incoming.length;
  $id("friendIncomingCount").textContent = d.incoming.length;
  $id("friendIncoming").innerHTML = d.incoming.map((u) =>
    playerRow(u, `<button class="btn btn-primary btn-sm" data-act="accept">Принять</button><button class="btn btn-ghost btn-sm" data-act="decline">✕</button>`)).join("");

  $id("friendCount").textContent = d.friends.length;
  $id("friendList").innerHTML = d.friends.length
    ? d.friends.map((u) => playerRow(u, `<button class="btn btn-secondary btn-sm" data-act="invite" ${u.online ? "" : "disabled"} title="${u.online ? "" : "Друг не в сети"}">${ico("swords")} Играть</button>`)).join("")
    : '<div class="empty-state">Пока никого. Найдите друга по @id ниже.</div>';

  $id("friendOutgoingBlock").hidden = !d.outgoing.length;
  $id("friendOutgoing").innerHTML = d.outgoing.map((u) =>
    playerRow(u, `<button class="btn btn-ghost btn-sm" data-act="cancel">Отозвать</button>`)).join("");

  renderOwnCard();
  renderUserList(); // статусы кнопок в общем списке зависят от друзей и заявок
}

/* ---------- плашка «Мои друзья» ---------- */
function setDrawer(open) {
  const deck = $id("friendsDeck");
  deck.classList.toggle("open", open);
  $id("friendsPlate").setAttribute("aria-expanded", String(open));
}

/* ---------- поиск по @id и список всех игроков (порциями) ---------- */
const USER_PAGE = 20;
const UB = { q: "", items: [], total: 0, offset: 0, effQ: "", notFound: false, loading: false, seq: 0 };

function moreLabel(left) {
  const n = left >= 100 ? Math.floor(left / 50) * 50 + "+" : String(left);
  return "Ещё " + n;
}

async function fetchUsers(q, offset) {
  return sapi("GET", `/api/users/browse?q=${encodeURIComponent(q)}&offset=${offset}&limit=${USER_PAGE}`);
}

// reset — начать список заново (новый запрос); иначе — догрузить следующую порцию.
async function loadUsers(reset) {
  if (!isLoggedIn()) return;
  const seq = ++UB.seq;
  const btn = $id("btnUserMore");
  if (reset) {
    UB.q = $id("friendSearch").value.trim();
    UB.offset = 0;
    UB.items = [];
    UB.notFound = false;
    UB.effQ = UB.q;
  }
  UB.loading = true;
  btn.disabled = true;
  let r = await fetchUsers(UB.effQ, UB.offset);
  if (seq !== UB.seq) return; // пришёл устаревший ответ
  // В поиске ничего нет — показываем всех игроков списком.
  if (reset && r.ok && UB.q && !r.data.total) {
    UB.notFound = true;
    UB.effQ = "";
    r = await fetchUsers("", 0);
    if (seq !== UB.seq) return;
  }
  UB.loading = false;
  btn.disabled = false;
  if (!r.ok) {
    if (reset) { $id("userList").innerHTML = ""; setUserNote("Не удалось загрузить список. Попробуйте ещё раз."); }
    else showToast("Не удалось загрузить ещё");
    return;
  }
  UB.items = UB.items.concat(r.data.users || []);
  UB.total = r.data.total || 0;
  UB.offset = UB.items.length;
  renderUserList();
}

function setUserNote(text) {
  const n = $id("userNote");
  n.hidden = !text;
  n.textContent = text || "";
}

function relationOf(u) {
  const d = SOC.friends;
  if (!d) return u.relation;
  if (d.friends.some((x) => x.uid === u.uid)) return "friends";
  if (d.incoming.some((x) => x.uid === u.uid)) return "request_received";
  if (d.outgoing.some((x) => x.uid === u.uid)) return "request_sent";
  return "none";
}

function renderUserList() {
  const list = $id("userList");
  if (!list) return;
  const searching = UB.q && !UB.notFound;
  $id("userListTitle").textContent = searching ? "Результаты поиска" : "Все игроки";
  const cnt = $id("userListCount");
  cnt.hidden = !UB.items.length && !UB.total;
  cnt.textContent = UB.total;

  if (UB.notFound) setUserNote(`По запросу «${UB.q}» никого не нашли. Вот все игроки:`);
  else if (!UB.items.length && !UB.loading && UB.seq) setUserNote(UB.q ? "" : "Других игроков пока нет.");
  else setUserNote("");

  list.innerHTML = UB.items.map((u) => playerRow(u, relationButtons({ ...u, relation: relationOf(u) }))).join("");

  const left = UB.total - UB.items.length;
  const btn = $id("btnUserMore");
  btn.hidden = left <= 0;
  if (left > 0) btn.textContent = moreLabel(left);
}

let friendSearchTimer = null;

function relationButtons(u) {
  switch (u.relation) {
    case "friends": return `<span class="tag">друзья</span>`;
    case "request_sent": return `<span class="tag">заявка отправлена</span>`;
    case "request_received": return `<button class="btn btn-primary btn-sm" data-act="accept">Принять</button>`;
    default: return `<button class="btn btn-primary btn-sm" data-act="add">＋ В друзья</button>`;
  }
}

const FRIEND_ERRORS = {
  user_not_found: "Игрок не найден", self: "Нельзя добавить самого себя",
  too_many_requests: "Слишком много исходящих заявок", friends_limit: "Достигнут лимит друзей",
};

async function friendAction(act, uid, name) {
  if (!isLoggedIn()) { showToast("Войдите в аккаунт"); return; }
  if (act === "profile") { openPlayerProfile(uid); return; }
  if (act === "invite") { openInvite(uid, name); return; }
  let r;
  if (act === "add") {
    r = await sapi("POST", "/api/friends/request", { uid });
    if (r.ok) showToast(r.data.status === "accepted" ? "Вы теперь друзья! 🎉" : r.data.status === "already_friends" ? "Вы уже друзья" : "Заявка отправлена");
  } else if (act === "accept" || act === "decline") {
    r = await sapi("POST", "/api/friends/respond", { uid, accept: act === "accept" });
    if (r.ok) showToast(act === "accept" ? "Вы теперь друзья! 🎉" : "Заявка отклонена");
  } else if (act === "cancel" || act === "remove") {
    r = await sapi("POST", "/api/friends/remove", { uid });
    if (r.ok) showToast(act === "remove" ? "Удалён из друзей" : "Заявка отозвана");
  }
  if (r && !r.ok) showToast(FRIEND_ERRORS[r.data.error] || "Не получилось, попробуйте ещё раз");
  await loadFriends(); // заодно перерисует кнопки в списке игроков
  // Открытая карточка игрока должна показать новое состояние.
  if (!$id("page-player").hidden && SOC.sheetUid === uid) openPlayerProfile(uid, true);
}

function bindFriendsPage() {
  $id("friendsPlate").addEventListener("click", () => setDrawer(!$id("friendsDeck").classList.contains("open")));
  $id("friendSearch").addEventListener("input", () => {
    clearTimeout(friendSearchTimer);
    friendSearchTimer = setTimeout(() => loadUsers(true), 300);
  });
  $id("friendSearch").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { clearTimeout(friendSearchTimer); loadUsers(true); e.target.blur(); }
  });
  $id("btnUserMore").addEventListener("click", () => { if (!UB.loading) loadUsers(false); });
  $id("page-friends").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    const row = e.target.closest(".friend-row");
    if (!btn || !row || btn.disabled) return;
    friendAction(btn.dataset.act, row.dataset.uid, row.querySelector(".friend-name")?.textContent.trim());
  });
}

/* ---------------- ПРОФИЛЬ ЛЮБОГО ИГРОКА ---------------- */

// Контекст для полосок прогресса «ещё не получено» — считаем из данных профиля.
function achievementCtx(p) {
  const mg = (m) => (p.modes[m] && p.modes[m].games) || 0;
  return {
    gamesPlayed: p.gamesPlayed, wins: p.wins, streak: p.streak, rating: p.rating, puzzles: p.puzzlesSolved, friends: p.friendsCount,
    bulletGames: mg("bullet"), blitzGames: mg("blitz"), rapidGames: mg("rapid"), classicGames: mg("classic"),
    modesPlayed: TModes.CATEGORY_ORDER.filter((m) => mg(m) >= 3).length,
  };
}

function achievementGrid(p, { onlyEarned = false, limit = 0 } = {}) {
  const earned = new Map(p.achievements.map((a) => [a.code, a.earnedAt]));
  const ctx = achievementCtx(p);
  let defs = TAchievements.CATALOG.slice();
  // Полученные — вперёд, самые свежие первыми.
  defs.sort((a, b) => (earned.has(b.code) - earned.has(a.code)) || ((earned.get(b.code) || 0) - (earned.get(a.code) || 0)));
  if (onlyEarned) defs = defs.filter((d) => earned.has(d.code));
  if (limit) defs = defs.slice(0, limit);
  return defs.map((d) => {
    const got = earned.has(d.code);
    const prog = !got ? TAchievements.progress(d, ctx) : null;
    const pct = prog ? Math.round((prog[0] / prog[1]) * 100) : 0;
    const when = got ? new Date(earned.get(d.code)).toLocaleDateString("ru-RU") : "";
    return `
      <div class="ach-item tier-${d.tier} ${got ? "got" : "locked"}" title="${esc(d.desc)}">
        <div class="ach-icon">${ico(d.icon)}</div>
        <div class="ach-name">${esc(d.name)}</div>
        <div class="ach-desc">${got ? esc(when) : esc(d.desc)}</div>
        ${prog ? `<div class="ach-bar"><i style="width:${pct}%"></i></div><div class="ach-prog">${prog[0]} / ${prog[1]}</div>` : ""}
      </div>`;
  }).join("");
}

function trophyHtml(t) {
  const tier = t.place === 1 ? "gold" : t.place === 2 ? "silver" : "bronze";
  const names = { 1: "Чемпион", 2: "Серебро", 3: "Бронза" };
  return `<div class="trophy-chip">${typeof cupSvg === "function" ? cupSvg(tier, 54) : "🏆"}<b>${names[t.place]}</b><span>${esc(t.title)}</span><span class="dim">${esc(t.subtitle || "")}</span></div>`;
}

/* ---------- общие кусочки оформления профиля ---------- */
const BACK_BTN = `<button class="pview-back" type="button" data-sheet-act="back" aria-label="Назад">‹</button>`;

// Плашки наград: «Победитель 2026» + мини-3D-медаль рядом. Это и награды Кубка, и медали, которые выдал админ.
let badgeSeq = 0;
const BADGE_FULL = 3; // столько наград — «плашками» с 3D-медалью, остальные — компактными чипами
function badgesHtml(trophies, medals) {
  const names = { 1: "Победитель", 2: "Серебро", 3: "Бронза" };
  const rank = { crystal: 0, gold: 1, silver: 2, bronze: 3 };
  const seen = new Map();
  for (const t of trophies || []) {
    const year = (String(t.title).match(/\b(20\d\d)\b/) || [])[1] || "";
    const label = `${names[t.place]}${year ? " " + year : ""}`;
    if (!seen.has(label) || seen.get(label).place > t.place) seen.set(label, { ...t, label });
  }
  // единый список; одинаковые награды (тот же тип и текст) схлопываем в «×N»
  const all = [];
  const add = (tier, label, title, at) => {
    const hit = all.find((x) => x.tier === tier && x.label === label);
    if (hit) { hit.n += 1; hit.at = Math.max(hit.at, at || 0); } else all.push({ tier, label, title, n: 1, at: at || 0 });
  };
  for (const m of medals || []) add(m.tier, m.title, m.title, m.createdAt);
  for (const t of seen.values()) add(t.place === 1 ? "gold" : t.place === 2 ? "silver" : "bronze", t.label, `${t.title} · ${t.subtitle || ""}`, 0);
  all.sort((x, y) => (rank[x.tier] ?? 9) - (rank[y.tier] ?? 9) || y.at - x.at);

  const cnt = (n) => (n > 1 ? `<b class="pf-x">×${n}</b>` : "");
  const mini = (tier) => (typeof medalMini === "function" ? medalMini(tier, 34, "pfm-" + (++badgeSeq)) : "🏅");
  const strip = (x) => `<div class="pf-badge tier-${esc(x.tier)}" title="${esc(x.title)}"><span>${esc(x.label)}${cnt(x.n)}</span>${mini(x.tier)}</div>`;
  const chip = (x) => `<span class="pf-chip tier-${esc(x.tier)}" title="${esc(x.title)}">${typeof cupSvg === "function" ? cupSvg(x.tier, 18) : ""}<em>${esc(x.label)}</em>${cnt(x.n)}</span>`;
  const head = all.slice(0, BADGE_FULL).map(strip).join("");
  const rest = all.slice(BADGE_FULL);
  if (!rest.length) return head;
  return head + `<details class="pf-more"><summary>Ещё ${rest.length} ${rest.length === 1 ? "награда" : "наград"}</summary><div class="pf-chips">${rest.map(chip).join("")}</div></details>`;
}

// Поставить 3D-медали в только что нарисованные плашки.
function mountBadges(root) { if (root && window.Cup3D) Cup3D.mount(root); }

function friendsStripHtml(list, total) {
  if (!list.length) return '<div class="pf-text dim">Пока нет друзей</div>';
  const shown = list.slice(0, 12);
  const more = Math.max(0, total - shown.length);
  return shown.map((f) => `<button class="pf-friend" type="button" data-open-profile="${esc(f.uid)}" title="${esc(f.name)}">${avatarHtml(f.name)}<span>${esc(f.name)}</span></button>`).join("")
    + (more ? `<span class="pf-friend more"><b>+${more}</b></span>` : "");
}

function profileSheetHtml(p) {
  const total = TAchievements.CATALOG.length;
  const modeCells = TModes.CATEGORY_ORDER.map((c) => {
    const m = p.modes[c];
    const k = TModes.CATEGORIES[c];
    return `<div class="mode-rating"><span class="mr-icon">${ico(k.icon)}</span><b>${m ? m.rating : "—"}</b><span class="mr-name">${k.name}</span><span class="mr-games">${m ? m.games + " парт." : "не играл"}</span></div>`;
  }).join("");

  // Правая кнопка сверху (по эскизу «+» — добавить в друзья) и действия внизу.
  let pill = `<span class="pf-top-gap"></span>`, actions = "";
  if (p.relation === "self") { /* без кнопок */ }
  else if (!isLoggedIn()) actions = `<div class="tag">Войдите, чтобы добавить в друзья</div>`;
  else if (p.relation === "friends") {
    pill = `<button class="pf-pill" data-sheet-act="invite" ${p.online ? "" : "disabled"} aria-label="Пригласить сыграть" title="${p.online ? "Пригласить сыграть" : "Не в сети"}">${ico("swords")}</button>`;
    actions = `<button class="btn btn-ghost" data-sheet-act="remove">Убрать из друзей</button>`;
  } else if (p.relation === "request_sent") {
    pill = `<span class="pf-pill muted">Отправлено</span>`;
    actions = `<button class="btn btn-ghost" data-sheet-act="cancel">Отозвать заявку</button>`;
  } else if (p.relation === "request_received") {
    pill = `<button class="pf-pill primary" data-sheet-act="accept">Принять</button>`;
    actions = `<button class="btn btn-ghost" data-sheet-act="decline">Отклонить заявку</button>`;
  } else pill = `<button class="pf-pill primary" data-sheet-act="add" aria-label="Добавить в друзья" title="Добавить в друзья">＋</button>`;

  const badges = badgesHtml(p.trophies, p.medals);
  return `
    <div class="pf-hero">
      <div class="pf-top">${BACK_BTN}${pill}</div>
      <div class="pf-ring">${avatarHtml(p.name, "xl")}</div>
      <div class="pf-name">${esc(p.name)} <i class="online-dot ${p.online ? "on" : ""}" title="${p.online ? "в сети" : "не в сети"}"></i></div>
      <div class="pf-handle static">@${esc(p.publicId || "")}</div>
      <div class="pf-rating"><span class="pf-star">★</span>${esc(p.rating)}</div>
    </div>

    <div class="pf-sheet">
      ${badges ? `<div class="pf-badges">${badges}</div>` : ""}
      <div class="pf-card">
        <div class="pf-card-head">
          <span class="pf-id">Phantom ID · ${esc(p.publicId || "")}</span>
          <button class="pf-icon" type="button" data-sheet-act="copy" aria-label="Скопировать ID"><svg class="pf-copy-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/></svg></button>
        </div>
        <div class="pf-row">
          <div class="pf-label">О себе:</div>
          <div class="pf-text ${p.desc ? "" : "dim"}">${p.desc ? esc(p.desc) : "Пока ничего не рассказал(а)"}</div>
        </div>
        <div class="pf-row">
          <div class="pf-label">Друзья <span class="count-pill">${p.friendsCount}</span></div>
          <div class="pf-friends">${friendsStripHtml(p.friends || [], p.friendsCount)}</div>
        </div>
      </div>
      ${actions ? `<div class="sheet-actions">${actions}</div>` : ""}

      <div class="sheet-title">Рейтинг по режимам</div>
      <div class="mode-rating-grid">${modeCells}</div>

      <div class="sheet-title">Статистика</div>
      <div class="stat-row stat-row-4">
        <div class="stat-card"><span class="stat-num">${p.gamesPlayed}</span><span class="stat-label">партий</span></div>
        <div class="stat-card"><span class="stat-num">${p.wins}</span><span class="stat-label">побед</span></div>
        <div class="stat-card"><span class="stat-num">${p.puzzlesSolved}</span><span class="stat-label">задач</span></div>
        <div class="stat-card"><span class="stat-num">${p.friendsCount}</span><span class="stat-label">друзей</span></div>
      </div>

      ${p.tournaments.length ? `<div class="sheet-title">Турниры</div>${p.tournaments.map((t) => `
        <div class="t-line"><span>${esc(t.title)} · ${esc(t.subtitle || "")}</span><b>${t.place ? t.place + " место" : t.status === "finished" ? "—" : "идёт"} · ${t.score} оч.</b></div>`).join("")}` : ""}

      <div class="sheet-title">Достижения <span class="count-pill">${p.achievements.length} / ${total}</span></div>
      <div class="ach-grid ach-grid-full">${achievementGrid(p)}</div>
    </div>`;
}

async function openPlayerProfile(idOrUid, silent = false) {
  if (!silent) {
    showPlayerPage();
    $id("profileSheet").innerHTML = `<div class="pf-top pf-top-solo">${BACK_BTN}</div><div class="empty-state">Загружаем профиль…</div>`;
  }
  const r = await sapi("GET", "/api/profile/" + encodeURIComponent(idOrUid));
  if (!r.ok) {
    $id("profileSheet").innerHTML = `<div class="pf-top pf-top-solo">${BACK_BTN}</div><div class="empty-state">Профиль не найден.</div>`;
    return;
  }
  SOC.sheetUid = r.data.uid;
  SOC.sheetName = r.data.name;
  SOC.sheetPid = r.data.publicId;
  $id("profileSheet").innerHTML = profileSheetHtml(r.data);
  mountBadges($id("profileSheet"));
}

// Профиль игрока — отдельная страница. Запоминаем, откуда пришли, чтобы «Назад» вернул туда же.
function showPlayerPage() {
  const cur = document.querySelector(".page:not([hidden])");
  if (cur && cur.dataset.page !== "player") SOC.returnPage = cur.dataset.page;
  document.querySelectorAll(".page").forEach((p) => { p.hidden = p.dataset.page !== "player"; });
  window.scrollTo(0, 0);
}
function closePlayerPage() { switchPage(SOC.returnPage || "home"); }

async function copyPublicId(pid) {
  try { await navigator.clipboard.writeText(pid || ""); showToast("Phantom ID скопирован — отправьте его другу"); } catch { showToast("ID: " + pid); }
}

function bindProfileSheet() {
  $id("profileSheet").addEventListener("click", (e) => {
    const open = e.target.closest("[data-open-profile]");
    if (open) { openPlayerProfile(open.dataset.openProfile); return; }
    const b = e.target.closest("[data-sheet-act]");
    if (!b || b.disabled) return;
    const act = b.dataset.sheetAct;
    if (act === "back") { closePlayerPage(); return; }
    if (act === "copy") { copyPublicId(SOC.sheetPid); return; }
    if (act === "invite") { openInvite(SOC.sheetUid, SOC.sheetName); return; }
    friendAction(act, SOC.sheetUid, SOC.sheetName);
  });
}

/* ---------------- ВЛАДЕЛЕЦ: блок на странице «Профиль» ---------------- */

async function renderProfileExtra() {
  const box = $id("profileExtra");
  if (!box) return;
  if (!isLoggedIn() || !profile.uid) { box.hidden = true; $id("btnMyPublic").hidden = true; $id("profileCard").hidden = true; $id("profileBadges").hidden = true; return; }
  $id("btnMyPublic").hidden = false;
  const r = await sapi("GET", "/api/profile/" + encodeURIComponent(profile.uid));
  if (!r.ok) return;
  const p = r.data;
  SOC.ownProfile = p;
  box.hidden = false;
  const bd = badgesHtml(p.trophies, p.medals);
  $id("profileBadges").innerHTML = bd;
  $id("profileBadges").hidden = !bd;
  mountBadges($id("profileBadges"));
  renderOwnCard();
  $id("profileModes").innerHTML = TModes.CATEGORY_ORDER.map((c) => {
    const m = p.modes[c], k = TModes.CATEGORIES[c];
    return `<div class="mode-rating"><span class="mr-icon">${ico(k.icon)}</span><b>${m ? m.rating : "—"}</b><span class="mr-name">${k.name}</span><span class="mr-games">${m ? m.games + " парт." : "не играл"}</span></div>`;
  }).join("");
  $id("profileAchCount").textContent = `${p.achievements.length} из ${TAchievements.CATALOG.length}`;
  $id("profileAch").innerHTML = p.achievements.length
    ? achievementGrid(p, { onlyEarned: true, limit: 6 })
    : '<div class="empty-state">Сыграйте первую партию — и достижения посыплются 🎖</div>';
}

// Карточка «@ID · О себе · Друзья» на своём профиле.
function renderOwnCard() {
  const card = $id("profileCard");
  if (!card) return;
  const logged = isLoggedIn() && profile.uid;
  card.hidden = !logged;
  if (!logged) return;
  $id("profileIdLine").textContent = profile.phantomId || "Phantom ID";
  const bio = $id("profileBio");
  bio.textContent = profile.desc || "Пока пусто. Нажмите ✎ на аватаре, чтобы рассказать о себе.";
  bio.classList.toggle("dim", !profile.desc);
  const fr = SOC.friends ? SOC.friends.friends : (SOC.ownProfile && SOC.ownProfile.friends) || [];
  const total = SOC.friends ? SOC.friends.friends.length : (SOC.ownProfile ? SOC.ownProfile.friendsCount : 0);
  $id("profileFriendsCount").textContent = total;
  $id("profileFriends").innerHTML = friendsStripHtml(fr, total);
}

function bindOwnerBlock() {
  $id("btnMyPublic").addEventListener("click", () => profile.uid && openPlayerProfile(profile.uid));
  $id("btnAllAch").addEventListener("click", () => profile.uid && openPlayerProfile(profile.uid));
  $id("profilePhantomId").addEventListener("click", () => copyPublicId(profile.publicId));
  $id("btnCopyId").addEventListener("click", () => copyPublicId(profile.publicId));
  $id("pvMain").addEventListener("click", (e) => {
    const f = e.target.closest("[data-open-profile]");
    if (f) openPlayerProfile(f.dataset.openProfile);
  });
  // Каждый раз, когда обновляется экран профиля, обновляем и наш блок.
  const base = refreshProfileUI;
  refreshProfileUI = function () { base(); renderProfileExtra(); renderOwnCard(); };
}

/* ---------------- ПОЛУЧЕНИЕ ДОСТИЖЕНИЙ (всплывашка) ---------------- */

function pumpAchievements() {
  if (SOC.achBusy || !SOC.achQueue.length) return;
  SOC.achBusy = true;
  const def = TAchievements.get(SOC.achQueue.shift());
  const pop = $id("achPop");
  if (!def) { SOC.achBusy = false; pumpAchievements(); return; }
  pop.innerHTML = `<div class="ach-pop-card tier-${def.tier}"><span class="ach-pop-icon">${ico(def.icon)}</span><div><div class="ach-pop-title">Новое достижение!</div><div class="ach-pop-name">${esc(def.name)}</div></div></div>`;
  pop.hidden = false;
  pop.classList.add("show");
  setTimeout(() => {
    pop.classList.remove("show");
    setTimeout(() => { pop.hidden = true; SOC.achBusy = false; pumpAchievements(); }, 300);
  }, 3200);
}

/* ---------------- ПРИГЛАШЕНИЕ СЫГРАТЬ ---------------- */

function openInvite(uid, name) {
  if (!isLoggedIn()) { showToast("Войдите в аккаунт"); return; }
  if (gameActive) { showToast("Сначала завершите текущую партию"); return; }
  SOC.inviteTo = uid;
  SOC.invitePending = null;
  $id("inviteTitle").textContent = `Пригласить: ${name || "друг"}`;
  mountTcPicker($id("invitePicker"));
  const send = $id("btnInviteSend");
  send.disabled = false;
  send.textContent = "Отправить приглашение";
  $id("inviteOverlay").hidden = false;
}

function closeInviteOverlay() {
  if (!$id("inviteOverlay") || $id("inviteOverlay").hidden) return;
  $id("inviteOverlay").hidden = true;
  SOC.inviteTo = null;
  SOC.invitePending = null;
}

function bindInviteOverlay() {
  $id("btnInviteSend").addEventListener("click", () => {
    if (!SOC.inviteTo) return;
    $id("btnInviteSend").disabled = true;
    $id("btnInviteSend").textContent = "Отправляем…";
    sendWhenOpen({ type: "invite_send", toUid: SOC.inviteTo, tc: tcSelection });
  });
  $id("btnInviteCancel").addEventListener("click", () => {
    if (SOC.invitePending) sendWS({ type: "invite_cancel", inviteId: SOC.invitePending });
    closeInviteOverlay();
  });
}

function hideInvitePop() {
  clearInterval(SOC.invitePopTimer);
  SOC.invitePopId = null;
  const pop = $id("invitePop");
  if (pop) { pop.hidden = true; pop.innerHTML = ""; }
}

function showInvitePop(msg) {
  hideInvitePop();
  SOC.invitePopId = msg.inviteId;
  const pop = $id("invitePop");
  const tc = msg.tc;
  pop.innerHTML = `
    <div class="invite-card">
      <div class="invite-who">${avatarHtml(msg.from.name)}<div><b>${esc(msg.from.name)}</b> зовёт вас сыграть
        <div class="invite-tc">${ico(tc.category.icon)} ${esc(tc.category.name)} ${esc(tc.label)} · товарищеская</div></div></div>
      <div class="invite-btns">
        <button class="btn btn-primary btn-sm" id="btnInvAccept">Принять</button>
        <button class="btn btn-ghost btn-sm" id="btnInvDecline">Отказаться</button>
      </div>
      <div class="invite-timer"><i id="invTimerBar"></i></div>
    </div>`;
  pop.hidden = false;
  const total = Math.max(1000, msg.expiresAt - Date.now());
  const bar = $id("invTimerBar");
  SOC.invitePopTimer = setInterval(() => {
    const left = msg.expiresAt - Date.now();
    if (left <= 0) { hideInvitePop(); return; }
    bar.style.width = Math.round((left / total) * 100) + "%";
  }, 250);
  $id("btnInvAccept").addEventListener("click", () => {
    if (gameActive) { showToast("Сначала завершите текущую партию"); return; }
    sendWS({ type: "invite_accept", inviteId: msg.inviteId });
    hideInvitePop();
  });
  $id("btnInvDecline").addEventListener("click", () => {
    sendWS({ type: "invite_decline", inviteId: msg.inviteId });
    hideInvitePop();
  });
  if (navigator.vibrate) { try { navigator.vibrate(120); } catch {} }
}

const INVITE_ERRORS = {
  not_friends: "Приглашать можно только друзей", offline: "Друг сейчас не в сети", busy: "Вы или друг уже играете партию",
  not_authed: "Войдите в аккаунт", expired: "Приглашение уже недействительно", sender_gone: "Друг уже ушёл", self: "Это вы 🙂",
};

/* ---------------- СООБЩЕНИЯ СЕРВЕРА ---------------- */

function handleSocialWS(msg) {
  switch (msg.type) {
    case "auth_ok":
      loadFriends(); // обновить счётчик заявок на значке
      return true;
    case "friend_request":
      showToast(`👋 ${msg.from.name} хочет дружить`, 3600);
      loadFriends();
      return true;
    case "friend_accepted":
      showToast(`🤝 ${msg.from.name} теперь ваш друг`, 3200);
      loadFriends();
      return true;
    case "medal":
      showToast(`🏅 Вам выдали медаль: ${msg.title}`, 4200);
      renderProfileExtra();
      return true;
    case "achievements":
      SOC.achQueue.push(...msg.codes);
      pumpAchievements();
      renderProfileExtra();
      return true;
    case "invite_sent":
      SOC.invitePending = msg.inviteId;
      $id("btnInviteSend").textContent = "Ждём ответа…";
      return true;
    case "invite_received":
      showInvitePop(msg);
      return true;
    case "invite_closed":
      if (SOC.invitePopId === msg.inviteId) hideInvitePop();
      return true;
    case "invite_declined":
      closeInviteOverlay();
      showToast(`${msg.name} отказался от партии`);
      return true;
    case "invite_expired":
      closeInviteOverlay();
      showToast("Друг не ответил на приглашение");
      return true;
    case "invite_error":
      closeInviteOverlay();
      showToast(INVITE_ERRORS[msg.reason] || "Не удалось отправить приглашение");
      return true;
  }
  return false;
}

document.addEventListener("DOMContentLoaded", () => {
  bindFriendsPage();
  bindProfileSheet();
  bindOwnerBlock();
  bindInviteOverlay();
  renderProfileExtra();
});
