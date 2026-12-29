/* Кубок Unicum: страница турнира, таблица арены, SVG-кубок, админ-вкладки «Турниры» и «База». */
"use strict";

const CUP = { id: null, poll: null, tick: null, detail: null, queued: false, tab: "cup" };
let cupSvgN = 0;

function cupSvg(tier = "gold", size = 96) {
  // Плоская SVG-медаль: запасной вариант, пока грузится 3D (или если нет WebGL).
  const P = {
    gold: ["#F6E3A1", "#C9A24B", "#8A6818", "#B3262E"], silver: ["#F1F4F8", "#AAB4C0", "#6E7885", "#2F5D8A"],
    bronze: ["#E9B084", "#C07A45", "#7E4A24", "#2F6B4F"], crystal: ["#E4F6FF", "#8FCDE8", "#3F8DB5", "#6FB7DA"],
  }[tier] || [];
  const id = "cg" + ++cupSvgN;
  const rim = tier === "crystal" ? "#E4C878" : P[0];
  return `<svg width="${size}" height="${size * 1.15}" viewBox="0 0 120 138" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${P[0]}"/><stop offset=".55" stop-color="${P[1]}"/><stop offset="1" stop-color="${P[2]}"/></linearGradient></defs>
    <path d="M38 2 L60 44 L52 52 L26 6 Z" fill="${P[3]}"/>
    <path d="M82 2 L60 44 L68 52 L94 6 Z" fill="${P[3]}" fill-opacity=".85"/>
    <circle cx="60" cy="60" r="6" fill="none" stroke="url(#${id})" stroke-width="3"/>
    <circle cx="60" cy="88" r="40" fill="url(#${id})"/>
    <circle cx="60" cy="88" r="40" fill="none" stroke="${rim}" stroke-width="3"/>
    <circle cx="60" cy="88" r="30" fill="${rim}" fill-opacity=".35" stroke="${rim}" stroke-width="1.5"/>
    <text x="60" y="102" text-anchor="middle" font-size="40" fill="#1E1A16" fill-opacity=".82">♞</text>
  </svg>`;
}

/* Слот под 3D-медаль: пока three.js не загрузился (или нет WebGL) внутри лежит обычный SVG. */
function cupSkel() {
  return '<svg class="cup-skel" aria-hidden="true"><rect class="bg" x="1%" y="1%" width="98%" height="98%" rx="14" ry="14" pathLength="100"/><rect x="1%" y="1%" width="98%" height="98%" rx="14" ry="14" pathLength="100"/></svg>';
}

/* Маленькая 3D-медаль для плашки в профиле: внутри сразу SVG, 3D подменяет её, когда загрузится. */
function medalMini(tier, size, key) {
  return `<span class="cup3d-slot sm medal-mini" data-tier="${tier}" data-key="${key}" data-spin="0" data-view="mini" style="width:${size}px;height:${Math.round(size * 1.11)}px">${cupSvg(tier, size)}</span>`;
}

function cupSlot(tier, size, key, spin) {
  return `<div class="cup3d-slot sm" data-tier="${tier}" data-key="${key}" data-spin="${spin ? 1 : 0}" style="width:${size}px;height:${Math.round(size * 1.11)}px">${cupSkel()}</div>`;
}

