/* ============================================================
   ВОВЛЕЧЕНИЕ (клиент): задача дня и серия, ежедневные квесты, недельный
   и сезонный рейтинг, приглашения друзей, итог партии (реванш, реакции,
   карточка для отправки), разбор партии и повтор с перемоткой.
   Подключается последним: оборачивает несколько функций app.js/cup.js.
   ============================================================ */
"use strict";
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const plural = (n, a, b, c) => { n = Math.abs(n) % 100; const m = n % 10; return n > 10 && n < 20 ? c : m > 1 && m < 5 ? b : m === 1 ? a : c; };
  const logged = () => Boolean(typeof authToken !== "undefined" && authToken);
  const tg = () => (window.Telegram && window.Telegram.WebApp) || null;
  const toast = (t, ms) => { if (typeof showToast === "function") showToast(t, ms); };
  const fmtLeft = (ms) => {
    ms = Math.max(0, ms); const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    return d ? `${d} д ${h} ч` : h ? `${h} ч ${m % 60} мин` : `${m} мин`;
  };

  const E = { st: null, loadedAt: 0, dailyRun: false, game: null, rec: null, lb: { scope: "week" }, busy: false };
  const REACTIONS = ["up", "laugh", "wow", "sad", "fire", "heart"];
  const REACT_ICO = { up: "thumb", laugh: "laugh", wow: "wow", sad: "sad", fire: "flame", heart: "heart" };
  const reactBtn = (r) => `<button type="button" data-react="${r}" aria-label="Реакция">${ico(REACT_ICO[r])}</button>`;

  /* ---------------- загрузка состояния ---------------- */
  async function refresh(force) {
    if (!logged()) { E.st = null; renderHome(); renderProfile(); return; }
    if (E.busy) return;
    if (!force && Date.now() - E.loadedAt < 4000) return;
    E.busy = true;
    try {
      await bindTelegramAndRef();
      const r = await sapi("GET", "/api/engage/state");
      if (r.ok) { E.st = r.data; E.loadedAt = Date.now(); }
    } finally { E.busy = false; }
    renderHome(); renderProfile();
  }

  let boundOnce = false;
  async function bindTelegramAndRef() {
    if (boundOnce) return;
    boundOnce = true;
    const w = tg();
    if (w) { try { w.ready(); } catch {} }
    if (w && w.initData) sapi("POST", "/api/engage/tg", { initData: w.initData });
    let code = null;
    try { code = new URLSearchParams(location.search).get("ref"); } catch {}
    const sp = w && w.initDataUnsafe && w.initDataUnsafe.start_param;
    if (!code && sp && /^ref_/.test(sp)) code = sp.slice(4);
    if (code) { try { localStorage.setItem("tchess_ref", code); } catch {} }
    let saved = null; try { saved = localStorage.getItem("tchess_ref"); } catch {}
    if (saved) {
      const r = await sapi("POST", "/api/engage/ref", { code: saved });
      if (r.ok || (r.data && r.data.error === "bad_code")) { try { localStorage.removeItem("tchess_ref"); } catch {} }
    }
  }

  /* ---------------- главная: задача дня, серия, квесты ---------------- */
  function ensureHomeCard() {
    let el = $("engHome");
    if (el) return el;
    const host = $("homeActions");
    if (!host) return null;
    el = document.createElement("div");
    el.id = "engHome"; el.className = "eng-card";
    host.appendChild(el);
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-eng-daily]")) startDaily();
      else if (e.target.closest("[data-eng-login]")) { if (typeof openAuthModal === "function") openAuthModal("login"); }
      else if (e.target.closest("[data-eng-board]")) openSeason();
    });
    return el;
  }

  // Огонёк: три слоя пламени; цвета задаются в CSS по состоянию (горит / под угрозой / заморожен).
  function flameArt(frozen) {
    return `<svg class="flm" viewBox="0 0 48 56" aria-hidden="true">
      <path class="flm-o" d="M25 2c2 10 17 17 17 33 0 11.5-8 19-18 19S6 46.500 6 36c0-7 3-12.500 7.500-16.500 0 5 2 8 5 9C17 18 20 9 25 2z"/>
      <path class="flm-m" d="M25 21c1 7 10 11 10 21 0 6.500-4.800 11-11 11s-11-4.500-11-10.500c0-4.500 2.500-8 5.500-10.500 0 3 1 5 3 5.500C21 30.500 22 25 25 21z"/>
      <path class="flm-c" d="M24.500 37c.5 4 5.500 5.500 5.500 10.500 0 3.500-2.700 5.500-6 5.500s-6-2-6-5.500c0-4 4.500-6 6.500-10.500z"/>
      ${frozen ? '<path class="flm-ice" d="M3 40l8-4 7 3 8-4 9 4 10-3v14l-6 5H10l-7-5z"/><path class="flm-shine" d="M9 42l7 3M12 49l4 1.500M39 40v7"/>' : ""}
    </svg>`;
  }

  // Значок запаса заморозок — кубик льда, в тон ледяному огоньку.
  const ICE_CUBE = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#BFE9FB" d="M12 2.2l8.6 4.6L12 11.4 3.4 6.8z"/>
    <path fill="#66C3F0" d="M3.4 6.8L12 11.4v10.4l-8.6-4.6z"/>
    <path fill="#2F86C9" d="M20.6 6.8L12 11.4v10.4l8.6-4.6z"/>
    <path fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" d="M5.800 10.200v5M8.400 6.700l3-1.600"/>
  </svg>`;

  function renderHome() {
    const el = ensureHomeCard(); if (!el) return;
    const s = E.st;
    if (!logged() || !s) {
      el.innerHTML = `<div class="eng-guest"><span class="eng-flame">${ico("flame")}</span><div><b>Задача дня и серия</b><small>Войдите, чтобы вести серию, брать квесты и попадать в рейтинг сезона</small></div><button class="btn btn-sm btn-secondary" type="button" data-eng-login>Войти</button></div>`;
      return;
    }
    const d = s.daily;
    const fz = d.freezes ? `<span class="eng-freeze" title="Заморозка серии спасает от одного пропуска">${ICE_CUBE} ${d.freezes}</span>` : "";
    const L = s.league;
    const lgLine = L ? `<span class="eng-league" data-l="${esc(L.id)}">${ico(L.icon)} ${esc(L.name)}${L.goal ? ` · ${Math.min(L.weekPts, L.goal)}/${L.goal}` : ""}</span>` : "";
    const frozen = Boolean(d.freezeSaves);
    const left = () => fmtLeft(d.msToEnd - (Date.now() - E.loadedAt));
    const risk = frozen ? `<small class="eng-ice">Решите задачу, чтобы сохранить. Ещё ${left()}</small>` : d.atRisk ? `<small class="eng-risk">Серия под угрозой · ещё ${fmtLeft(d.msToEnd - (Date.now() - E.loadedAt))}</small>` : `<small>${d.done ? "Задача дня решена" : "Решите задачу, чтобы продлить серию"} ${fz}</small>`;
    const q = s.quests.map((x) => `<div class="eng-q${x.done ? " done" : ""}"><span class="eng-q-t">${x.done ? ico("check") + " " : ""}${esc(x.title)}</span><span class="eng-q-bar"><i style="width:${Math.round(x.progress / x.goal * 100)}%"></i></span><span class="eng-q-n">${x.progress}/${x.goal}</span><span class="eng-q-p">+${x.pts}</span></div>`).join("");
    el.innerHTML = `
      <div class="eng-top">
        <div class="eng-streak${d.streak ? " on" : ""}${frozen ? " frozen" : d.atRisk ? " risk" : ""}">${flameArt(frozen)}<b>${d.streak}</b></div>
        <div class="eng-top-t"><b>${frozen ? "Серия заморожена" : d.streak ? `${d.streak} ${plural(d.streak, "день", "дня", "дней")} подряд` : "Начните серию"}</b>${risk}</div>
        <button class="btn btn-sm ${d.done ? "btn-ghost" : "btn-primary"}" type="button" data-eng-daily ${d.puzzle ? "" : "disabled"}>${d.done ? ico("check") + " Решена" : "Задача дня"}</button>
      </div>
      <div class="eng-quests">${q}</div>
      <button class="eng-foot" type="button" data-eng-board><span>Неделя: <b>${s.points.week}</b> оч.${s.rank.week ? ` · #${s.rank.week}` : ""} ${lgLine}</span><span>Таблица лидеров ›</span></button>`;
  }
  setInterval(() => { if (E.st && E.st.daily && E.st.daily.atRisk && document.visibilityState === "visible") renderHome(); }, 60000);

  function startDaily() {
    const s = E.st; if (!s || !s.daily.puzzle) return;
    if (s.daily.done) { toast("Задача дня уже решена. Следующая будет завтра"); return; }
    if (typeof mode !== "undefined" && mode !== "none") { toast("Сначала завершите текущую партию"); return; }
    if (typeof switchPage === "function") switchPage("home");
    E.dailyRun = true;
    beginPuzzles([JSON.parse(JSON.stringify(s.daily.puzzle))], true);
    if (typeof mode !== "undefined" && mode !== "puzzle") E.dailyRun = false;
  }

  /* ---------------- сезон и недельный рейтинг ---------------- */
  function installSeasonTab() {
    const seg = $("tourSeg"); if (!seg || $("tourTabSeason")) return;
    const b = document.createElement("button");
    b.className = "seg-btn"; b.type = "button"; b.dataset.tourTab = "season"; b.textContent = "Сезон";
    seg.appendChild(b);
    const pane = document.createElement("div");
    pane.id = "tourTabSeason"; pane.hidden = true;
    $("tourTabHistory").after(pane);
    pane.addEventListener("click", (e) => {
      const t = e.target.closest("[data-lb-scope]");
      if (t) { E.lb.scope = t.dataset.lbScope; loadBoard(); }
    });
  }
  function openSeason() {
    if (typeof switchPage === "function") switchPage("tournaments");
    if (typeof showTourTab === "function") showTourTab("season");
  }
  async function loadBoard() {
    const pane = $("tourTabSeason"); if (!pane) return;
    pane.innerHTML = `<div class="empty-state">Загрузка…</div>`;
    const r = await sapi("GET", "/api/engage/leaderboard?scope=" + E.lb.scope);
    if (!r.ok) { pane.innerHTML = `<div class="empty-state">Не удалось загрузить таблицу</div>`; return; }
    const d = r.data, me = d.me;
    const rows = d.rows;
        const podium = rows.slice(0, 3);
    const order = podium.length === 3 ? [podium[1], podium[0], podium[2]] : podium;
    const pod = podium.length ? `<div class="lb-podium">${order.map((x) => `<div class="lb-pod p${x.place}"><span class="lb-pod-m m${x.place}">${ico("medal")}</span><span class="lb-av">${esc((x.name || "?").charAt(0).toUpperCase())}</span><b>${esc(x.name)}</b><small>${x.pts} оч.</small></div>`).join("")}</div>` : "";
    const list = rows.slice(3).map((x) => `<div class="lb-row${me && me.uid === x.uid ? " me" : ""}"><span class="lb-n">${x.place}</span><span class="lb-av sm">${esc((x.name || "?").charAt(0).toUpperCase())}</span><span class="lb-name">${esc(x.name)}</span><b>${x.pts}</b></div>`).join("");
    const mine = me ? `<div class="lb-me">${me.rank ? `Ваше место: <b>#${me.rank}</b> · ${me.pts} оч.` : "Вы пока вне рейтинга — выполните квест или решите задачу дня"}</div>` : `<div class="lb-me">Войдите, чтобы попасть в таблицу</div>`;
    pane.innerHTML = `
      <div class="lb-scope"><button type="button" class="${d.scope === "week" ? "on" : ""}" data-lb-scope="week">Неделя</button><button type="button" class="${d.scope === "season" ? "on" : ""}" data-lb-scope="season">Сезон</button></div>
      <div class="lb-head"><div><b>${esc(d.title)}</b><small>${esc(d.rewards)}</small></div><span class="lb-left">ещё ${fmtLeft(d.endsAt - Date.now())}</span></div>
      <div class="lb-how">Очки: задача дня +30, квесты, победы в партиях, приглашённые друзья.</div>
      ${mine}${pod}<div class="lb-list">${list || (rows.length ? "" : `<div class="empty-state">Пока никто не набрал очков — будьте первым!</div>`)}</div>`;
  }

  /* ---------------- профиль: серия, значки, приглашения, мои партии ---------------- */
  function renderProfile() {
    const host = document.querySelector("#pvMain .pf-sheet"); if (!host) return;
    let el = $("engProfile");
    if (!el) { el = document.createElement("div"); el.id = "engProfile"; el.className = "eng-profile"; host.prepend(el); el.addEventListener("click", onProfileClick); }
    const s = E.st;
    if (!logged() || !s) { el.hidden = true; return; }
    el.hidden = false;
    const badges = s.badges.length ? s.badges.map((b) => `<span class="eng-badge" title="${esc(b.title)}"><i>${ico(b.icon)}</i>${esc(b.title)}</span>`).join("") : `<span class="eng-muted">Значки появятся за серию, квесты и друзей</span>`;
    el.innerHTML = `
      <div class="eng-stats">
        <div><b class="eng-fl">${ico("flame")} ${s.daily.streak}</b><span>серия</span></div>
        <div><b>${s.daily.best}</b><span>рекорд</span></div>
        <div><b>${s.points.season}</b><span>очков сезона</span></div>
        <div><b>${s.rank.season ? "#" + s.rank.season : "—"}</b><span>место</span></div>
      </div>
      <div class="eng-badges">${badges}</div>
      <div class="eng-invite">
        <div><b>Пригласите друга</b><small>Оба получите по ${s.invite.reward} очков и значок${s.invite.count ? ` · приглашено: ${s.invite.count}` : ""}</small></div>
        <div class="eng-invite-btns"><button class="btn btn-sm btn-primary" type="button" data-eng-share>${ico("share")} Отправить</button><button class="btn btn-sm btn-ghost" type="button" data-eng-copy>${ico("link")} Ссылка</button></div>
      </div>
      <button class="btn btn-sm btn-secondary btn-block" type="button" data-eng-games>Мои партии: разбор и повтор</button>`;
  }
  const inviteText = () => "Играю в шахматы в Telegram. Заходи по моей ссылке — получим бонус оба!";
  function inviteUrl() { return (E.st && E.st.invite && E.st.invite.link) || location.origin; }
  function shareInvite() {
    const url = inviteUrl(), link = "https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(inviteText());
    const w = tg();
    if (w && w.openTelegramLink) w.openTelegramLink(link); else window.open(link, "_blank");
  }
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); toast("Ссылка скопирована"); }
    catch { const i = document.createElement("textarea"); i.value = t; document.body.appendChild(i); i.select(); try { document.execCommand("copy"); toast("Ссылка скопирована"); } catch { toast(t, 5000); } i.remove(); }
  }
  function onProfileClick(e) {
    if (e.target.closest("[data-eng-share]")) shareInvite();
    else if (e.target.closest("[data-eng-copy]")) copyText(inviteUrl());
    else if (e.target.closest("[data-eng-games]")) openGamesList();
  }

  /* ---------------- итог партии: реванш, реакции, поделиться ---------------- */
  function ensureSheet() {
    let el = $("engSheet");
    if (el) return el;
    el = document.createElement("div");
    el.id = "engSheet"; el.className = "eng-sheet"; el.hidden = true;
    document.body.appendChild(el);
    el.addEventListener("click", onSheetClick);
    return el;
  }
  function ensureReactBar() {
    let el = $("engReact");
    if (el) return el;
    el = document.createElement("div");
    el.id = "engReact"; el.className = "eng-react"; el.hidden = true;
    el.innerHTML = REACTIONS.map(reactBtn).join("");
    const anchor = $("drawBar");
    if (anchor) anchor.before(el); else document.body.appendChild(el);
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-react]"); if (b) sendReaction(b.dataset.react); });
    return el;
  }
  function sendReaction(code) {
    if (!E.game || E.game.kind !== "online" || !REACT_ICO[code]) return;
    sendWS({ type: "reaction", roomId: E.game.roomId, emoji: code });
    floatEmoji(code, true);
  }
  function floatEmoji(code, mine) {
    if (!REACT_ICO[code]) return;
    const zone = document.querySelector(".board-zone"); if (!zone) return;
    const s = document.createElement("div");
    s.className = "eng-float" + (mine ? " mine" : ""); s.innerHTML = ico(REACT_ICO[code]);
    s.style.left = (mine ? 62 + Math.random() * 20 : 18 + Math.random() * 20) + "%";
    zone.appendChild(s); setTimeout(() => s.remove(), 1900);
  }
  function setReactVisible(v) { ensureReactBar().hidden = !v; }

  function resLabel(r) { return r === "win" ? "Победа" : r === "loss" ? "Поражение" : "Ничья"; }

  function showSheet(res, extra) {
    const g = E.game; if (!g) return;
    g.result = res; g.delta = extra && extra.delta;
    const el = ensureSheet();
    const delta = g.delta == null || g.delta === 0 ? "" : ` <span class="eng-delta ${g.delta > 0 ? "up" : "down"}">${g.delta > 0 ? "+" : ""}${g.delta}</span>`;
    const hasRec = Boolean(E.rec);
    el.innerHTML = `
      <div class="eng-sheet-card">
        <button class="eng-x" type="button" data-sh="close" aria-label="Закрыть">${ico("x")}</button>
        <div class="eng-sheet-title ${res}">${resLabel(res)}${delta}</div>
        <div class="eng-sheet-sub">${esc(g.opp || "Соперник")}${g.oppRating ? ` · ${esc(g.oppRating)}` : ""}</div>
        ${g.kind === "online" ? `<div class="eng-sheet-react">${REACTIONS.map(reactBtn).join("")}</div>` : ""}
        <div class="eng-sheet-btns">
          <button class="btn btn-primary" type="button" data-sh="rematch" id="engRematch">Реванш</button>
          <button class="btn btn-secondary" type="button" data-sh="review" ${hasRec ? "" : "disabled"}>Разбор</button>
          <button class="btn btn-secondary" type="button" data-sh="replay" ${hasRec ? "" : "disabled"}>Повтор</button>
          <button class="btn btn-secondary" type="button" data-sh="share">Поделиться</button>
        </div>
        <div class="eng-sheet-note" id="engSheetNote"></div>
      </div>`;
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add("show"));
    if (logged()) fetchRec();
  }
  function hideSheet() { const el = $("engSheet"); if (!el) return; el.classList.remove("show"); setTimeout(() => { el.hidden = true; }, 200); }

  async function fetchRec(tries = 0) {
    const g = E.game; if (!g || !logged() || g.guest) return;
    await new Promise((r) => setTimeout(r, tries ? 1200 : 1000));
    const r = await sapi("GET", "/api/engage/games");
    const first = r.ok && r.data.games && r.data.games[0];
    if (first && Date.now() - first.date < 3 * 60 * 1000 && E.game === g) {
      E.rec = first;
      const sh = $("engSheet");
      if (sh && !sh.hidden) sh.querySelectorAll('[data-sh="review"],[data-sh="replay"]').forEach((b) => { b.disabled = false; });
      refresh(true);
    } else if (tries < 2 && E.game === g) fetchRec(tries + 1);
  }

  function onSheetClick(e) {
    const rb = e.target.closest("[data-react]");
    if (rb) { sendReaction(rb.dataset.react); return; }
    const b = e.target.closest("[data-sh]"); if (!b) return;
    const a = b.dataset.sh;
    if (a === "close") hideSheet();
    else if (a === "rematch") doRematch();
    else if (a === "review") { hideSheet(); openViewer(E.rec, true); }
    else if (a === "replay") { hideSheet(); openViewer(E.rec, false); }
    else if (a === "share") shareCard();
  }

  function doRematch() {
    const g = E.game; if (!g) return;
    if (g.kind === "bot") { hideSheet(); if (typeof rematchBot === "function") rematchBot(); return; }
    sendWS({ type: "rematch", roomId: g.roomId });
    const btn = $("engRematch"); if (btn) { btn.disabled = true; btn.textContent = "Ждём соперника…"; }
  }
  function onRematchMsg(msg) {
    if (!E.game || msg.roomId !== E.game.roomId) return;
    const note = $("engSheetNote"), btn = $("engRematch");
    if (msg.type === "rematch_offered") {
      if (note) note.textContent = "Соперник предлагает реванш — нажмите «Реванш»";
      if (btn) { btn.classList.add("pulse"); }
      toast("Соперник предлагает реванш");
    } else if (msg.status === "expired" || msg.status === "declined") {
      if (note) note.textContent = msg.status === "expired" ? "Время на реванш вышло" : "Соперник не смог начать реванш";
      if (btn) { btn.disabled = true; btn.textContent = "Реванш недоступен"; }
    }
  }

  /* ---- карточка результата (картинка) ---- */
  function drawCard() {
    const W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
    const g = E.game || {};
    const res = g.result || "draw";
    const grad = x.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#14110c"); grad.addColorStop(1, res === "win" ? "#1d3a2a" : res === "loss" ? "#3a1d1d" : "#26231c");
    x.fillStyle = grad; x.fillRect(0, 0, W, H);
    x.textAlign = "center"; x.fillStyle = "#E4C878"; x.font = "600 44px 'Fraunces', Georgia, serif";
    x.fillText("БОТ ШАХМАТИСТА", W / 2, 96);
    x.fillStyle = "#fff"; x.font = "700 104px 'Fraunces', Georgia, serif";
    x.fillText(res === "win" ? "Победа" : res === "loss" ? "Поражение" : "Ничья", W / 2, 230);
    const me = (typeof profile !== "undefined" && profile.name) || "Я";
    x.fillStyle = "#C9C2B4"; x.font = "500 42px Inter, system-ui, sans-serif";
    x.fillText(`${me}  vs  ${g.opp || "Соперник"}`, W / 2, 302);
    // доска
    const bs = 800, bx = (W - bs) / 2, by = 350, sq = bs / 8;
    const flip = typeof myColor !== "undefined" && myColor === "black";
    const board = (typeof game !== "undefined" && game.board) ? game.board() : null;
    const glyph = { p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" };
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const rr = flip ? 7 - r : r, ff = flip ? 7 - f : f;
      x.fillStyle = (r + f) % 2 === 0 ? "#E7DCC3" : "#8C6A46"; x.fillRect(bx + f * sq, by + r * sq, sq, sq);
      const p = board && board[rr] && board[rr][ff];
      if (p) {
        x.font = `${sq * 0.82}px "Segoe UI Symbol","Noto Sans Symbols 2","Apple Symbols",serif`;
        x.textBaseline = "middle"; x.lineWidth = 3;
        const t = glyph[p.type] + "\uFE0E";
        x.strokeStyle = p.color === "w" ? "#2a1c0c" : "#f3e6c8"; x.fillStyle = p.color === "w" ? "#ffffff" : "#1b1510";
        x.strokeText(t, bx + f * sq + sq / 2, by + r * sq + sq / 2 + 4); x.fillText(t, bx + f * sq + sq / 2, by + r * sq + sq / 2 + 4);
        x.textBaseline = "alphabetic";
      }
    }
    x.strokeStyle = "#C9A24B"; x.lineWidth = 6; x.strokeRect(bx - 3, by - 3, bs + 6, bs + 6);
    // ходы и рейтинг
    const hist = (typeof game !== "undefined" && game.history) ? game.history() : [];
    let line = ""; const parts = [];
    for (let i = 0; i < Math.min(hist.length, 16); i += 2) parts.push(`${i / 2 + 1}. ${hist[i]}${hist[i + 1] ? " " + hist[i + 1] : ""}`);
    line = parts.join("  ") + (hist.length > 16 ? " …" : "");
    x.fillStyle = "#EDE7DE"; x.font = "500 34px 'JetBrains Mono', monospace";
    x.fillText(line.slice(0, 64), W / 2, by + bs + 70);
    if (line.length > 64) x.fillText(line.slice(64, 128), W / 2, by + bs + 112);
    const rating = typeof profile !== "undefined" && profile.rating;
    x.fillStyle = "#E4C878"; x.font = "700 56px 'Fraunces', Georgia, serif";
    const d = g.delta ? (g.delta > 0 ? ` (+${g.delta})` : ` (${g.delta})`) : "";
    x.fillText(`${hist.length ? Math.ceil(hist.length / 2) + " ходов" : ""}${rating ? "  ·  рейтинг " + rating + d : ""}`.trim(), W / 2, H - 70);
    return c;
  }
  async function shareCard() {
    const text = `${resLabel((E.game || {}).result || "draw")} в шахматы! Сыграем?`;
    const url = inviteUrl();
    const canvas = drawCard();
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    try {
      const file = new File([blob], "chess-result.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: `${text}\n${url}` }); return; }
    } catch (err) { if (err && err.name === "AbortError") return; }
    showCardFallback(canvas, text, url);
  }
  function showCardFallback(canvas, text, url) {
    let ov = $("engCardOv");
    if (!ov) { ov = document.createElement("div"); ov.id = "engCardOv"; ov.className = "eng-cardov"; document.body.appendChild(ov); }
    const dataUrl = canvas.toDataURL("image/png");
    ov.innerHTML = `<div class="eng-cardov-in"><img src="${dataUrl}" alt="Карточка результата"><p>Зажмите картинку, чтобы сохранить или отправить в чат</p>
      <div class="eng-sheet-btns"><button class="btn btn-primary" type="button" data-cv="tg">Отправить ссылку в Telegram</button><button class="btn btn-ghost" type="button" data-cv="x">Закрыть</button></div></div>`;
    ov.hidden = false;
    ov.onclick = (e) => {
      const b = e.target.closest("[data-cv]"); if (!b && e.target !== ov) return;
      if (b && b.dataset.cv === "tg") { const w = tg(), l = "https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(text); if (w && w.openTelegramLink) w.openTelegramLink(l); else window.open(l, "_blank"); return; }
      ov.hidden = true;
    };
  }

  /* ---------------- разбор и повтор ---------------- */
  const V = { rec: null, fens: [], mv: [], idx: 0, ori: "white", play: null, an: null, worker: null, token: 0 };

  function ensureViewer() {
    let el = $("rvOverlay"); if (el) return el;
    el = document.createElement("div");
    el.id = "rvOverlay"; el.className = "rv-ov"; el.hidden = true;
    document.body.appendChild(el);
    el.addEventListener("click", onViewerClick);
    return el;
  }
  const lastName = (rec) => `${rec.color === "white" ? "белыми" : "чёрными"} против ${rec.opp}`;

  async function openGamesList() {
    const el = ensureViewer();
    el.hidden = false; document.body.classList.add("rv-open");
    el.innerHTML = `<div class="rv-card"><div class="rv-bar"><b>Мои партии</b><button class="eng-x" type="button" data-rv="close" aria-label="Закрыть">${ico("x")}</button></div><div class="rv-body"><div class="empty-state">Загрузка…</div></div></div>`;
    const r = await sapi("GET", "/api/engage/games");
    const body = el.querySelector(".rv-body");
    if (!r.ok) { body.innerHTML = `<div class="empty-state">Не удалось загрузить партии</div>`; return; }
    const list = r.data.games || [];
    E.gamesList = list;
    body.innerHTML = list.length ? `<p class="eng-muted">Последние ${list.length} партий. Нажмите, чтобы разобрать или посмотреть повтор.</p>` + list.map((g, i) => `<button class="rv-g ${g.result}" type="button" data-rv-game="${i}"><span class="rv-g-r">${g.result === "win" ? "Победа" : g.result === "loss" ? "Поражение" : "Ничья"}</span><span class="rv-g-m"><b>${esc(g.opp)}</b><small>${new Date(g.date).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })} · ${Math.ceil(g.plies / 2)} ходов · ${g.color === "white" ? "белые" : "чёрные"}</small></span><span class="rv-g-a">›</span></button>`).join("") : `<div class="empty-state">Сыграйте партию — она появится здесь, и её можно будет разобрать.</div>`;
  }

  async function openViewer(rec, analyze) {
    if (!rec) return;
    if (!rec.moves) {
      const r = await sapi("GET", "/api/engage/games/" + encodeURIComponent(rec.id));
      if (!r.ok) { toast("Не удалось загрузить партию"); return; }
      rec = r.data;
    }
    stopAnalysis();
    V.rec = rec; V.idx = 0; V.retry = null; V.ori = rec.color; V.an = null; V.mv = []; V.fens = [new Chess().fen()];
    const g = new Chess();
    for (const m of rec.moves) {
      const res = g.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] || undefined });
      if (!res) break;
      V.mv.push({ from: res.from, to: res.to, promotion: res.promotion || undefined, san: res.san, color: res.color, captured: res.captured || undefined });
      V.fens.push(g.fen());
    }
    V.idx = V.mv.length;
    const el = ensureViewer(); el.hidden = false; document.body.classList.add("rv-open");
    renderViewer();
    if (analyze) startAnalysis();
  }

  function renderViewer() {
    const el = ensureViewer(), r = V.rec; if (!r) return;
    const resTxt = r.result === "win" ? "Победа" : r.result === "loss" ? "Поражение" : "Ничья";
    el.innerHTML = `<div class="rv-card">
      <div class="rv-bar"><div><b>${resTxt}</b><small>${esc(lastName(r))}</small></div><button class="eng-x" type="button" data-rv="close" aria-label="Закрыть">${ico("x")}</button></div>
      <div class="rv-body">
        <div class="rv-evalbar"><i id="rvEval"></i><span id="rvEvalT">0.0</span></div>
        <div class="board-wrap rv-wrap"><div class="board" id="rvBoard"></div></div>
        <div class="rv-cap" id="rvCap"></div>
        <div class="rv-ctrl"><button type="button" data-rv="first" aria-label="В начало">${ico("skipL")}</button><button type="button" data-rv="prev" aria-label="Назад">${ico("chevL")}</button><button type="button" data-rv="play" id="rvPlay" aria-label="Автопросмотр">${ico("play")}</button><button type="button" data-rv="next" aria-label="Вперёд">${ico("chevR")}</button><button type="button" data-rv="last" aria-label="В конец">${ico("skipR")}</button><button type="button" data-rv="flip" aria-label="Перевернуть доску">${ico("flip")}</button></div>
        <div class="rv-graph" id="rvGraph"></div>
        <div class="rv-moves" id="rvMoves"></div>
        <div id="rvSummary"></div>
      </div></div>`;
    paintBoard(); paintMoves(); paintGraph(); paintSummary();
  }

  function paintBoard() {
    const b = $("rvBoard"); if (!b) return;
    const R = V.retry;
    const g = new Chess(V.fens[R ? R.i : V.idx]), board = g.board();
    const last = !R && V.idx > 0 ? V.mv[V.idx - 1] : null;
    const it = !R && V.an && V.an.items && V.an.items[V.idx - 1];
    const best = it && !isTop(it.cls) && it.cls !== "good" && it.bestMove ? it.bestMove : null;
    const flip = V.ori === "black", FILES = "abcdefgh";
    let html = "";
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const rr = flip ? 7 - r : r, cc = flip ? 7 - c : c;
      const name = FILES[cc] + (8 - rr), p = board[rr][cc];
      let cls = "sq " + ((cc + (8 - rr)) % 2 === 0 ? "light" : "dark");
      if (last && (name === last.from || name === last.to)) cls += " last-move";
      if (best && (name === best.from || name === best.to)) cls += " rv-best";
      if (R && R.sel === name) cls += " selected";
      if (R && R.done && R.best && (name === R.best.from || name === R.best.to)) cls += " rv-best";
      const badge = last && it && SYM[it.cls] && name === last.to ? `<i class="mk mk-${it.cls}" title="${esc(CLS[it.cls])}">${SYM[it.cls]}</i>` : "";
      html += `<div class="${cls}"${R && !R.done ? ` data-rv-sq="${name}"` : ""}>${p ? `<span class="piece ${p.color === "w" ? "piece-white" : "piece-black"}">${pieceSvg(p.color, p.type)}</span>` : ""}${badge}</div>`;
    }
    b.innerHTML = html;
    const cap = $("rvCap");
    if (cap && R) {
      const n = Math.floor(R.i / 2) + 1, col = V.mv[R.i].color === "w" ? "белых" : "чёрных";
      cap.innerHTML = `<b>Сыграйте заново: ход ${n} ${col}</b> <small>${esc(R.msg || "Найдите лучший ход")}</small> ${R.done ? "" : `<button class="rv-retry-btn" type="button" data-rv-retry-show>Показать</button>`}<button class="rv-retry-btn" type="button" data-rv-retry-end>Закрыть</button>`;
    } else if (cap) {
      if (!V.idx) cap.innerHTML = `<span class="eng-muted">Начальная позиция</span>`;
      else {
        const m = V.mv[V.idx - 1], n = Math.ceil(V.idx / 2);
        let t = `<b>${n}${m.color === "w" ? "." : "…"} ${esc(m.san)}</b>`;
        if (it) t += ` <span class="rv-tag ${it.cls}">${CLS[it.cls]}</span>${best ? ` <small>Лучше: ${esc(it.bestSan)}</small>` : ""}`;
        cap.innerHTML = t;
      }
    }
    const ev = V.an && V.an.white ? V.an.white[V.idx] : null;
    const bar = $("rvEval"), tx = $("rvEvalT");
    if (bar && tx) {
      const v = ev == null ? 0 : ev, pct = 50 + 50 * (2 / (1 + Math.exp(-v / 400)) - 1);
      bar.style.width = Math.max(3, Math.min(97, pct)) + "%";
      tx.textContent = ev == null ? "—" : (Math.abs(v) >= 1400 ? (v > 0 ? "мат" : "−мат") : (v > 0 ? "+" : "") + (v / 100).toFixed(1));
    }
    const act = document.querySelector(`#rvMoves [data-rv-ply="${V.idx}"]`);
    document.querySelectorAll("#rvMoves .on").forEach((n) => n.classList.remove("on"));
    if (act) { act.classList.add("on"); act.scrollIntoView({ block: "nearest", inline: "center" }); }
    const cur = $("rvCursor"); if (cur && V.mv.length) cur.setAttribute("x1", (V.idx / V.mv.length) * 300), cur.setAttribute("x2", (V.idx / V.mv.length) * 300);
  }

  const CLS = { brilliant: "Блестящий ход", great: "Отличный ход", best: "Лучший", good: "Хороший", inacc: "Неточность", mistake: "Ошибка", blunder: "Грубая ошибка" };
  // Пометки, как на Lichess: кружок в углу клетки, куда пошла фигура
  const SYM = { brilliant: "!!", great: "!", inacc: "?!", mistake: "?", blunder: "??" };
  const isTop = (c) => c === "best" || c === "brilliant" || c === "great";
  function paintMoves() {
    const el = $("rvMoves"); if (!el) return;
    let h = "";
    V.mv.forEach((m, i) => {
      const it = V.an && V.an.items && V.an.items[i];
      const mark = it && SYM[it.cls] ? `<sup class="mk-t mk-${it.cls}">${SYM[it.cls]}</sup>` : it && it.cls === "best" ? `<i class="d best"></i>` : "";
      if (i % 2 === 0) h += `<span class="rv-n">${i / 2 + 1}.</span>`;
      h += `<button type="button" class="rv-m" data-rv-ply="${i + 1}">${esc(m.san)}${mark}</button>`;
    });
    el.innerHTML = h;
  }

  function paintGraph() {
    const el = $("rvGraph"); if (!el) return;
    const w = V.an && V.an.white;
    if (!w) { el.innerHTML = ""; return; }
    const n = w.length - 1; if (n < 1) { el.innerHTML = ""; return; }
    const pts = w.map((v, i) => { const y = 30 - (2 / (1 + Math.exp(-(v || 0) / 400)) - 1) * 28; return `${(i / n * 300).toFixed(1)},${y.toFixed(1)}`; }).join(" ");
    el.innerHTML = `<svg viewBox="0 0 300 60" preserveAspectRatio="none" data-rv-graph><line x1="0" y1="30" x2="300" y2="30" class="rv-g0"/><polyline points="${pts}" class="rv-gl"/><line id="rvCursor" x1="${V.idx / n * 300}" y1="0" x2="${V.idx / n * 300}" y2="60" class="rv-gc"/></svg>`;
  }

  function paintSummary() {
    const el = $("rvSummary"); if (!el) return;
    const a = V.an;
    if (!a) { el.innerHTML = `<button class="btn btn-primary btn-block" type="button" data-rv="analyze">Разобрать партию движком</button>`; return; }
    if (!a.done) { el.innerHTML = `<div class="rv-prog"><span>Анализ позиций… ${a.progress}%</span><i style="width:${a.progress}%"></i></div>`; return; }
    if (a.error) { el.innerHTML = `<div class="empty-state">Не удалось выполнить разбор</div><button class="btn btn-secondary btn-block" type="button" data-rv="analyze">Повторить</button>`; return; }
    const me = V.rec.color === "white" ? "w" : "b";
    const side = (c) => {
      const its = a.items.filter((x) => x.color === c);
      const cnt = (k) => its.filter((x) => x.cls === k).length;
      const avg = its.length ? its.reduce((s, x) => s + x.cpl, 0) / its.length : 0;
      return { acc: Math.round(100 * Math.exp(-avg / 110)), best: its.filter((x) => isTop(x.cls)).length, inacc: cnt("inacc"), mistake: cnt("mistake"), blunder: cnt("blunder"), n: its.length };
    };
    const mine = side(me), opp = side(me === "w" ? "b" : "w");
    const worst = a.items.map((x, i) => ({ ...x, i })).filter((x) => x.color === me && (x.cls === "mistake" || x.cls === "blunder")).sort((p, q) => q.cpl - p.cpl).slice(0, 3);
    const bests = a.items.map((x, i) => ({ ...x, i })).filter((x) => x.color === me && isTop(x.cls) && x.gain >= 60).sort((p, q) => q.gain - p.gain).slice(0, 3);
    const mom = (x, good) => `<div class="rv-momw"><button class="rv-mom ${good ? "good" : "bad"}" type="button" data-rv-ply="${x.i + 1}"><b>Ход ${Math.floor(x.i / 2) + 1}: ${esc(V.mv[x.i].san)}</b><small>${good ? "Сильный ход — вы воспользовались ошибкой соперника" : `${CLS[x.cls]} · лучше было ${esc(x.bestSan)}`}</small></button>${good || !x.bestMove ? "" : `<button class="rv-retry-btn" type="button" data-rv-retry="${x.i}">Сыграть заново</button>`}</div>`;
    el.innerHTML = `
      <div class="rv-acc"><div><b>${mine.acc}%</b><span>Ваша точность</span></div><div><b>${opp.acc}%</b><span>Соперник</span></div></div>
      <div class="rv-cnt"><span class="best">Лучших: <b>${mine.best}</b></span><span class="inacc">Неточностей: <b>${mine.inacc}</b></span><span class="mistake">Ошибок: <b>${mine.mistake}</b></span><span class="blunder">Грубых: <b>${mine.blunder}</b></span></div>
      ${worst.length ? `<h4>Над чем поработать</h4>${worst.map((x) => mom(x, false)).join("")}` : `<div class="rv-clean">Без грубых ошибок — отличная партия!</div>`}
      ${bests.length ? `<h4>Лучшие ходы</h4>${bests.map((x) => mom(x, true)).join("")}` : ""}
      <p class="eng-muted">Оценка движка приблизительная (глубина ~6 полуходов).</p>`;
  }

  /* ---- сам анализ: по позиции за раз в воркере ---- */
  function stopAnalysis() { V.token++; if (V.worker) { try { V.worker.terminate(); } catch {} V.worker = null; } }
  function startAnalysis() {
    stopAnalysis();
    const token = V.token, n = V.mv.length;
    V.an = { done: false, progress: 0, white: [], items: [] };
    paintSummary();
    let w;
    try { w = new Worker("analyze-worker.js"); } catch { V.an = { done: true, error: true }; paintSummary(); return; }
    V.worker = w;
    const raw = []; // оценка позиции i с точки зрения того, чей ход
    let i = 0;
    const timeMs = n > 90 ? 110 : 170;
    const terminal = (idx) => {
      const g = new Chess(V.fens[idx]);
      return g.in_checkmate() ? -30000 : (g.game_over() ? 0 : null);
    };
    const next = () => {
      if (token !== V.token) return;
      if (i > n) return finish();
      const tv = terminal(i);
      if (tv !== null) { raw[i] = { s: tv, best: null }; i++; V.an.progress = Math.round(i / (n + 1) * 100); paintSummary(); return next(); }
      w.postMessage({ id: i, moves: V.mv.slice(0, i).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion })), timeMs });
    };
    w.onmessage = (e) => {
      if (token !== V.token) return;
      const d = e.data || {};
      if (d.error) { V.an = { done: true, error: true }; paintSummary(); stopAnalysis(); return; }
      raw[d.id] = { s: d.score == null ? 0 : d.score, best: d.best };
      i = d.id + 1;
      V.an.progress = Math.round(i / (n + 1) * 100);
      const bar = document.querySelector("#rvSummary .rv-prog");
      if (bar) { bar.firstElementChild.textContent = `Анализ позиций… ${V.an.progress}%`; bar.lastElementChild.style.width = V.an.progress + "%"; }
      next();
    };
    w.onerror = () => { if (token !== V.token) return; V.an = { done: true, error: true }; paintSummary(); stopAnalysis(); };
    const CL = 1500, clamp = (v) => Math.max(-CL, Math.min(CL, v));
    function finish() {
      const white = raw.map((r, idx) => clamp(idx % 2 === 0 ? r.s : -r.s));
      const items = [];
      for (let k = 0; k < n; k++) {
        const color = k % 2 === 0 ? "w" : "b", sign = color === "w" ? 1 : -1;
        const before = sign * white[k], after = sign * white[k + 1];
        const cpl = Math.max(0, before - after);
        const m = V.mv[k], bm = raw[k].best;
        const isBest = bm && bm.from === m.from && bm.to === m.to && (bm.promotion || "") === (m.promotion || "");
        let cls = isBest || cpl < 12 ? "best" : cpl < 40 ? "good" : cpl < 90 ? "inacc" : cpl < 220 ? "mistake" : "blunder";
        let bestSan = null;
        if (bm && !isTop(cls) && cls !== "good") { try { const gg = new Chess(V.fens[k]); const rr = gg.move({ from: bm.from, to: bm.to, promotion: bm.promotion || "q" }); bestSan = rr && rr.san; } catch {} }
        // gain: насколько оценка выросла в нашу пользу с прошлого нашего хода (соперник ошибся, а мы это использовали)
        const gain = k > 0 ? sign * white[k + 1] - sign * white[k - 1] : 0;
        // «!!» — лучший ход с жертвой фигуры, после которой оценка не падает; «!» — лучший ход, которым мы воспользовались ошибкой соперника.
        // В уже выигранной позиции (+6 и больше) такие пометки не ставим.
        if (cls === "best" && before < 600) {
          const val = { p: 1, n: 3, b: 3, r: 5, q: 9 }, nxt = V.mv[k + 1];
          const lostVal = nxt && nxt.to === m.to && nxt.captured ? (val[nxt.captured] || 0) : 0;
          const gotVal = m.captured ? (val[m.captured] || 0) : 0;
          const after2 = white[k + 2] !== undefined ? sign * white[k + 2] : null;
          if (lostVal >= 3 && lostVal > gotVal && after2 !== null && after2 >= before - 40 && after2 > -150) cls = "brilliant";
          else if (gain >= 150) cls = "great";
        }
        items.push({ color, cpl: isBest ? 0 : cpl, cls, bestMove: bm, bestSan, gain });
      }
      V.an = { done: true, progress: 100, white, items };
      stopAnalysis();
      renderViewerKeep();
    }
    next();
  }
  function renderViewerKeep() { paintBoard(); paintMoves(); paintGraph(); paintSummary(); }

  function go(i) { V.retry = null; V.idx = Math.max(0, Math.min(V.mv.length, i)); paintBoard(); }
  // «Сыграть заново»: позиция до ошибки, нужно найти лучший ход движка
  function retryTap(name) {
    const R = V.retry, g = new Chess(V.fens[R.i]), p = g.get(name);
    const turn = g.turn();
    if (!R.sel) { if (p && p.color === turn) R.sel = name; return paintBoard(); }
    if (R.sel === name) { R.sel = null; return paintBoard(); }
    if (p && p.color === turn) { R.sel = name; return paintBoard(); }
    const mv = g.move({ from: R.sel, to: name, promotion: "q" });
    R.sel = null;
    if (!mv) { R.msg = "Так ходить нельзя"; return paintBoard(); }
    const b = R.best, ok = b && b.from === mv.from && b.to === mv.to;
    R.msg = ok ? "Верно! Это лучший ход" : `${mv.san} — не лучший ход, попробуйте ещё`;
    if (ok) R.done = true;
    paintBoard();
  }
  function togglePlay() {
    const b = $("rvPlay");
    if (V.play) { clearInterval(V.play); V.play = null; if (b) b.innerHTML = ico("play"); return; }
    if (V.idx >= V.mv.length) go(0);
    if (b) b.innerHTML = ico("pause");
    V.play = setInterval(() => { if (V.idx >= V.mv.length) { togglePlay(); return; } go(V.idx + 1); }, 850);
  }
  function closeViewer() {
    if (V.play) { clearInterval(V.play); V.play = null; }
    stopAnalysis();
    const el = $("rvOverlay"); if (el) el.hidden = true;
    document.body.classList.remove("rv-open");
  }
  function onViewerClick(e) {
    const gm = e.target.closest("[data-rv-game]");
    if (gm) { const rec = (E.gamesList || [])[Number(gm.dataset.rvGame)]; if (rec) openViewer(rec, false); return; }
    const rt = e.target.closest("[data-rv-retry]");
    if (rt) { if (V.play) togglePlay(); const i = Number(rt.dataset.rvRetry), it = V.an && V.an.items[i]; V.retry = { i, sel: null, msg: "", done: false, best: it && it.bestMove }; paintBoard(); const bd = $("rvBoard"); if (bd) bd.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    if (e.target.closest("[data-rv-retry-end]")) { V.retry = null; paintBoard(); return; }
    if (e.target.closest("[data-rv-retry-show]")) { const R = V.retry; if (R) { R.done = true; R.msg = "Лучший ход подсвечен"; paintBoard(); } return; }
    const sqEl = e.target.closest("[data-rv-sq]");
    if (sqEl && V.retry && !V.retry.done) { retryTap(sqEl.dataset.rvSq); return; }
    const ply = e.target.closest("[data-rv-ply]");
    if (ply) { if (V.play) togglePlay(); go(Number(ply.dataset.rvPly)); return; }
    const gr = e.target.closest("[data-rv-graph]");
    if (gr && V.mv.length) { const r = gr.getBoundingClientRect(); go(Math.round((e.clientX - r.left) / r.width * V.mv.length)); return; }
    const b = e.target.closest("[data-rv]"); if (!b) return;
    const a = b.dataset.rv;
    if (a === "close") closeViewer();
    else if (a === "first") go(0);
    else if (a === "prev") go(V.idx - 1);
    else if (a === "next") go(V.idx + 1);
    else if (a === "last") go(V.mv.length);
    else if (a === "flip") { V.ori = V.ori === "white" ? "black" : "white"; paintBoard(); }
    else if (a === "play") togglePlay();
    else if (a === "analyze") startAnalysis();
  }
  document.addEventListener("keydown", (e) => {
    const el = $("rvOverlay"); if (!el || el.hidden || !V.rec || !V.mv.length) return;
    if (e.key === "ArrowLeft") go(V.idx - 1); else if (e.key === "ArrowRight") go(V.idx + 1); else if (e.key === "Escape") closeViewer();
  });

  /* ---------------- подключение к существующему коду ---------------- */
  // Оборачиваем напрямую по идентификатору: функции объявлены в глобальной области.
  function install() {
    installSeasonTab();
    ensureHomeCard(); renderHome();
    ensureReactBar();

    if (typeof switchPage === "function") { const o = switchPage; switchPage = function (n) { o.apply(this, arguments); if (n === "home" || n === "profile") refresh(); if (n !== "tournaments") { const p = $("tourTabSeason"); if (p) p.hidden = true; } }; }
    if (typeof showTourTab === "function") {
      const o = showTourTab;
      showTourTab = function (tab) {
        const pane = $("tourTabSeason");
        if (tab === "season") {
          CUP.tab = tab;
          document.querySelectorAll("[data-tour-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tourTab === tab));
          $("tourTabCup").hidden = true; $("tourTabHistory").hidden = true; if (pane) pane.hidden = false;
          loadBoard(); return;
        }
        if (pane) pane.hidden = true;
        return o.apply(this, arguments);
      };
    }
    if (typeof refreshProfileUI === "function") { const o = refreshProfileUI; refreshProfileUI = function () { const r = o.apply(this, arguments); renderProfile(); if (!E.st && logged()) refresh(); return r; }; }
    if (typeof reportPuzzleSolved === "function") { const o = reportPuzzleSolved; reportPuzzleSolved = async function () { const r = await o.apply(this, arguments); setTimeout(() => refresh(true), 400); return r; }; }
    if (typeof finishAllPuzzles === "function") {
      const o = finishAllPuzzles;
      finishAllPuzzles = function () {
        if (E.dailyRun) { E.dailyRun = false; exitPuzzleMode(); toast("Задача дня решена", 3000); if (typeof setStatus === "function") setStatus("Задача дня решена"); return; }
        return o.apply(this, arguments);
      };
    }
    if (typeof exitPuzzleMode === "function") { const o = exitPuzzleMode; exitPuzzleMode = function () { E.dailyRun = false; return o.apply(this, arguments); }; }

    // Сообщения сервера: реакции, реванш, итог партии, начало новой.
    if (typeof handleWSMessage === "function") {
      const o = handleWSMessage;
      handleWSMessage = function (msg) {
        try { tap(msg); } catch (e) { console.error(e); }
        return o.apply(this, arguments);
      };
    }
    // Партия с ботом: показываем итог один раз, когда она закончилась.
    if (typeof finishBotGame === "function") {
      const o = finishBotGame;
      finishBotGame = function (result) {
        const wasActive = typeof botGame !== "undefined" && botGame && botGame.active;
        const r = o.apply(this, arguments);
        try {
          if (wasActive && (result === "win" || result === "loss" || result === "draw")) {
            E.rec = null;
            E.game = { kind: "bot", opp: "Бот «" + ((typeof BOT_LEVEL_NAMES !== "undefined" && BOT_LEVEL_NAMES[botGame.level]) || "") + "»", guest: !logged() || !botGame.remote };
            setReactVisible(false);
            setTimeout(() => showSheet(result, {}), 900);
            setTimeout(() => refresh(true), 2500);
          }
        } catch (e) { console.error(e); }
        return r;
      };
    }
    for (const fn of ["endOnlineGame", "exitBotGame"]) {
      if (typeof window[fn] === "function") { const o = window[fn]; window[fn] = function () { setReactVisible(false); hideSheet(); return o.apply(this, arguments); }; }
    }
    if (typeof rematchBot === "function") { const o = rematchBot; rematchBot = function () { hideSheet(); return o.apply(this, arguments); }; }

    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); });
    setTimeout(() => refresh(true), 600);
  }

  function tap(msg) {
    switch (msg.type) {
      case "match_found":
        hideSheet(); E.rec = null;
        E.game = { kind: "online", roomId: msg.roomId, color: msg.color, opp: msg.opponent && msg.opponent.name, oppRating: msg.opponent && msg.opponent.rating, tournament: Boolean(msg.tournamentId), friend: Boolean(msg.friend), guest: !logged() };
        setReactVisible(!msg.tournamentId);
        break;
      case "game_over":
        if (E.game && E.game.kind === "online" && msg.roomId === E.game.roomId && !E.game.tournament && msg.result !== "aborted") {
          const res = msg.result;
          setTimeout(() => showSheet(res, { delta: msg.rated === false ? 0 : msg.ratingDelta }), 700);
          setTimeout(() => refresh(true), 2500);
        } else if (E.game && msg.roomId === E.game.roomId && E.game.tournament) setTimeout(() => refresh(true), 2500);
        break;
      case "bot_over":
        if (E.game && E.game.kind === "bot" && msg.ratingDelta !== undefined && msg.rated !== false) {
          E.game.delta = msg.ratingDelta;
          const t = document.querySelector("#engSheet .eng-sheet-title");
          if (t && !t.querySelector(".eng-delta") && msg.ratingDelta) t.insertAdjacentHTML("beforeend", ` <span class="eng-delta ${msg.ratingDelta > 0 ? "up" : "down"}">${msg.ratingDelta > 0 ? "+" : ""}${msg.ratingDelta}</span>`);
        }
        break;
      case "reaction": if (E.game && msg.roomId === E.game.roomId) floatEmoji(msg.emoji, false); break;
      case "rematch_offered": case "rematch_status": onRematchMsg(msg); break;
      case "engage_toast": toast(msg.text, 4200); refresh(true); break;
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install); else install();
})();
