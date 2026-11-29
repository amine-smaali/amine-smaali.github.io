/* Lightweight 3D scroll scene.
   Three.js draws one small stack of four boxes (database, API, interface, cap).
   GSAP ScrollTrigger turns scroll progress into the pose. Lenis smooths wheel scrolling.
   Only runs when class "fx" is on <html> (WebGL, no reduced motion, no data saver).
   If anything fails, the page falls back to the normal layout and the SVG illustration. */
(function () {
  const root = document.documentElement;
  if (!root.classList.contains("fx")) return;

  const fail = (e) => {
    console.warn("3D scene disabled:", e);
    root.classList.replace("fx", "no3d"); root.classList.remove("gl-on");
    if (typeof initTaglineIO === "function") initTaglineIO();
    if (window.ScrollTrigger) ScrollTrigger.refresh();
  };

  /* Smooth scrolling (mouse and trackpad only) */
  let lenis = null;
  if (window.Lenis && window.gsap && window.ScrollTrigger && matchMedia("(pointer: fine)").matches) {
    lenis = new Lenis({ lerp: 0.1 });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    document.addEventListener("click", (e) => {
      const a = e.target.closest('a[href^="#"]'); if (!a) return;
      const id = a.getAttribute("href"); if (id.length < 2) return;
      const t = document.querySelector(id); if (!t) return;
      e.preventDefault(); lenis.scrollTo(t, { offset: -80 });
    });
  }

  /* Load Three.js only when the browser is idle, so the first paint stays fast */
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 200));
  idle(async () => {
    try {
      if (!window.gsap || !window.ScrollTrigger) throw new Error("GSAP missing");
      const THREE = await import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js");
      start(THREE);
    } catch (e) { fail(e); }
  }, { timeout: 1500 });

  function start(THREE) {
    const lite = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 || matchMedia("(pointer: coarse)").matches;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

    const canvas = document.createElement("canvas");
    canvas.id = "gl"; canvas.setAttribute("aria-hidden", "true"); document.body.prepend(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !lite, powerPreference: "low-power" });
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const sun = new THREE.DirectionalLight(0xffffff, 0.55); sun.position.set(-300, 600, 400); scene.add(sun);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000); cam.position.z = 1000;

    /* Geometry and materials are shared by both stacks: 4 boxes + 4 outlines each */
    const SPEC = [{ s: 200, h: 44, c: 0xF5F0E8 }, { s: 170, h: 36, c: 0xC07B3A }, { s: 140, h: 28, c: 0xF5F0E8 }, { s: 64, h: 56, c: 0x5A6C94 }];
    const geos = SPEC.map((l) => new THREE.BoxGeometry(l.s, l.h, l.s));
    const edges = geos.map((g) => new THREE.EdgesGeometry(g));
    const mats = SPEC.map((l) => new THREE.MeshLambertMaterial({ color: l.c }));
    const ink = new THREE.LineBasicMaterial({ color: 0x1C1813 });
    function makeStack() {
      const tilt = new THREE.Group(), spin = new THREE.Group(); tilt.rotation.x = 0.615; tilt.add(spin);
      const layers = geos.map((g, i) => { const m = new THREE.Mesh(g, mats[i]); m.add(new THREE.LineSegments(edges[i], ink)); spin.add(m); return m; });
      scene.add(tilt); return { tilt, spin, layers, lift: [0, 0, 0, 0] };
    }
    const main = makeStack(), end = makeStack();

    function pose(st, a, scale, explode, spinAngle, stage) {
      st.tilt.position.set(a.x, a.y, 0); st.tilt.scale.setScalar(scale);
      st.spin.rotation.y = Math.PI / 4 + spinAngle + ptr.x * 0.35;
      const gap = 6 + 58 * explode; let cur = 0; const ys = [];
      SPEC.forEach((l) => { cur += l.h / 2; ys.push(cur); cur += l.h / 2 + gap; });
      const total = cur - gap;
      st.layers.forEach((m, i) => {
        const on = stage === 0 ? i === 0 : stage === 1 ? i === 1 : stage === 2 ? i >= 2 : false;
        st.lift[i] = lerp(st.lift[i], on ? 16 * explode : 0, 0.15);
        m.position.y = ys[i] - total / 2 + st.lift[i];
      });
    }

    /* Size and anchors: the 3D object follows empty boxes in the page layout */
    let W = 0, H = 0, dirty = true;
    const ptr = { x: 0, y: 0 };
    function resize() {
      const w = innerWidth, h = innerHeight;
      if (lite && W && w === W && Math.abs(h - H) < 150) return; // ignore mobile address bar changes
      W = w; H = h;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lite ? 1 : 1.5));
      renderer.setSize(W, H, false);
      cam.left = -W / 2; cam.right = W / 2; cam.top = H / 2; cam.bottom = -H / 2; cam.updateProjectionMatrix();
      dirty = true;
    }
    resize();
    let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(resize, 120); });
    const el = { hero: document.getElementById("hero-3d"), story: document.getElementById("story-3d"), end: document.getElementById("contact-3d") };
    function anchor(node) {
      const r = node.getBoundingClientRect();
      return { x: r.left + r.width / 2 - W / 2, y: H / 2 - (r.top + r.height / 2), s: Math.min(r.width, r.height) / 440, on: r.bottom > -100 && r.top < H + 100 };
    }
    if (!lite) addEventListener("pointermove", (e) => { ptr.x = e.clientX / W - 0.5; ptr.y = e.clientY / H - 0.5; dirty = true; }, { passive: true });

    /* Scroll state, written by ScrollTrigger */
    const S = { blend: 0, explode: 0, spin: 0, stage: -1, end: 0, k: -1 };
    const words = [...document.querySelectorAll("#tagline-text .w")];
    const items = [...document.querySelectorAll("#stages li")];

    gsap.registerPlugin(ScrollTrigger);
    ScrollTrigger.create({ trigger: "#story", start: "top bottom", end: "top top", scrub: true, onUpdate: (s) => { S.blend = smooth(0, 1, s.progress); dirty = true; } });
    ScrollTrigger.create({
      trigger: "#story", start: "top top", end: "bottom bottom", scrub: true,
      onUpdate: (s) => {
        const p = s.progress;
        S.explode = smooth(0.06, 0.32, p); S.spin = p * Math.PI * 0.9;
        const stage = p < 0.34 ? -1 : p < 0.56 ? 0 : p < 0.78 ? 1 : 2;
        if (stage !== S.stage) { S.stage = stage; items.forEach((li, i) => li.classList.toggle("on", i === stage)); }
        const k = Math.floor(clamp(p / 0.55, 0, 1) * words.length + 0.001);
        if (k !== S.k) { S.k = k; words.forEach((w, i) => w.classList.toggle("on", i < k)); }
        dirty = true;
      },
    });
    ScrollTrigger.create({ trigger: "#contact", start: "top 85%", end: "top 25%", scrub: true, onUpdate: (s) => { S.end = s.progress; dirty = true; } });

    /* One render loop. Skips work when nothing is on screen. Lite devices only draw while scrolling. */
    let wasVisible = true;
    gsap.ticker.add((time) => {
      const a = anchor(el.hero), b = anchor(el.story), c = anchor(el.end);
      const mainOn = S.blend < 1 ? true : b.on, endOn = c.on && S.end > 0;
      main.tilt.visible = mainOn; end.tilt.visible = endOn;
      const visible = mainOn || endOn;
      if (!visible && !wasVisible) return;
      if (!dirty && (lite || !visible)) return;
      const float = lite ? 0 : Math.sin(time * 0.9) * 6;
      const p = { x: lerp(a.x, b.x, S.blend), y: lerp(a.y, b.y, S.blend) + float };
      pose(main, p, lerp(a.s, b.s, S.blend), S.explode, S.spin, S.stage);
      pose(end, { x: c.x, y: c.y + float }, c.s * (0.6 + 0.4 * S.end), 1 - S.end, S.end * Math.PI / 2, -1);
      renderer.render(scene, cam);
      wasVisible = visible; dirty = false;
    });

    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); root.classList.remove("gl-on"); });
    canvas.addEventListener("webglcontextrestored", () => { root.classList.add("gl-on"); dirty = true; });
    root.classList.add("gl-on");
    ScrollTrigger.refresh(); dirty = true;
  }
})();