const fmtDur = (ms) => {
  ms = Math.max(0, ms); const s = Math.floor(ms / 1000), d = Math.floor(s / 86400);
  const p = (n) => String(n).padStart(2, "0");
  return (d ? d + "д " : "") + `${p(Math.floor(s % 86400 / 3600))}:${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}`;
};
const fmtWhen = (ms) => new Date(ms).toLocaleString("ru-RU", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const PHASE = { registration: "Регистрация открыта", live: "Идёт сейчас", finishing: "Доигрываются партии", finished: "Завершён", draft: "Черновик", cancelled: "Отменён" };

const CUP_ABOUT = `
  <details class="cup-about" OPEN>
    <summary>Как проходит Shahmatista Unicum Cup 2026</summary>
    <p>Зимний цифровой турнир в два этапа. Всё играется здесь, в приложении, а сервер сам ведёт часы и считает очки.</p>
    <div class="t-line"><span>❄️ Этап 1 · Снежная арена</span><b>60 мин · блиц 3+2 · все желающие</b></div>
    <div class="t-line"><span>🎿 Этап 2 · Финал «Хрустальный кубок»</span><b>50 мин · рапид 10+0 · топ-16</b></div>
    <p><b>Арена:</b> заходите в бой, когда хотите, сервер подбирает соперника. Победа — 2 очка, ничья — 1, поражение — 0. Две победы подряд включают «серию»: следующие победы стоят вдвое больше. Ничья короче 10 ходов очков не даёт.</p>
    <p><b>Награды:</b> золотой, серебряный и бронзовый Хрустальный кубок Unicum в вашем профиле, достижения «Участник», «Финалист», «Чемпион». Турнирные партии не меняют обычный рейтинг.</p>
    <div class="trophy-row">${["gold", "silver", "bronze"].map((t) => `<div class="trophy-chip">${cupSlot(t, 64, "about-" + t, false)}</div>`).join("")}</div>
  </details>`;

function showTourTab(tab) {
  CUP.tab = tab;
  document.querySelectorAll("[data-tour-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tourTab === tab));
  $id("tourTabCup").hidden = tab !== "cup";
  $id("tourTabHistory").hidden = tab !== "history";
  if (tab === "history") loadTournaments();
}

async function onTournamentsPageShown() {
  if (!CUP.bound) {
    CUP.bound = true;
    document.querySelectorAll("[data-tour-tab]").forEach((b) => b.addEventListener("click", () => showTourTab(b.dataset.tourTab)));
    $id("cupList").addEventListener("click", (e) => {
      const q = (sel) => e.target.closest(sel);
      let el;
      if ((el = q("[data-cup-cat]"))) { CUP.cat = el.dataset.cupCat; CUP.dayAll = null; return renderCupList(); }
      if (q("[data-cup-mine]")) { CUP.mine = !CUP.mine; return renderCupList(); }
      if ((el = q("[data-cup-day]"))) { CUP.day = el.dataset.cupDay; return renderCupList(); }
      if (q("[data-cup-live-more]")) { CUP.liveAll = true; return renderCupList(); }
      if (q("[data-cup-day-more]")) { CUP.dayAll = CUP.day; return renderCupList(); }
      if (q("[data-cup-done-more]")) { CUP.doneDays = (CUP.doneDays || DONE_DAYS_STEP) + 2; return renderCupList(); }
      if ((el = q("[data-cup]"))) openCupDetail(el.dataset.cup);
    });
    $id("cupDetail").addEventListener("click", cupDetailClick);
  }
  showTourTab(CUP.tab);
  if (CUP.id) openCupDetail(CUP.id); else loadCupList();
}

/* 3D-кубок: подставляем вьюер в слот текущей страницы (если слота нет — освобождаем WebGL). */
function mountCup3d() {
  if (!window.Cup3D) return;
  Cup3D.mount($id("cupDetail").hidden ? $id("cupList") : $id("cupDetail"));
}

/* ===== Список турниров =====
   Идея: не показывать «простыню». Сверху — ОДИН главный турнир (мой или ближайший),
   дальше «Идут сейчас», расписание по дням (одна выбранная дата за раз) и
   прошедшие турниры, свёрнутые по дням. Фильтры: режим (блиц/рапид…) и «Мои». */
const LIVE_CAP = 4, DAY_CAP = 8, DONE_DAYS_STEP = 1;
const p2 = (n) => String(n).padStart(2, "0");
const lk = (ms) => { const d = new Date(ms); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); };
const tmFmt = (ms) => new Date(ms).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
function dayLabel(key, long) {
  const now = Date.now();
  if (key === lk(now)) return "Сегодня";
  if (key === lk(now + 864e5)) return "Завтра";
  if (key === lk(now - 864e5)) return "Вчера";
  const d = new Date(key + "T12:00:00");
  return d.toLocaleDateString("ru-RU", long ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "numeric", month: "short" });
}
function leftText(ms) {
  const s = Math.max(0, Math.round((ms - Date.now()) / 1000));
  if (s < 60) return "меньше минуты";
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return (h ? h + " ч " : "") + m + " мин";
}

function cupRow(t) {
  const live = t.phase === "live" || t.phase === "finishing";
  const done = t.phase === "finished";
  const right = t.joined
    ? (done && t.myPlace ? `<span class="cup-place">#${t.myPlace}</span>` : `<span class="cup-row-me" title="Вы участвуете">${ico("check")}</span>`)
    : live ? '<span class="cup-pill live"><i></i>Идёт</span>' : "";
  return `<button class="cup-r${live ? " is-live" : ""}${done ? " is-done" : ""}${t.joined ? " is-mine" : ""}" type="button" data-cup="${esc(t.id)}">
    <span class="cup-r-time">${esc(tmFmt(t.startsAt))}<small>${t.durationMin} мин</small></span>
    <span class="cup-r-main">
      <span class="cup-r-title">${esc(t.title)}</span>
      <span class="cup-r-meta">${ico(t.tc.category.icon)} ${esc(t.tc.label)} · ${esc(t.tc.category.name)} · ${ico("users")} ${t.playersCount}</span>
    </span>${right}
  </button>`;
}

function cupFeatured(list) {
  const act = list.filter((t) => t.phase === "live" || t.phase === "registration");
  const mineLive = act.find((t) => t.joined && t.phase === "live");
  const soon = act.filter((t) => t.phase === "registration").sort((a, b) => a.startsAt - b.startsAt);
  const live = act.filter((t) => t.phase === "live");
  return mineLive || soon.find((t) => t.joined) || live[0] || soon[0] || null;
}

function cupHeroCard(t) {
  const live = t.phase === "live";
  const when = live ? "Идёт прямо сейчас" : "Старт через";
  const clock = live ? "" : `<b class="cup-hero-clock" data-hero-at="${t.startsAt}">${esc(leftText(t.startsAt))}</b>`;
  const lbl = t.joined ? (live ? "Вы участвуете · В бой" : "Вы записаны") : (live ? "Присоединиться" : "Участвовать");
  return `<button class="cup-feat${live ? " is-live" : ""}" type="button" data-cup="${esc(t.id)}">
    <span class="cup-feat-ico">${cupSvg(t.stage === "final" ? "crystal" : "gold", 44)}</span>
    <span class="cup-feat-main">
      <span class="cup-feat-kick">${t.joined ? "Ваш турнир" : "Ближайший турнир"}</span>
      <span class="cup-feat-title">${esc(t.title)}</span>
      <span class="cup-feat-sub">${when} ${clock} · ${esc(t.tc.label)} · ${ico("users")} ${t.playersCount}</span>
    </span>
    <span class="cup-feat-cta">${lbl}</span>
  </button>`;
}

