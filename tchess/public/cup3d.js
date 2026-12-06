/* Кубок Unicum в 3D: настоящая модель (three.js), которую можно вращать пальцем.
   Cup3D.attach(slotEl, tier) — вставляет вьюер в слот. Пока three.js грузится
   (или если WebGL недоступен) в слоте остаётся обычная SVG-картинка. */
(function () {
  "use strict";
  const THREE_URL = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";

  const TIERS = {
    gold:    { body: 0xE9C45C, trim: 0xF7E3A0, rough: 0.22, metal: 1 },
    silver:  { body: 0xCDD5DF, trim: 0xF1F4F8, rough: 0.2,  metal: 1 },
    bronze:  { body: 0xC8803F, trim: 0xE9B084, rough: 0.28, metal: 1 },
    crystal: { body: 0xBFE8FF, trim: 0xE9C45C, rough: 0.04, metal: 0.15, glass: true },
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
      ? new T.MeshPhysicalMaterial({ color: t.body, metalness: t.metal, roughness: t.rough, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.8, envMapIntensity: 1.9, side: T.DoubleSide })
      : metal(t.body);
    const trimMat = metal(t.glass ? t.trim : t.trim, 0.2, 1);
    const goldMat = metal(0xE9C45C, 0.2, 1);

    // Чаша + ножка + основание — одна поверхность вращения (внешняя и внутренняя стенки)
    const prof = [
      [0.001, 0], [0.64, 0], [0.64, 0.05], [0.58, 0.1], [0.5, 0.17], [0.34, 0.26], [0.2, 0.36], [0.14, 0.52], [0.125, 0.82],
      [0.17, 0.92], [0.25, 1.02], [0.27, 1.1], [0.22, 1.2], [0.14, 1.28], [0.12, 1.42], [0.2, 1.56], [0.42, 1.7],
      [0.68, 1.88], [0.86, 2.14], [0.95, 2.46], [0.97, 2.8], [0.985, 3.0], [0.96, 3.04], [0.93, 3.0],
      [0.9, 2.8], [0.86, 2.48], [0.76, 2.16], [0.56, 1.92], [0.3, 1.78], [0.001, 1.74],
    ].map((p) => new T.Vector2(p[0], p[1]));
    const cup = new T.Mesh(new T.LatheGeometry(prof, 96), bodyMat);
    g.add(cup);

    // Кольца-пояски
    const ring = (r, y, tube, mat) => { const m = new T.Mesh(new T.TorusGeometry(r, tube, 16, 96), mat); m.rotation.x = Math.PI / 2; m.position.y = y; g.add(m); };
    ring(0.975, 3.0, 0.035, trimMat);
    ring(0.9, 2.18, 0.03, trimMat);
    ring(0.27, 1.1, 0.04, trimMat);
    ring(0.6, 0.06, 0.04, trimMat);

    // Ручки
    const hp = [[0.9, 2.6], [1.38, 2.72], [1.62, 2.34], [1.46, 1.96], [1.0, 1.84], [0.64, 1.9]].map((p) => new T.Vector3(p[0], p[1], 0));
    const hg = new T.TubeGeometry(new T.CatmullRomCurve3(hp, false, "catmullrom", 0.5), 64, 0.075, 16, false);
    const h1 = new T.Mesh(hg, trimMat), h2 = h1.clone(); h2.scale.x = -1;
    g.add(h1, h2);

    // Постамент: тёмный камень + золотые таблички с конём
    const plinth = new T.Mesh(new T.BoxGeometry(1.7, 0.5, 1.7), new T.MeshStandardMaterial({ color: 0x1b1713, metalness: 0.35, roughness: 0.32, envMapIntensity: 1 }));
    plinth.position.y = -0.25; g.add(plinth);
    const cap = new T.Mesh(new T.BoxGeometry(1.84, 0.07, 1.84), goldMat); cap.position.y = -0.035 - 0.0; cap.position.y = -0.005; g.add(cap);
    const foot = new T.Mesh(new T.BoxGeometry(1.84, 0.07, 1.84), goldMat); foot.position.y = -0.5; g.add(foot);

    const kd = "M13.2 34 C13.2 30.4 14.6 27.8 17.4 25.2 C15.8 25.6 13.8 26.8 12.4 28.4 L10.4 27 C9.4 25.4 10 23.4 11.6 21.4 C13.2 19.4 14.8 17.6 15.4 15.2 L15 9.6 L18.4 12 C20 10.6 22.4 9.8 24.8 10.2 C31.4 11.4 34.8 17.6 34.2 25 C34 28.6 33.6 31.6 33.2 34 Z M15.8 17.6 C15.8 16.99 16.29 16.5 16.9 16.5 C17.51 16.5 18 16.99 18 17.6 C18 18.21 17.51 18.7 16.9 18.7 C16.29 18.7 15.8 18.21 15.8 17.6 Z";
    const S = 0.021;
    const shape = shapeFromPath(kd, T, (x) => (x - 22.5) * S, (y) => -(y - 22) * S);
    const kg = new T.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 20 });
    [[0, 0], [Math.PI, 0]].forEach(([ry]) => {
      const plate = new T.Mesh(new T.BoxGeometry(0.78, 0.36, 0.03), goldMat);
      const knight = new T.Mesh(kg, new T.MeshStandardMaterial({ color: 0x15110d, metalness: 0.5, roughness: 0.4 }));
      const holder = new T.Group();
      plate.position.set(0, -0.25, 0.86); knight.position.set(0, -0.25, 0.875); knight.scale.setScalar(0.5);
      holder.add(plate, knight); holder.rotation.y = ry; g.add(holder);
    });
    return g;
  }

  function softShadow(T) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const x = c.getContext("2d"), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    const m = new T.Mesh(new T.PlaneGeometry(4.2, 4.2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = -0.56; return m;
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
    camera.position.set(0, 2.2, 9.6);
    camera.lookAt(0, 1.45, 0);
    const key = new T.DirectionalLight(0xffffff, 0.9); key.position.set(3, 6, 5); scene.add(key);
    const root = new T.Group(); scene.add(root);
    root.add(softShadow(T));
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

  function realize(slot, tier, key, spin) {
    let i = insts.get(key);
    if (!i) {
      const canvas = document.createElement("canvas");
      canvas.className = "cup3d-canvas";
      i = { key, canvas, ctx: canvas.getContext("2d"), tier, spin, ry: 0.5 + insts.size * 0.9, vel: 0, drag: null, idleAt: 0 };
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
    i.tier = tier; i.spin = spin; i.slot = slot;
    if (i.canvas.parentNode !== slot) slot.replaceChildren(i.canvas);
    slot.classList.add("ready");
    drawInst(i);              // первый кадр сразу, без «мигания»
    kick();
  }

  function flush() {
    wanted.forEach((w, key) => { if (w.slot.isConnected) realize(w.slot, w.tier, key, w.spin); });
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
    slot.innerHTML = window.cupSvg(slot.dataset.tier || "gold", 70);
  }

  window.Cup3D = {
    /* Находит все .cup3d-slot внутри root и ставит в них 3D-кубки. Нет слотов — освобождаем WebGL. */
    mount(root) {
      if (!root) return;
      if (failed) { root.querySelectorAll(".cup3d-slot").forEach(fallback); return; }
      const slots = Array.from(root.querySelectorAll(".cup3d-slot"));
      if (!slots.length) { disposeAll(); return; }
      const keys = new Set();
      slots.forEach((slot, n) => {
        const key = slot.dataset.key || ("s" + n); keys.add(key);
        const tier = TIERS[slot.dataset.tier] ? slot.dataset.tier : "gold";
        const spin = slot.dataset.spin !== "0";
        if (S && !S.dead) realize(slot, tier, key, spin); else wanted.set(key, { slot, tier, spin });
      });
      insts.forEach((_, k) => { if (!keys.has(k)) insts.delete(k); });
      if (S && !S.dead) return;
      loadThree().then(() => {
        try { if (!S || S.dead) initScene(); } catch (e) { failed = true; document.querySelectorAll(".cup3d-slot").forEach(fallback); return; }
        flush();
      }).catch(() => { failed = true; document.querySelectorAll(".cup3d-slot").forEach(fallback); });
    },
    dispose: disposeAll,
  };
})();
