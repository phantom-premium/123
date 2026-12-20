/* Медали Unicum в 3D: настоящая модель (three.js), которую можно вращать пальцем.
   Cup3D.mount(root) — находит .cup3d-slot и ставит в них 3D-медали. Пока three.js грузится
   (или если WebGL недоступен) в слоте остаётся обычная SVG-картинка.
   data-view="mini" — крупный план для маленьких плашек в профиле. */
(function () {
  "use strict";
  const THREE_URL = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";

  const TIERS = {
    gold:    { body: 0xE9C45C, trim: 0xF7E3A0, rough: 0.22, metal: 1, ribbon: 0xB3262E, stripe: 0xF1D98A },
    silver:  { body: 0xCDD5DF, trim: 0xF1F4F8, rough: 0.2,  metal: 1, ribbon: 0x2F5D8A, stripe: 0xE3E9F0 },
    bronze:  { body: 0xC8803F, trim: 0xE9B084, rough: 0.28, metal: 1, ribbon: 0x2F6B4F, stripe: 0xE9B084 },
    crystal: { body: 0xBFE8FF, trim: 0xE9C45C, rough: 0.04, metal: 0.15, glass: true, ribbon: 0x6FB7DA, stripe: 0xF4FBFF },
  };

  let loading = null;
  let failed = false;

  function loadThree() {
    if (window.THREE) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = THREE_URL; s.async = true;
      s.onload = () => (window.THREE ? res() : rej(new Error("no THREE")));
      s.onerror = () => rej(new Error("load failed"));
      document.head.appendChild(s);
    });
    return loading;
  }

  /* ---- маленький разбор SVG-контура (M L C Q Z) → THREE.Shape, чтобы взять коня из фигур ---- */
  function shapeFromPath(d, T, tx, ty) {
    const tok = d.match(/[MLCQZ]|-?\d*\.?\d+/g);
    let i = 0, sh = null, cur = null; const out = [];
    const P = () => { const x = parseFloat(tok[i++]), y = parseFloat(tok[i++]); return [tx(x), ty(y)]; };
    while (i < tok.length) {
      const c = tok[i++];
      if (c === "M") { cur = new T.Path(); const p = P(); cur.moveTo(p[0], p[1]); out.push(cur); }
      else if (c === "L") { const p = P(); cur.lineTo(p[0], p[1]); }
      else if (c === "C") { const a = P(), b = P(), p = P(); cur.bezierCurveTo(a[0], a[1], b[0], b[1], p[0], p[1]); }
      else if (c === "Q") { const a = P(), p = P(); cur.quadraticCurveTo(a[0], a[1], p[0], p[1]); }
      else if (c === "Z") { /* контур замкнётся сам */ }
    }
    sh = new T.Shape(out[0].getPoints(24));
    for (let k = 1; k < out.length; k++) sh.holes.push(new T.Path(out[k].getPoints(16)));
    return sh;
  }

  function envTexture(T, renderer) {
    // «Студия»: тёмный купол и несколько ярких софтбоксов — именно они дают металлу блики.
    const sc = new T.Scene();
    sc.background = new T.Color(0x14110d);
    const mk = (w, h, x, y, z, c, k) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m);
    };
    mk(10, 6, 0, 9, 2, 0xffffff, 5);
    mk(4, 12, -9, 2, 3, 0xfff1d6, 3.2);
    mk(4, 12, 9, 2, -2, 0xcfe6ff, 2.6);
    mk(12, 3, 0, -2, 9, 0xffe2b0, 1.8);
    mk(8, 8, 0, 3, -10, 0xffffff, 1.4);
    const pm = new T.PMREMGenerator(renderer);
    const tex = pm.fromScene(sc, 0.03).texture;
    pm.dispose();
    return tex;
  }

  function build(T, tier) {
    const t = TIERS[tier] || TIERS.gold;
    const g = new T.Group();
    const metal = (c, r = t.rough, m = t.metal) => new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r, envMapIntensity: 1.25 });
    const bodyMat = t.glass
      ? new T.MeshPhysicalMaterial({ color: t.body, metalness: t.metal, roughness: t.rough, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.82, envMapIntensity: 1.9 })
      : metal(t.body);
    const trimMat = metal(t.trim, 0.2, 1);
    const inkMat = new T.MeshStandardMaterial({ color: 0x15110d, metalness: 0.5, roughness: 0.38, envMapIntensity: 1 });
    const ribbonMat = new T.MeshStandardMaterial({ color: t.ribbon, metalness: 0, roughness: 0.62, side: T.DoubleSide, envMapIntensity: 0.6 });
    const stripeMat = new T.MeshStandardMaterial({ color: t.stripe, metalness: 0.3, roughness: 0.45, side: T.DoubleSide });

    // ---- сама медаль: диск + рельефный ободок + выпуклая середина с конём (с обеих сторон) ----
    const medal = new T.Group();
    const disc = new T.Mesh(new T.CylinderGeometry(0.88, 0.88, 0.14, 96), bodyMat);
    disc.rotation.x = Math.PI / 2; medal.add(disc);
    medal.add(new T.Mesh(new T.TorusGeometry(0.9, 0.075, 20, 112), trimMat));   // внешний ободок

    const kd = "M13.2 34 C13.2 30.4 14.6 27.8 17.4 25.2 C15.8 25.6 13.8 26.8 12.4 28.4 L10.4 27 C9.4 25.4 10 23.4 11.6 21.4 C13.2 19.4 14.8 17.6 15.4 15.2 L15 9.6 L18.4 12 C20 10.6 22.4 9.8 24.8 10.2 C31.4 11.4 34.8 17.6 34.2 25 C34 28.6 33.6 31.6 33.2 34 Z M15.8 17.6 C15.8 16.99 16.29 16.5 16.9 16.5 C17.51 16.5 18 16.99 18 17.6 C18 18.21 17.51 18.7 16.9 18.7 C16.29 18.7 15.8 18.21 15.8 17.6 Z";
    const S = 0.036;
    const shape = shapeFromPath(kd, T, (x) => (x - 22.5) * S, (y) => -(y - 21.8) * S);
    const kg = new T.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 20 });

    [1, -1].forEach((side) => {
      const face = new T.Group();
      const ringG = new T.Mesh(new T.TorusGeometry(0.73, 0.022, 12, 96), trimMat); ringG.position.z = 0.072; face.add(ringG);
      const dome = new T.Mesh(new T.CylinderGeometry(0.62, 0.62, 0.05, 80), trimMat);
      dome.rotation.x = Math.PI / 2; dome.position.z = 0.09; face.add(dome);
      for (let k = 0; k < 20; k++) {                                              // бусинки по кругу
        const a = (k / 20) * Math.PI * 2;
        const b = new T.Mesh(new T.SphereGeometry(0.026, 10, 10), trimMat);
        b.position.set(Math.cos(a) * 0.81, Math.sin(a) * 0.81, 0.072); face.add(b);
      }
      const knight = new T.Mesh(kg, inkMat); knight.position.z = 0.112; face.add(knight);
      if (side < 0) face.rotation.y = Math.PI;
      medal.add(face);
    });
    medal.position.y = 1.5;
    g.add(medal);

    // ---- ушко и лента (V-образная) ----
    const loop = new T.Mesh(new T.TorusGeometry(0.13, 0.04, 14, 40), trimMat);
    loop.rotation.y = Math.PI / 2; loop.position.set(0, 1.5 + 0.98, 0); g.add(loop);
    const neck = new T.Mesh(new T.CylinderGeometry(0.07, 0.09, 0.14, 20), trimMat);
    neck.position.set(0, 1.5 + 0.9, 0); g.add(neck);
    [1, -1].forEach((sd) => {
      const band = new T.Group();
      band.add(new T.Mesh(new T.BoxGeometry(0.4, 1.15, 0.025), ribbonMat));
      const stripe = new T.Mesh(new T.BoxGeometry(0.09, 1.15, 0.03), stripeMat); band.add(stripe);
      band.position.set(sd * 0.2, 1.5 + 1.0 + 0.5, sd * 0.004);
      band.rotation.z = -sd * 0.3;
      g.add(band);
    });
    return g;
  }

  /* ---- Общий рендерер: одна WebGL-сцена рисует кубки во все слоты страницы ---- */
  const RW = 300, RH = 334;           // фиксированный размер кадра, в слотах он масштабируется
  let S = null;                       // { T, renderer, scene, camera, root, models, shadow, raf, dead }
  const insts = new Map();            // key → { key, slot, canvas, ctx, tier, spin, ry, vel, drag, idleAt }
  const wanted = new Map();           // слоты, ожидающие загрузки three.js

  function initScene() {
    const T = window.THREE;
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(1);
    renderer.setSize(RW, RH, false);
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    const scene = new T.Scene();
    scene.environment = envTexture(T, renderer);
    const camera = new T.PerspectiveCamera(30, RW / RH, 0.1, 50);
    camera.position.set(0, 2.1, 9.8);
    camera.lookAt(0, 1.95, 0);
    const key = new T.DirectionalLight(0xffffff, 0.9); key.position.set(3, 6, 5); scene.add(key);
    const root = new T.Group(); scene.add(root);
    S = { T, renderer, scene, camera, root, models: {}, raf: 0, dead: false, last: 0 };
    renderer.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); });
  }

  function modelFor(tier) {
    if (!S.models[tier]) { const m = build(S.T, tier); m.visible = false; S.root.add(m); S.models[tier] = m; }
    return S.models[tier];
  }

  function drawInst(i) {
    const cw = Math.round(i.canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2));
    const ch = Math.round(i.canvas.clientHeight * Math.min(window.devicePixelRatio || 1, 2));
    if (cw && ch && (i.canvas.width !== cw || i.canvas.height !== ch)) { i.canvas.width = cw; i.canvas.height = ch; }
    for (const k in S.models) S.models[k].visible = false;
    modelFor(i.tier).visible = true;
    // обычный вид — медаль с лентой целиком; «mini» — крупный план самой медали для плашек
    if (i.mini) { S.camera.position.set(0, 1.9, 5.6); S.camera.lookAt(0, 1.95, 0); }
    else { S.camera.position.set(0, 2.1, 9.8); S.camera.lookAt(0, 1.95, 0); }
    S.root.rotation.y = i.ry;
    S.renderer.render(S.scene, S.camera);
    i.ctx.clearRect(0, 0, i.canvas.width, i.canvas.height);
    i.ctx.drawImage(S.renderer.domElement, 0, 0, RW, RH, 0, 0, i.canvas.width, i.canvas.height);
  }

  function frame(now) {
    if (!S || S.dead) return;
    S.raf = 0;
    if (document.hidden) return;
    const live = [];
    insts.forEach((i) => { if (i.canvas.isConnected) live.push(i); });
    if (!live.length) return;
    const interactive = live.some((i) => i.spin);
    // Маленькие кубки в списках — 30 кадров/с, чтобы не греть телефон; большой — по частоте экрана.
    if (!interactive && now - S.last < 33) { S.raf = requestAnimationFrame(frame); return; }
    const dt = Math.min(0.05, (now - (S.last || now)) / 1000); S.last = now;
    live.forEach((i) => {
      if (i.canvas.offsetParent === null) return; // раздел скрыт
      if (!i.drag) {
        if (Math.abs(i.vel) > 0.0004) { i.ry += i.vel; i.vel *= Math.pow(0.04, dt); }
        else if (!i.spin || now - i.idleAt > 1800) i.ry += dt * (i.spin ? 0.45 : 0.55);
      }
      drawInst(i);
    });
    S.raf = requestAnimationFrame(frame);
  }
  function kick() { if (S && !S.dead && !S.raf) { S.last = 0; S.raf = requestAnimationFrame(frame); } }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) kick(); });

  function realize(slot, tier, key, spin, mini) {
    let i = insts.get(key);
    if (!i) {
      const canvas = document.createElement("canvas");
      canvas.className = "cup3d-canvas";
      i = { key, canvas, ctx: canvas.getContext("2d"), tier, spin, mini: Boolean(mini), ry: 0.5 + insts.size * 0.9, vel: 0, drag: null, idleAt: 0 };
      if (spin) {
        canvas.style.touchAction = "pan-y"; canvas.style.cursor = "grab";
        canvas.addEventListener("pointerdown", (e) => {
          i.drag = { id: e.pointerId, x: e.clientX }; i.vel = 0;
          try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        });
        canvas.addEventListener("pointermove", (e) => {
          if (!i.drag || e.pointerId !== i.drag.id) return;
          const dx = e.clientX - i.drag.x; i.drag.x = e.clientX;
          i.ry += dx * 0.011; i.vel = dx * 0.011;
          if (e.cancelable) e.preventDefault();
        });
        const end = (e) => { if (i.drag && e.pointerId === i.drag.id) { i.drag = null; i.idleAt = performance.now(); } };
        canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
      }
      insts.set(key, i);
    }
    i.tier = tier; i.spin = spin; i.mini = Boolean(mini); i.slot = slot;
    if (i.canvas.parentNode !== slot) slot.replaceChildren(i.canvas);
    slot.classList.add("ready");
    drawInst(i);              // первый кадр сразу, без «мигания»
    kick();
  }

  function flush() {
    wanted.forEach((w, key) => { if (w.slot.isConnected) realize(w.slot, w.tier, key, w.spin, w.mini); });
    wanted.clear();
  }

  function disposeAll() {
    wanted.clear(); insts.clear();
    if (!S) return;
    S.dead = true; cancelAnimationFrame(S.raf);
    S.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
    });
    S.renderer.dispose(); try { S.renderer.forceContextLoss(); } catch (_) {}
    S = null;
  }

  // Нет WebGL / не загрузился three.js: вместо вечной заглушки показываем плоский кубок
  function fallback(slot) {
    if (slot.classList.contains("ready") || typeof window.cupSvg !== "function") return;
    slot.innerHTML = window.cupSvg(slot.dataset.tier || "gold", slot.dataset.view === "mini" ? 34 : 70);
  }

  window.Cup3D = {
    /* Находит все .cup3d-slot внутри root и ставит в них 3D-кубки. Нет слотов — освобождаем WebGL. */
    mount(root) {
      if (!root) return;
      if (failed) { root.querySelectorAll(".cup3d-slot").forEach(fallback); return; }
      const slots = Array.from(root.querySelectorAll(".cup3d-slot"));
      if (!slots.length) { if (!document.querySelector(".cup3d-slot")) disposeAll(); return; }
      const keys = new Set();
      slots.forEach((slot, n) => {
        const key = slot.dataset.key || ("s" + n); keys.add(key);
        const tier = TIERS[slot.dataset.tier] ? slot.dataset.tier : "gold";
        const spin = slot.dataset.spin !== "0";
        const mini = slot.dataset.view === "mini";
        if (S && !S.dead) realize(slot, tier, key, spin, mini); else wanted.set(key, { slot, tier, spin, mini });
      });
      insts.forEach((i, k) => { if (!keys.has(k) && !i.canvas.isConnected) insts.delete(k); });
      if (S && !S.dead) return;
      loadThree().then(() => {
        try { if (!S || S.dead) initScene(); } catch (e) { failed = true; document.querySelectorAll(".cup3d-slot").forEach(fallback); return; }
        flush();
      }).catch(() => { failed = true; document.querySelectorAll(".cup3d-slot").forEach(fallback); });
    },
    dispose: disposeAll,
  };
})();