function cupListHtml() {
  const all = CUP.list || [];
  const cat = CUP.cat || "all", mine = !!CUP.mine;
  const cats = [...new Set(all.map((t) => t.tc.category.id))];
  const catName = {}; all.forEach((t) => { catName[t.tc.category.id] = t.tc.category.name; });
  const pass = (t) => (cat === "all" || t.tc.category.id === cat) && (!mine || t.joined);
  const list = all.filter(pass);

  let html = "";
  // фильтры (только если есть из чего выбирать)
  if (all.length > 3) {
    const chips = [["all", "Все"]].concat(cats.length > 1 ? cats.map((c) => [c, catName[c]]) : []);
    html += '<div class="cup-chips" role="tablist">' + chips.map((c) => `<button type="button" class="cup-chip${c[0] === cat ? " on" : ""}" data-cup-cat="${c[0]}">${esc(c[1])}</button>`).join("")
      + `<button type="button" class="cup-chip${mine ? " on" : ""}" data-cup-mine>${ico("check")} Мои</button></div>`;
  }

  const feat = cupFeatured(list);
  if (feat) html += cupHeroCard(feat);

  // идут сейчас
  const live = list.filter((t) => t.phase === "live" || t.phase === "finishing").filter((t) => !feat || t.id !== feat.id);
  if (live.length) {
    const shown = CUP.liveAll ? live : live.slice(0, LIVE_CAP);
    html += `<div class="cup-group"><div class="cup-group-head"><span>Идут сейчас</span><em>${live.length}</em></div>${shown.map(cupRow).join("")}`;
    if (live.length > LIVE_CAP && !CUP.liveAll) html += `<button type="button" class="cup-more" data-cup-live-more>Ещё ${live.length - LIVE_CAP}</button>`;
    html += "</div>";
  }

  // расписание: полоса дней + турниры выбранного дня
  const soon = list.filter((t) => t.phase === "registration" && (!feat || t.id !== feat.id)).sort((a, b) => a.startsAt - b.startsAt);
  if (soon.length) {
    const byDay = new Map();
    soon.forEach((t) => { const k = lk(t.startsAt); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(t); });
    const days = [...byDay.keys()].slice(0, 10);
    if (!days.includes(CUP.day)) CUP.day = days[0];
    html += `<div class="cup-group"><div class="cup-group-head"><span>Расписание</span><em>${soon.length}</em></div>`;
    if (days.length > 1) html += '<div class="cup-days">' + days.map((k) =>
      `<button type="button" class="cup-day-chip${k === CUP.day ? " on" : ""}" data-cup-day="${k}"><span>${esc(dayLabel(k))}</span><b>${byDay.get(k).length}</b></button>`).join("") + "</div>";
    const items = byDay.get(CUP.day) || [];
    const shown = CUP.dayAll === CUP.day ? items : items.slice(0, DAY_CAP);
    html += shown.map(cupRow).join("");
    if (items.length > DAY_CAP && CUP.dayAll !== CUP.day) html += `<button type="button" class="cup-more" data-cup-day-more>Ещё ${items.length - DAY_CAP} на этот день</button>`;
    html += "</div>";
  }

  // прошедшие: по дням, самые свежие сверху, остальное по кнопке
  const done = list.filter((t) => t.phase === "finished").sort((a, b) => b.startsAt - a.startsAt);
  if (done.length) {
    const byDay = new Map();
    done.forEach((t) => { const k = lk(t.startsAt); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(t); });
    const keys = [...byDay.keys()];
    const n = CUP.doneDays || DONE_DAYS_STEP;
    html += `<div class="cup-group"><div class="cup-group-head"><span>Прошедшие</span><em>${done.length}</em></div>`;
    keys.slice(0, n).forEach((k) => {
      const items = byDay.get(k);
      html += `<div class="cup-day">${esc(dayLabel(k, true))}</div>${items.slice(0, DAY_CAP).map(cupRow).join("")}`;
      if (items.length > DAY_CAP) html += `<div class="cup-day-rest">и ещё ${items.length - DAY_CAP} в этот день</div>`;
    });
    if (keys.length > n) html += `<button type="button" class="cup-more" data-cup-done-more>Показать предыдущие дни</button>`;
    html += "</div>";
  }

  if (!html.trim() || (!feat && !live.length && !soon.length && !done.length))
    html += `<div class="empty-state">${mine ? "Вы пока не записаны ни на один турнир." : "Нет турниров по выбранному фильтру."}</div>`;
  return html;
}

function updateHeroClock() {
  document.querySelectorAll("[data-hero-at]").forEach((el) => { el.textContent = leftText(Number(el.dataset.heroAt)); });
}

function renderCupList() {
  const list = CUP.list || [];
  $id("cupList").innerHTML = (list.length ? cupListHtml()
    : `<div class="cup-hero"><div class="cup3d-slot" data-tier="crystal" data-key="hero">${cupSkel()}</div><h2>Shahmatista Unicum Cup 2026</h2><p>Зимний цифровой турнир скоро начнётся. Регистрация откроется здесь — следите за новостями!</p></div>`) + CUP_ABOUT;
  mountCup3d();
}

async function loadCupList() {
  CUP.id = null; stopCupTimers();
  $id("cupDetail").hidden = true; $id("cupList").hidden = false;
  await fetchCupList();
  CUP.tick = setInterval(updateHeroClock, 1000);
  CUP.poll = setInterval(() => { if (!document.hidden && !CUP.id) fetchCupList(); }, 30000);
}
async function fetchCupList() {
  const r = await sapi("GET", "/api/tournaments");
  if (r.ok) CUP.list = r.data.tournaments; else if (!CUP.list) CUP.list = [];
  renderCupList();
}

