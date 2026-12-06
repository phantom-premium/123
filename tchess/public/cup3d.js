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
  let V = null;           // единственный вьюер, переживает перерисовку страницы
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

  function create(tier) {
    const T = window.THREE;
    const wrap = document.createElement("div");
    wrap.className = "cup3d";
    const canvas = document.createElement("canvas");
    wrap.appendChild(canvas);
    const hint = document.createElement("div");
    hint.className = "cup3d-hint"; hint.textContent = "Крутите кубок";
    wrap.appendChild(hint);

    const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);

    const scene = new T.Scene();
    scene.environment = envTexture(T, renderer);
    const camera = new T.PerspectiveCamera(30, 1, 0.1, 50);
    camera.position.set(0, 2.2, 9.6);
    camera.lookAt(0, 1.45, 0);
    const key = new T.DirectionalLight(0xffffff, 0.9); key.position.set(3, 6, 5); scene.add(key);

    const root = new T.Group(); scene.add(root);
    const state = { wrap, canvas, renderer, scene, camera, root, tier: null, raf: 0, ry: 0.5, vel: 0, drag: null, idleAt: 0, hinted: true, dead: false, T };
    state.setTier = (tr) => {
      if (state.model) { root.remove(state.model); state.model.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
      state.model = build(T, tr); root.add(state.model);
      root.add(state.shadow || (state.shadow = softShadow(T)));
      state.tier = tr;
    };
    state.setTier(tier);

    // Размер по контейнеру (CSS задаёт ширину/высоту обёртки)
    state.resize = () => {
      const w = wrap.clientWidth || 240, h = wrap.clientHeight || 270;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    if (window.ResizeObserver) { state.ro = new ResizeObserver(state.resize); state.ro.observe(wrap); }

    // Вращение пальцем: по горизонтали крутим кубок, вертикальная прокрутка страницы остаётся
    canvas.addEventListener("pointerdown", (e) => {
      state.drag = { id: e.pointerId, x: e.clientX }; state.vel = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      if (state.hinted) { state.hinted = false; hint.classList.add("gone"); }
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!state.drag || e.pointerId !== state.drag.id) return;
      const dx = e.clientX - state.drag.x; state.drag.x = e.clientX;
      state.ry += dx * 0.011; state.vel = dx * 0.011;
      if (e.cancelable) e.preventDefault();
    });
    const end = (e) => { if (state.drag && e.pointerId === state.drag.id) { state.drag = null; state.idleAt = performance.now(); } };
    canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);

    let last = performance.now();
    const frame = (now) => {
      if (state.dead) return;
      state.raf = 0;
      if (!wrap.isConnected || document.hidden) return; // пауза: кубка нет в странице / вкладка скрыта
      if (wrap.offsetParent === null) { state.raf = requestAnimationFrame(frame); return; } // раздел скрыт — не рисуем
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!state.drag) {
        if (Math.abs(state.vel) > 0.0004) { state.ry += state.vel; state.vel *= Math.pow(0.04, dt); }
        else if (now - state.idleAt > 1800) state.ry += dt * 0.45;
      }
      root.rotation.y = state.ry;
      renderer.render(scene, camera);
      state.raf = requestAnimationFrame(frame);
    };
    state.start = () => { if (!state.raf && !state.dead) { last = performance.now(); state.resize(); state.raf = requestAnimationFrame(frame); } };
    state.dispose = () => {
      state.dead = true; cancelAnimationFrame(state.raf);
      if (state.ro) state.ro.disconnect();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); });
      renderer.dispose(); try { renderer.forceContextLoss(); } catch (_) {}
      wrap.remove();
    };
    document.addEventListener("visibilitychange", () => { if (!document.hidden && !state.dead) state.start(); });
    return state;
  }

  function place(slot) {
    if (!V || !slot || !slot.isConnected) return;
    if (V.wrap.parentNode !== slot) slot.replaceChildren(V.wrap);
    slot.classList.add("ready");
    V.start();
  }

  window.Cup3D = {
    attach(slot, tier) {
      if (!slot || failed) return;
      tier = TIERS[tier] ? tier : "gold";
      if (V && !V.dead) {
        if (V.tier !== tier) V.setTier(tier);
        place(slot); return;
      }
      loadThree().then(() => {
        const live = slot.isConnected ? slot : (document.querySelector(".cup3d-slot") || slot);
        if (!live.isConnected) return;
        if (!V || V.dead) {
          try { V = create(tier); } catch (e) { failed = true; return; }
        }
        if (V.tier !== tier) V.setTier(tier);
        place(live);
      }).catch(() => { failed = true; }); // останется SVG-кубок
    },
    dispose() { if (V) { V.dispose(); V = null; } },
  };
})();
