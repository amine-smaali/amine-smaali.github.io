/* Lightweight 3D scroll scene.
   Three.js draws one small stack of four boxes (database, API, interface, cap).
   GSAP ScrollTrigger turns scroll progress into the pose. Lenis smooths wheel scrolling.
   Only runs when class "fx" is on <html> (WebGL, no reduced motion, no data saver).
   If anything fails, the page falls back to the normal layout and the SVG illustration. */
(function () {
  const root = document.documentElement;
  if (!root.classList.contains("fx")) return;
  window.__scene3d = true;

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
    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const sun = new THREE.DirectionalLight(0xffffff, 0.5); sun.position.set(-300, 600, 400); scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffffff, 0.2); fill.position.set(400, 100, -200); scene.add(fill);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000); cam.position.z = 1000;

    /* Shapes: cylinder (database), hexagon (API), octagon (interface), gem (spark) and an orbiting ring.
       Geometry and materials are shared by both stacks, so the whole scene stays tiny. */
    const SPEC = [
      { h: 44, c: 0xF5A04A, g: new THREE.CylinderGeometry(100, 100, 44, 32) },
      { h: 36, c: 0x8FA8FF, g: new THREE.CylinderGeometry(90, 90, 36, 6) },
      { h: 28, c: 0xFFF3DF, g: new THREE.CylinderGeometry(76, 76, 28, 8) },
      { h: 76, c: 0xFF6F61, g: new THREE.IcosahedronGeometry(40, 0) },
    ];
    const edges = SPEC.map((l) => new THREE.EdgesGeometry(l.g, 15));
    const mats = SPEC.map((l, i) => new THREE.MeshLambertMaterial({ color: l.c, flatShading: i === 3 }));
    const ink = new THREE.LineBasicMaterial({ color: 0x1C1813 });
    const ringGeo = new THREE.TorusGeometry(135, 2.5, 6, 64), ringMat = new THREE.MeshBasicMaterial({ color: 0xEBB97C });
    const dotGeo = new THREE.SphereGeometry(11, 12, 8), dotMat = new THREE.MeshLambertMaterial({ color: 0x5FD0A5, emissive: 0x1F6B4F });
    function makeStack() {
      const tilt = new THREE.Group(), spin = new THREE.Group(); tilt.rotation.x = 0.615; tilt.add(spin);
      const layers = SPEC.map((l, i) => { const m = new THREE.Mesh(l.g, mats[i]); m.add(new THREE.LineSegments(edges[i], ink)); spin.add(m); return m; });
      const tiltOrb = new THREE.Group(), orb = new THREE.Group(); tiltOrb.rotation.z = 0.35; tiltOrb.add(orb); tilt.add(tiltOrb);
      const ring = new THREE.Mesh(ringGeo, ringMat); ring.rotation.x = Math.PI / 2;
      const dot = new THREE.Mesh(dotGeo, dotMat); dot.position.x = 135; orb.add(ring, dot);
      scene.add(tilt); return { tilt, spin, layers, orb, lift: [0, 0, 0, 0] };
    }
    const main = makeStack(), end = makeStack();

    function pose(st, a, scale, explode, spinAngle, stage, time) {
      st.tilt.position.set(a.x, a.y, 0); st.tilt.scale.setScalar(scale);
      st.spin.rotation.y = Math.PI / 4 + spinAngle + ptr.x * 0.35;
      st.orb.rotation.y = lite ? 1 : time * 1.2; st.layers[3].rotation.y = lite ? 0.6 : time * 0.9;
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
      pose(main, p, lerp(a.s, b.s, S.blend), S.explode, S.spin, S.stage, time);
      pose(end, { x: c.x, y: c.y + float }, c.s * (0.6 + 0.4 * S.end), 1 - S.end, S.end * Math.PI / 2, -1, time);
      renderer.render(scene, cam);
      wasVisible = visible; dirty = false;
    });

    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); root.classList.remove("gl-on"); });
    canvas.addEventListener("webglcontextrestored", () => { root.classList.add("gl-on"); dirty = true; });
    root.classList.add("gl-on");
    ScrollTrigger.refresh(); dirty = true;
  }
})();