function openCupDetail(id) {
  CUP.id = id; CUP.detail = null; CUP.sig = null; CUP.aboutOpen = false;
  $id("cupList").hidden = true; $id("cupDetail").hidden = false;
  $id("cupDetail").innerHTML = '<div class="empty-state">Загружаем…</div>';
  refreshCupDetail();
  stopCupTimers();
  CUP.poll = setInterval(() => { if (!document.hidden && CUP.id) refreshCupDetail(); }, 8000);
  CUP.tick = setInterval(updateCupClock, 1000);
}
function stopCupTimers() { clearInterval(CUP.poll); clearInterval(CUP.tick); }

async function refreshCupDetail() {
  const id = CUP.id; if (!id) return;
  const r = await sapi("GET", "/api/tournaments/" + encodeURIComponent(id));
  if (id !== CUP.id) return;
  if (!r.ok) { $id("cupDetail").innerHTML = '<button class="btn btn-ghost" data-cup-back>← Назад</button><div class="empty-state">Турнир недоступен.</div>'; return; }
  const prev = CUP.detail;
  CUP.detail = { ...r.data, skew: r.data.tournament.now - Date.now() };
  if (r.data.me.queued) CUP.queued = true;
  // Если с сервера пришло то же самое — страницу не перерисовываем (иначе сбрасывается прокрутка и «Регламент»).
  const sig = (o) => JSON.stringify({ ...o, tournament: { ...o.tournament, now: 0 }, skew: 0 });
  const sameQueue = CUP.renderedQueued === CUP.queued;
  if (prev && sameQueue && CUP.sig === sig(CUP.detail) && $id("cupDetail").querySelector(".cup-hero")) { updateCupClock(); return; }
  CUP.sig = sig(CUP.detail);
  renderCupDetail();
}

function cupActionHtml(d) {
  const t = d.tournament, me = d.me, live = t.phase === "live";
  if (t.phase === "finished" || t.phase === "finishing") return t.phase === "finished" ? "" : '<div class="tag">Доигрываются последние партии</div>';
  if (!isLoggedIn()) return '<button class="btn btn-primary btn-block" data-cup-act="login">Войти, чтобы участвовать</button>';
  if (live) {
    if (t.stage === "final" && !me.joined) return '<div class="tag">Финал — только для лучших игроков квалификации</div>';
    return CUP.queued
      ? '<div class="cup-queue">🔎 Ищем соперника…</div><button class="btn btn-ghost btn-block" data-cup-act="pause">Пауза</button>'
      : '<button class="btn btn-primary btn-block" data-cup-act="play">' + ico("swords") + ' В БОЙ</button>';
  }
  if (t.stage === "final") return me.joined ? '<div class="tag">' + ico("check") + ' Вы в финале! Приходите к началу</div>' : '<div class="tag">Финал — только для лучших игроков квалификации</div>';
  return me.joined
    ? '<div class="tag">' + ico("check") + ' Вы зарегистрированы</div><button class="btn btn-ghost btn-block" data-cup-act="leave">Отменить участие</button>'
    : '<button class="btn btn-primary btn-block" data-cup-act="join">Участвовать</button>';
}

function renderCupDetail() {
  const d = CUP.detail; if (!d) return;
  const t = d.tournament, uid = profile.uid;
  // Запоминаем, развёрнут ли «Регламент» и где прокручена страница, — после перерисовки возвращаем как было.
  const oldAbout = $id("cupDetail").querySelector(".cup-about");
  if (oldAbout) CUP.aboutOpen = oldAbout.open;
  const scrollY = window.scrollY;
  CUP.renderedQueued = CUP.queued;
  const rows = d.standings.map((p) => `
    <tr class="${p.uid === uid ? "me" : ""}" data-pid="${esc(p.publicId || p.uid)}">
      <td>${p.place || p.rank}</td>
      <td class="st-name">${t.stage === "qualifier" && p.rank <= t.qualifyTop && p.games ? "🎿 " : ""}${esc(p.name)}${p.playing ? " <i class='online-dot on'></i>" : ""}</td>
      <td>${p.games}</td><td><b>${p.score}</b></td></tr>`).join("");
  const podium = t.phase === "finished" ? `<div class="trophy-row">${d.standings.slice(0, 3).map((p, i) =>
    `<div class="trophy-chip">${cupSlot(["gold", "silver", "bronze"][i], 64, "pod-" + i, false)}<b>${i + 1} место</b><span>${esc(p.name)}</span></div>`).join("")}</div>` : "";
  $id("cupDetail").innerHTML = `
    <button class="btn btn-ghost btn-sm cup-back" data-cup-back>← Все этапы</button>
    <div class="cup-hero"><div class="cup3d-slot" data-key="hero" data-tier="${t.stage === "final" ? "crystal" : "silver"}">${cupSkel()}</div>
      <h2>${esc(t.title)}</h2><div class="cup-card-sub">${esc(t.subtitle)}</div>
      <div class="tag">${esc(PHASE[t.phase] || t.phase)}</div>
      <div class="cup-clock" id="cupClock"></div>
      <div class="cup-card-meta">${esc(fmtWhen(t.startsAt))} (ваше время) · ${ico(t.tc.category.icon)} ${esc(t.tc.category.name)} ${esc(t.tc.label)} · ${t.durationMin} мин</div>
      <div class="cup-card-meta">${ico("users")} ${t.playersCount} участников${t.phase === "live" ? ` · в очереди ${d.live.waiting}, играют ${d.live.playing}` : ""}</div>
    </div>
    ${d.me.joined && t.phase !== "registration" ? `<div class="t-line"><span>Вы: место ${d.me.rank || "—"}</span><b>${d.me.score} оч. · ${d.me.wins}П ${d.me.draws}Н ${d.me.losses}П${d.me.streak >= 2 ? " 🔥" : ""}</b></div>` : ""}
    <div class="cup-actions">${cupActionHtml(d)}</div>
    ${podium}
    <div class="sheet-title">Таблица</div>
    ${rows ? `<div class="table-wrap"><table class="standings"><thead><tr><th>#</th><th>Игрок</th><th>Парт.</th><th>Очки</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty-state">Участников пока нет.</div>'}
    <details class="cup-about" ${CUP.aboutOpen ? "open" : ""}><summary>Регламент</summary>${esc(t.description).split("\n").map((l) => `<p>${l}</p>`).join("")}</details>`;
  mountCup3d();
  const about = $id("cupDetail").querySelector(".cup-about");
  if (about) about.addEventListener("toggle", () => { CUP.aboutOpen = about.open; });
  if (Math.abs(window.scrollY - scrollY) > 1) window.scrollTo(0, scrollY);
  updateCupClock();
}

function updateCupClock() {
  const el = $id("cupClock"), d = CUP.detail; if (!el || !d) return;
  const t = d.tournament, now = Date.now() + d.skew;
  el.textContent = t.phase === "registration" ? "До старта: " + fmtDur(t.startsAt - now)
    : t.phase === "live" ? "Осталось: " + fmtDur(t.endsAt - now) : "";
  if (t.phase === "registration" && now >= t.startsAt + 1000) refreshCupDetail();
}

async function cupDetailClick(e) {
  if (e.target.closest("[data-cup-back]")) { loadCupList(); return; }
  const row = e.target.closest("tr[data-pid]"); if (row) { openPlayerProfile(row.dataset.pid); return; }
  const b = e.target.closest("[data-cup-act]"); if (!b || !CUP.detail) return;
  const id = CUP.id, act = b.dataset.cupAct;
  if (act === "login") { $id("btnAuth").click(); return; }
  if (act === "play") { if (gameActive) { showToast("Сначала завершите текущую партию"); return; } sendWhenOpen({ type: "t_ready", tid: id }); return; }
  if (act === "pause") { sendWS({ type: "t_pause", tid: id }); return; }
  const r = await sapi("POST", `/api/tournaments/${encodeURIComponent(id)}/${act}`);
  const E = { full: "Мест больше нет", invite_only: "Только для финалистов", ended: "Турнир уже закончился", too_late: "Поздно: турнир стартовал" };
  showToast(r.ok ? (act === "join" ? "Вы зарегистрированы! 🏆" : "Участие отменено") : E[r.data.error] || "Не получилось");
  refreshCupDetail();
}

function handleCupWS(msg) {
  const E = { login_required: "Войдите в аккаунт", not_running: "Турнир сейчас не идёт", busy: "Сначала завершите партию", invite_only: "Только для финалистов", full: "Мест больше нет" };
  switch (msg.type) {
    case "t_queued": CUP.queued = true; showToast("🔎 Ищем соперника…"); break;
    case "t_paused": CUP.queued = false; if (msg.why === "idle") showToast("⏸ Пауза: партия отменена — нет первого хода", 3600); break;
    case "t_error": CUP.queued = false; showToast(E[msg.reason] || "Ошибка турнира"); break;
    case "t_over": CUP.queued = false; showToast(msg.why === "cancelled" ? "Турнир отменён" : "🏁 Турнир завершён!", 3600); break;
    case "t_started": showToast(`🏆 Старт: ${msg.title} (${msg.tc})`, 4200); break;
    case "t_finished": break;
    case "cup_qualified": showToast(`🎿 Вы в финале Кубка! (${msg.place} место)`, 4200); break;
    default: return false;
  }
  if (CUP.id && !$id("page-tournaments").hidden) refreshCupDetail();
  return true;
}

/* ---------------- АДМИН: вкладки «Турниры» и «База» ---------------- */
const ADM = { tours: [], editing: null };

function bindAdminTabs() {
  const seg = $id("adminSeg"); if (!seg) return;
  seg.addEventListener("click", (e) => {
    const b = e.target.closest("[data-atab]"); if (!b) return;
    seg.querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
    $id("adminTabPuzzles").hidden = b.dataset.atab !== "puzzles";
    $id("adminTabTours").hidden = b.dataset.atab !== "tours";
    $id("adminTabMedals").hidden = b.dataset.atab !== "medals";
    $id("adminTabDb").hidden = b.dataset.atab !== "db";
    if (b.dataset.atab === "medals") renderAdminMedals();
    if (b.dataset.atab === "tours") loadAdminTours();
    if (b.dataset.atab === "db") loadAdminDb();
  });
  $id("adminTabTours").addEventListener("click", adminToursClick);
  $id("adminTabMedals").addEventListener("click", adminMedalsClick);
  $id("adminTabMedals").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "amQuery") { e.preventDefault(); adminMedalsClick({ target: $id("amFind") }); } });
}

/* ---------------- АДМИН: вкладка «Медали» (выдать / забрать) ---------------- */
const MEDAL_TIER_NAMES = { gold: "Золотая", silver: "Серебряная", bronze: "Бронзовая", crystal: "Хрустальная" };
const AM = { results: null, user: null, medals: [], system: { trophies: [], achievements: [] }, tier: "gold", query: "", msg: "" };

function renderAdminMedals() {
  const box = $id("adminTabMedals");
  const found = AM.results === null ? "" : AM.results.length
    ? `<div class="admin-list">${AM.results.map((u) => `<button class="admin-item am-user" type="button" data-amact="pick" data-uid="${esc(u.uid)}"><div class="admin-item-title">${esc(u.name)}</div><div class="admin-item-meta">@${esc(u.publicId || "")} · ★ ${esc(u.rating)}</div></button>`).join("")}</div>`
    : '<div class="empty-state">Никого не нашли.</div>';
  let panel = "";
  if (AM.user) {
    const list = AM.medals.length
      ? AM.medals.map((m) => `<div class="admin-item am-medal" data-id="${esc(m.id)}">
          ${medalMini(m.tier, 40, "am-" + m.id)}
          <div class="am-medal-text"><div class="admin-item-title">${esc(m.title)}</div><div class="admin-item-meta">${esc(MEDAL_TIER_NAMES[m.tier] || m.tier)}</div></div>
          <button class="btn btn-danger btn-sm" type="button" data-amact="revoke">Забрать</button>
        </div>`).join("")
      : '<div class="empty-state">У игрока пока нет медалей.</div>';
    const sys = AM.system || { trophies: [], achievements: [] };
    const placeName = { 1: "Победитель", 2: "Серебро", 3: "Бронза" };
    const sysRow = (kind, ref, title, meta, hidden) => `<div class="admin-item am-medal${hidden ? " is-hidden" : ""}" data-kind="${kind}" data-ref="${esc(ref)}" data-hidden="${hidden ? 1 : 0}">
        <div class="am-medal-text"><div class="admin-item-title">${esc(title)}</div><div class="admin-item-meta">${esc(meta)}${hidden ? " · скрыта" : ""}</div></div>
        <button class="btn ${hidden ? "btn-secondary" : "btn-danger"} btn-sm" type="button" data-amact="hide">${hidden ? "Вернуть" : "Скрыть"}</button>
      </div>`;
    const catalog = (window.TAchievements && TAchievements.CATALOG) || [];
    const achName = (c) => { const a = catalog.find((x) => x.code === c); return a ? a.name : c; };
    const sysHtml = sys.trophies.length || sys.achievements.length
      ? `<div class="sheet-title">Награды системы</div>
         <p class="eng-muted">Призы турниров и достижения выдаются автоматически. «Скрыть» убирает награду из профиля игрока; «Вернуть» — возвращает.</p>
         <div class="admin-list">${sys.trophies.map((t) => sysRow("trophy", t.ref, `${placeName[t.place] || t.place + " место"} · ${t.title}`, t.subtitle || "Приз турнира", t.hidden)).join("")}
         ${sys.achievements.map((a) => sysRow("achievement", a.ref, achName(a.ref), "Достижение", a.hidden)).join("")}</div>` : "";
    panel = `<div class="sheet-title">${esc(AM.user.name)} <span class="dim">@${esc(AM.user.publicId || "")}</span></div>
      <div class="admin-list">${list}</div>
      ${sysHtml}
      <div class="sheet-title">Выдать медаль</div>
      <div class="am-tiers">${Object.keys(MEDAL_TIER_NAMES).map((t) => `<button class="am-tier tier-${t} ${AM.tier === t ? "on" : ""}" type="button" data-amact="tier" data-tier="${t}">${medalMini(t, 30, "amt-" + t)}<span>${MEDAL_TIER_NAMES[t]}</span></button>`).join("")}</div>
      <label class="auth-label" for="amTitle">Текст плашки в профиле</label>
      <input class="auth-input" id="amTitle" type="text" maxlength="40" placeholder="Победитель Unicum Cup 2026" autocomplete="off" />
      <button class="btn btn-primary btn-block" type="button" data-amact="grant">Выдать медаль</button>`;
  }
  box.innerHTML = `<label class="auth-label" for="amQuery">Игрок (ID или имя)</label>
    <div class="am-search"><input class="auth-input" id="amQuery" type="text" placeholder="например, A1B2C3" autocomplete="off" value="${esc(AM.query)}" /><button class="btn btn-secondary btn-sm" id="amFind" type="button" data-amact="find">Найти</button></div>
    <div class="admin-status ${AM.msg ? "err" : ""}" id="amStatus">${esc(AM.msg)}</div>
    ${found}${panel}`;
  if (window.Cup3D) Cup3D.mount(box);
}

async function loadAdminMedalsFor(uid) {
  const r = await sapi("GET", "/api/admin/medals?uid=" + encodeURIComponent(uid));
  if (!r.ok) { showToast(r.data.message || "Не удалось загрузить медали"); return; }
  AM.user = r.data.user; AM.medals = r.data.medals; AM.system = r.data.system || { trophies: [], achievements: [] }; AM.results = null; AM.msg = ""; renderAdminMedals();
}

async function adminMedalsClick(e) {
  const b = e.target.closest && e.target.closest("[data-amact]"); if (!b) return;
  const act = b.dataset.amact;
  if (act === "find") {
    AM.query = ($id("amQuery").value || "").trim();
    if (AM.query.length < 2) { AM.msg = "Введите хотя бы 2 символа"; renderAdminMedals(); return; }
    const r = await sapi("GET", "/api/admin/medals/search?q=" + encodeURIComponent(AM.query));
    AM.msg = r.ok ? "" : (r.data.message || "Ошибка поиска"); AM.results = r.ok ? r.data.users : []; AM.user = null; renderAdminMedals();
    return;
  }
  if (act === "pick") { await loadAdminMedalsFor(b.dataset.uid); return; }
  if (act === "tier") { AM.tier = b.dataset.tier; const t = $id("amTitle") ? $id("amTitle").value : ""; renderAdminMedals(); if ($id("amTitle")) $id("amTitle").value = t; return; }
  if (act === "grant") {
    const title = ($id("amTitle").value || "").trim();
    if (!title) { AM.msg = "Введите текст плашки"; const t = $id("amStatus"); t.textContent = AM.msg; t.className = "admin-status err"; return; }
    const r = await sapi("POST", "/api/admin/medals", { uid: AM.user.uid, tier: AM.tier, title });
    if (r.ok) { showToast("🏅 Медаль выдана"); await loadAdminMedalsFor(AM.user.uid); }
    else { const t = $id("amStatus"); t.textContent = r.data.message || "Не удалось выдать"; t.className = "admin-status err"; }
    return;
  }
  if (act === "hide") {
    const row = b.closest(".am-medal"), wasHidden = row.dataset.hidden === "1";
    if (!wasHidden && !confirm("Скрыть эту награду в профиле игрока?")) return;
    const r = await sapi("POST", "/api/admin/medals/hide", { uid: AM.user.uid, kind: row.dataset.kind, ref: row.dataset.ref, hidden: !wasHidden });
    showToast(r.ok ? (wasHidden ? "Награда возвращена" : "Награда скрыта") : (r.data.message || "Не получилось"));
    await loadAdminMedalsFor(AM.user.uid);
    return;
  }
  if (act === "revoke") {
    const id = b.closest(".am-medal").dataset.id;
    if (!confirm("Забрать эту медаль у игрока?")) return;
    const r = await sapi("DELETE", "/api/admin/medals/" + encodeURIComponent(id));
    showToast(r.ok ? "Медаль забрана" : (r.data.message || "Не получилось"));
    await loadAdminMedalsFor(AM.user.uid);
  }
}

async function loadAdminTours() {
  const r = await sapi("GET", "/api/admin/tournaments");
  ADM.tours = r.ok ? r.data.tournaments : []; ADM.editing = null; renderAdminTours();
}

const T_STATUS = { draft: "Черновик", registration: "Регистрация открыта", running: "Идёт", finished: "Завершён", cancelled: "Отменён" };

function adminTourButtons(t) {
  const out = [];
  const btn = (act, label, cls) => out.push(`<button class="btn ${cls} btn-sm" data-tact="${act}">${label}</button>`);
  if (t.status !== "finished") btn("edit", "Править", "btn-secondary");
  if (t.status === "draft") btn("open", "Открыть регистрацию", "btn-primary");
  if (t.status === "registration") btn("close", "Закрыть регистрацию", "btn-secondary");
  if (t.status === "cancelled") { btn("restore", "Восстановить", "btn-primary"); btn("delete", "Удалить навсегда", "btn-danger"); }
  if (t.stage === "final" && (t.status === "draft" || t.status === "registration")) btn("seed", "Занести финалистов", "btn-secondary");
  if (t.status !== "finished" && t.status !== "cancelled") btn("cancel", "Отменить турнир", "btn-danger");
  return out.join("");
}

function renderAdminTours() {
  const box = $id("adminTabTours");
  if (ADM.editing) { box.innerHTML = adminTourForm(ADM.editing); return; }
  box.innerHTML = `<button class="btn btn-primary btn-block" data-tact="new">＋ Новый турнир</button><div class="admin-list">` + ADM.tours.map((t) => `
    <div class="admin-item admin-tour" data-id="${esc(t.id)}">
      <div class="admin-tour-head">
        <div class="admin-item-title">${esc(t.title)}${t.subtitle ? " · " + esc(t.subtitle) : ""}</div>
        <span class="admin-status-pill st-${esc(t.status)}">${esc(T_STATUS[t.status] || t.status)}</span>
      </div>
      <div class="admin-item-meta">${esc(fmtWhen(t.startsAt))} · ${esc(t.tc.label)} · ${t.durationMin} мин · 👥 ${t.playersCount}</div>
      <div class="admin-item-actions">${adminTourButtons(t)}</div>
    </div>`).join("") + "</div>";
}

const toLocalInput = (ms) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

function adminTourForm(t) {
  const f = (id, label, val, type = "text", extra = "") => `<label class="auth-label">${label}</label><input class="auth-input" id="at_${id}" type="${type}" value="${esc(val)}" ${extra} />`;
  const tcs = TModes.list().map((c) => `<option value="${c.id}" ${c.id === t.tc ? "selected" : ""}>${c.category.name} ${c.label}</option>`).join("");
  const parents = '<option value="">—</option>' + ADM.tours.filter((x) => x.id !== t.id).map((x) => `<option value="${esc(x.id)}" ${x.id === t.parentId ? "selected" : ""}>${esc(x.subtitle || x.title)}</option>`).join("");
  return `<h3 class="admin-title">${t.id ? "Правка турнира" : "Новый турнир"}</h3>
    ${f("title", "Название", t.title || "")}${f("subtitle", "Этап / подзаголовок", t.subtitle || "")}
    <label class="auth-label">Тип</label><select class="auth-input" id="at_stage">${["single", "qualifier", "final"].map((s) => `<option ${s === t.stage ? "selected" : ""}>${s}</option>`).join("")}</select>
    ${f("startsAt", "Начало (ваше время)", toLocalInput(t.startsAt || Date.now() + 864e5), "datetime-local")}
    ${f("durationMin", "Длительность, минут", t.durationMin || 60, "number")}
    <label class="auth-label">Контроль времени</label><select class="auth-input" id="at_tc">${tcs}</select>
    ${f("maxPlayers", "Максимум участников", t.maxPlayers || 500, "number")}
    ${f("qualifyTop", "Сколько проходит в финал", t.qualifyTop || 16, "number")}
    <label class="auth-label">Предыдущий этап (для финала)</label><select class="auth-input" id="at_parentId">${parents}</select>
    <label class="auth-label">Регламент (по строке на пункт)</label><textarea class="auth-input admin-textarea" id="at_description" rows="6">${esc(t.description || "")}</textarea>
    <div class="admin-status" id="atStatus"></div>
    <div class="admin-actions"><button class="btn btn-ghost" data-tact="back">Назад</button><button class="btn btn-primary" data-tact="save">Сохранить</button></div>`;
}

async function adminToursClick(e) {
  const b = e.target.closest("[data-tact]"); if (!b) return;
  const act = b.dataset.tact, id = b.closest(".admin-item")?.dataset.id;
  const say = (m, ok) => { const s = $id("atStatus"); if (s) { s.textContent = m; s.className = "admin-status " + (ok ? "ok" : "err"); } else showToast(m); };
  if (act === "new") { ADM.editing = { stage: "single" }; renderAdminTours(); return; }
  if (act === "back") { loadAdminTours(); return; }
  if (act === "edit") { ADM.editing = { ...ADM.tours.find((t) => t.id === id), tc: ADM.tours.find((t) => t.id === id).tcId }; renderAdminTours(); return; }
  if (act === "save") {
    const g = (k) => $id("at_" + k).value;
    const body = { title: g("title"), subtitle: g("subtitle"), stage: g("stage"), startsAt: new Date(g("startsAt")).getTime(), durationMin: Number(g("durationMin")),
      tc: g("tc"), maxPlayers: Number(g("maxPlayers")), qualifyTop: Number(g("qualifyTop")), parentId: g("parentId") || null, description: g("description") };
    const r = ADM.editing.id ? await sapi("PUT", "/api/admin/tournaments/" + ADM.editing.id, body) : await sapi("POST", "/api/admin/tournaments", body);
    if (r.ok) { showToast("Сохранено"); loadAdminTours(); } else say(r.data.message || "Не удалось сохранить", false);
    return;
  }
  const url = `/api/admin/tournaments/${encodeURIComponent(id)}/${act}`;
  const ASK = {
    cancel: "Отменить турнир? Идущие партии будут прерваны. Позже его можно будет восстановить.",
    open: "Открыть регистрацию? Турнир станет виден всем игрокам.",
    close: "Закрыть регистрацию? Турнир скроется от игроков, уже записавшиеся останутся в списке.",
    restore: "Восстановить турнир в черновик? Потом его можно поправить и снова открыть регистрацию.",
    delete: "Удалить турнир НАВСЕГДА? Вместе с ним сотрутся список участников, очки и сыгранные партии. Это нельзя отменить.",
  };
  if (ASK[act] && !confirm(ASK[act])) return;
  const r = await sapi(act === "delete" ? "DELETE" : "POST", act === "delete" ? `/api/admin/tournaments/${encodeURIComponent(id)}` : url);
  showToast(r.ok ? (act === "delete" ? "Турнир удалён" : act === "seed" ? `Занесено финалистов: ${r.data.seeded}` : "Готово") : r.data.message || "Не получилось: " + (r.data.error || r.status));
  loadAdminTours();
}

async function loadAdminDb() {
  const box = $id("adminTabDb"); box.innerHTML = '<div class="empty-state">Проверяем базу…</div>';
  const r = await sapi("GET", "/api/admin/db-status");
  if (!r.ok) { box.innerHTML = '<div class="empty-state">Не удалось получить статус.</div>'; return; }
  const d = r.data, names = { users: "Игроков", games: "Партий", puzzles: "Задач", puzzle_solves: "Решений задач", friendships: "Дружб", tournaments: "Турниров", tournament_players: "Участий в турнирах" };
  box.innerHTML = `<div class="t-line"><span>Хранилище</span><b>${d.mode === "postgres" ? "✅ Postgres (постоянное)" : "⚠️ JSON-файлы (временное!)"}</b></div>
    ${Object.entries(d.counts).map(([k, v]) => `<div class="t-line"><span>${names[k] || k}</span><b>${v ?? "—"}</b></div>`).join("")}
    <div class="sheet-title">Миграции схемы (${d.migrations.length})</div>
    ${d.migrations.map((m) => `<div class="t-line"><span>#${m.id} ${esc(m.name)}</span><b>${new Date(m.appliedAt).toLocaleDateString("ru-RU")}</b></div>`).join("") || '<div class="empty-state">—</div>'}
    <div class="sheet-title">Страховочные копии перед миграциями</div>
    ${d.snapshots.length ? d.snapshots.map((s) => `<div class="t-line"><span>${esc(s)}</span></div>`).join("") : '<div class="empty-state">Копий нет (миграции, меняющие данные, ещё не запускались).</div>'}`;
}

document.addEventListener("DOMContentLoaded", bindAdminTabs);
