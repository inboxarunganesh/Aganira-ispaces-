/* eslint-disable */
// @ts-nocheck
/**
 * The landing experience: a 4BHK blueprint that draws itself, rises into a furnished 3D home as the page
 * scrolls, then tours four rooms. The guides G and S (the rigged models) run in, hop into the room,
 * follow the cursor, and present the furniture. Ported from the single-file prototype; everything is
 * driven by scroll progress so it plays forwards and backwards.
 */
import * as THREE from "three";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { createHosts } from "./hosts";

gsap.registerPlugin(ScrollTrigger);

/** Starts the scene inside the page's markup; returns a function that stops it and frees everything. */
export function startLanding(): () => void {
  let disposed = false;

  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cleanups = [];
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); cleanups.push(() => target.removeEventListener(type, fn, opts)); };

  /* =====================================================================
     Helpers
     ===================================================================== */
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const range = (v, a, b) => clamp((v - a) / (b - a));
  const smooth = (t) => t * t * (3 - 2 * t);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  const dampAngle = (a, b, k, dt) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * (1 - Math.exp(-k * dt)); };
  const backOut = gsap.parseEase("back.out(1.7)");
  const COL = { olive: 0x5b6b2f, gold: 0xc9a24a, paper: 0xf7f4ec, ink: 0x2a2a26, blue: 0x1f4e79 };

  /* =====================================================================
     Renderer, scenes and cameras
     ===================================================================== */
  const canvas = document.getElementById("scene");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COL.paper);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);

  const view = { w: 1, h: 1, phone: false, wide: true };

  /* Lights for the house */
  const amb = new THREE.AmbientLight(0xffffff, 1);
  const hemi = new THREE.HemisphereLight(0xfff4e2, 0x6f6450, 0);
  const sun = new THREE.DirectionalLight(0xfff0d8, 0);
  sun.position.set(18, 22, 20);
  sun.target.position.set(8, 0, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 12, bottom: -12, near: 1, far: 70 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(amb, hemi, sun, sun.target);

  /* =====================================================================
     The plan: a 16 m x 12 m 4BHK
     ===================================================================== */
  const WALL_H = 2.7;
  const EXT = 0.24;
  const INT = 0.12;
  const ROOMS = [
    { id: "living", name: "LIVING", r: [0, 6, 7, 12] },
    { id: "dining", name: "DINING", r: [7, 6, 11, 12] },
    { id: "kitchen", name: "KITCHEN", r: [11, 6, 16, 10] },
    { id: "master", name: "MASTER BED", r: [0, 0, 6, 6] },
    { id: "bed2", name: "BED 2", r: [6, 0, 10, 4] },
    { id: "bed3", name: "BED 3", r: [10, 0, 13, 4] },
    { id: "bed4", name: "BED 4", r: [13, 0, 16, 4] },
    { id: "pooja", name: "POOJA", r: [11, 10, 13, 12] },
    { id: "balcony", name: "BALCONY", r: [13, 10, 16, 12] },
  ];
  // Walls: a → b, thickness, and openings measured from a (c = centre, w = width).
  const WALLS = [
    { a: [0, 0], b: [16, 0], t: EXT, o: [{ k: "window", c: 3, w: 1.8 }, { k: "window", c: 8, w: 1.2 }, { k: "window", c: 11.5, w: 1 }, { k: "window", c: 14.5, w: 1 }] },
    { a: [16, 0], b: [16, 12], t: EXT, o: [{ k: "window", c: 2, w: 1 }, { k: "window", c: 8, w: 1.6 }] },
    { a: [0, 12], b: [16, 12], t: EXT, o: [{ k: "window", c: 3.5, w: 2.4 }, { k: "window", c: 9, w: 1.6 }, { k: "window", c: 14.5, w: 2.2 }] },
    { a: [0, 0], b: [0, 12], t: EXT, o: [{ k: "window", c: 3, w: 1.6 }, { k: "door", c: 11.05, w: 1.1, hinge: 1, side: 1 }], feature: [6, 12] },
    { a: [6, 0], b: [6, 6], t: INT, o: [{ k: "door", c: 5.1, w: 0.9, hinge: 1, side: -1 }] },
    { a: [6, 4], b: [16, 4], t: INT, o: [{ k: "door", c: 2, w: 0.9, hinge: 0, side: -1 }, { k: "door", c: 5.5, w: 0.9, hinge: 0, side: -1 }, { k: "door", c: 8.5, w: 0.9, hinge: 0, side: -1 }] },
    { a: [10, 0], b: [10, 4], t: INT, o: [] },
    { a: [13, 0], b: [13, 4], t: INT, o: [] },
    { a: [0, 6], b: [6, 6], t: INT, o: [] },
    { a: [11, 6], b: [16, 6], t: INT, o: [] },
    { a: [11, 6], b: [11, 10], t: INT, o: [{ k: "open", c: 1.9, w: 1.8 }] },
    { a: [11, 10], b: [16, 10], t: INT, o: [{ k: "door", c: 3.5, w: 0.9, hinge: 0, side: 1 }] },
    { a: [11, 10], b: [11, 12], t: INT, o: [{ k: "door", c: 1, w: 0.8, hinge: 0, side: -1 }] },
    { a: [13, 10], b: [13, 12], t: INT, o: [] },
  ];

  /* ---------- Blueprint lines (drawn like a pen) ---------- */
  const penSegs = []; // [x1, z1, x2, z2] in drawing order
  const addLine = (x1, z1, x2, z2) => {
    const L = Math.hypot(x2 - x1, z2 - z1);
    const n = Math.max(1, Math.ceil(L / 0.16));
    for (let i = 0; i < n; i++) penSegs.push([lerp(x1, x2, i / n), lerp(z1, z2, i / n), lerp(x1, x2, (i + 1) / n), lerp(z1, z2, (i + 1) / n)]);
  };
  const addArc = (cx, cz, r, a0, a1) => {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const t0 = lerp(a0, a1, i / n), t1 = lerp(a0, a1, (i + 1) / n);
      penSegs.push([cx + Math.cos(t0) * r, cz + Math.sin(t0) * r, cx + Math.cos(t1) * r, cz + Math.sin(t1) * r]);
    }
  };
  function wallFrame(w) {
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
    const L = Math.hypot(dx, dz);
    const u = [dx / L, dz / L];
    const n = [-u[1], u[0]];
    return { L, u, n, at: (s, off) => [w.a[0] + u[0] * s + n[0] * off, w.a[1] + u[1] * s + n[1] * off] };
  }
  function solidSpans(w, L) {
    const spans = [];
    let s = 0;
    const ops = [...w.o].sort((p, q) => p.c - q.c);
    for (const op of ops) {
      spans.push([s, op.c - op.w / 2]);
      s = op.c + op.w / 2;
    }
    spans.push([s, L]);
    return spans.filter(([a, b]) => b - a > 0.01);
  }
  const passes = [WALLS.filter((w) => w.t === EXT), WALLS.filter((w) => w.t === INT)];
  for (const list of passes) {
    for (const w of list) {
      const f = wallFrame(w);
      const ext = w.t / 2;
      for (const [s0, s1] of solidSpans(w, f.L)) {
        // Extend exterior faces past the corners so corners close neatly.
        const e0 = s0 === 0 ? -ext : 0, e1 = Math.abs(s1 - f.L) < 1e-6 ? ext : 0;
        for (const side of [-1, 1]) {
          const p = f.at(s0 + e0, side * ext), q = f.at(s1 + e1, side * ext);
          addLine(p[0], p[1], q[0], q[1]);
        }
        for (const s of [s0, s1]) {
          if ((s === 0 || Math.abs(s - f.L) < 1e-6) && w.t === INT) continue;
          const p = f.at(s, -ext), q = f.at(s, ext);
          addLine(p[0], p[1], q[0], q[1]);
        }
      }
    }
  }
  for (const w of WALLS) {
    const f = wallFrame(w);
    for (const op of w.o) {
      const s0 = op.c - op.w / 2, s1 = op.c + op.w / 2;
      if (op.k === "door") {
        // Leaf and quarter-circle swing.
        const hs = op.hinge ? s1 : s0;
        const hp = f.at(hs, 0);
        const dir = op.hinge ? -1 : 1;
        const ang0 = Math.atan2(f.u[1] * dir, f.u[0] * dir);
        const ang1 = Math.atan2(f.n[1] * op.side, f.n[0] * op.side);
        let d = ang1 - ang0;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        addArc(hp[0], hp[1], op.w, ang0, ang0 + d);
        const tip = [hp[0] + Math.cos(ang0 + d) * op.w, hp[1] + Math.sin(ang0 + d) * op.w];
        addLine(hp[0], hp[1], tip[0], tip[1]);
      } else if (op.k === "window") {
        for (const off of [-w.t / 5, w.t / 5]) {
          const p = f.at(s0, off), q = f.at(s1, off);
          addLine(p[0], p[1], q[0], q[1]);
        }
      }
    }
  }
  // Dimension lines with ticks.
  const dims = [];
  {
    const z = -1.1;
    addLine(0, z, 16, z);
    for (const x of [0, 6, 10, 13, 16]) addLine(x, z - 0.22, x, z + 0.22);
    dims.push([3, z - 0.42, "6000"], [8, z - 0.42, "4000"], [11.5, z - 0.42, "3000"], [14.5, z - 0.42, "3000"]);
    const x = -1.1;
    addLine(x, 0, x, 12);
    for (const zz of [0, 6, 12]) addLine(x - 0.22, zz, x + 0.22, zz);
    dims.push([x - 0.5, 3, "6000", true], [x - 0.5, 9, "6000", true]);
  }

  const penGeo = new THREE.BufferGeometry();
  {
    const arr = new Float32Array(penSegs.length * 6);
    penSegs.forEach((s, i) => arr.set([s[0], 0.03, s[1], s[2], 0.03, s[3]], i * 6));
    penGeo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  }
  const penMat = new THREE.LineBasicMaterial({ color: COL.blue, transparent: true, toneMapped: false });
  const pen = new THREE.LineSegments(penGeo, penMat);
  pen.renderOrder = 2;
  scene.add(pen);

  const grid = new THREE.GridHelper(60, 120, 0x9fb3c6, 0xc9d3dc);
  grid.position.set(8, 0.005, 6);
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  grid.material.toneMapped = false;
  scene.add(grid);

  const paper = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: COL.paper, toneMapped: false }));
  paper.rotation.x = -Math.PI / 2;
  paper.position.set(8, -0.01, 6);
  scene.add(paper);

  /* Labels lying on the plan */
  function textPlane(text, size, color = "#1F4E79", vertical = false) {
    const c = document.createElement("canvas");
    const g = c.getContext("2d");
    const font = `500 64px Inter, system-ui, sans-serif`;
    g.font = font;
    const spaced = text.split("").join(String.fromCharCode(8202));
    const wPx = Math.ceil(g.measureText(spaced).width) + 24;
    c.width = wPx;
    c.height = 96;
    g.font = font;
    g.fillStyle = color;
    g.textBaseline = "middle";
    g.fillText(spaced, 12, 50);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry((size * wPx) / 96, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    if (vertical) m.rotation.z = Math.PI / 2;
    return m;
  }
  const labels = new THREE.Group();
  for (const r of ROOMS) {
    const t = textPlane(r.name, r.id === "pooja" ? 0.28 : 0.36);
    t.position.set((r.r[0] + r.r[2]) / 2, 0.04, (r.r[1] + r.r[3]) / 2);
    labels.add(t);
  }
  for (const [x, z, s, v] of dims) {
    const t = textPlane(s, 0.3, "#1F4E79", v);
    t.position.set(x, 0.04, z);
    labels.add(t);
  }
  scene.add(labels);

  /* ---------- 3D walls ---------- */
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.92, transparent: true, opacity: 0 });
  const featureMat = new THREE.MeshStandardMaterial({ color: COL.olive, roughness: 0.85, transparent: true, opacity: 0 });
  const goldMat = new THREE.MeshStandardMaterial({ color: COL.gold, roughness: 0.35, metalness: 0.6, transparent: true, opacity: 0 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xbfd5e3, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0 });
  const fadeMats = [wallMat, featureMat, goldMat];
  const wallGroups = [];
  const box = (w, h, d, mat) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, h / 2, 0);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  const LIVING_C = [3.5, 9];
  for (const w of WALLS) {
    const f = wallFrame(w);
    const grp = new THREE.Group();
    grp.position.set(w.a[0], 0, w.a[1]);
    grp.rotation.y = -Math.atan2(f.u[1], f.u[0]);
    const piece = (s0, s1, y0, y1, mat) => {
      const m = box(s1 - s0, y1 - y0, w.t, mat);
      m.position.set((s0 + s1) / 2, y0, 0);
      grp.add(m);
      return m;
    };
    const extra = w.t === EXT ? w.t / 2 : 0;
    for (const [s0, s1] of solidSpans(w, f.L)) {
      const a = s0 === 0 ? s0 - extra : s0, b = Math.abs(s1 - f.L) < 1e-6 ? s1 + extra : s1;
      if (w.feature && s1 > w.feature[0] + 0.1) {
        // The living room's olive feature wall.
        const cut = Math.max(a, w.feature[0]);
        if (cut > a) piece(a, cut, 0, WALL_H, wallMat);
        piece(cut, b, 0, WALL_H, featureMat);
      } else piece(a, b, 0, WALL_H, wallMat);
      const sk = box(b - a, 0.09, w.t + 0.03, goldMat);
      sk.castShadow = false;
      sk.position.set((a + b) / 2, 0, 0);
      grp.add(sk);
    }
    for (const op of w.o) {
      const s0 = op.c - op.w / 2, s1 = op.c + op.w / 2;
      if (op.k === "window") {
        piece(s0, s1, 0, 0.9, wallMat);
        piece(s0, s1, 2.15, WALL_H, wallMat);
        const g = box(op.w, 1.25, 0.03, glassMat);
        g.castShadow = false;
        g.position.set(op.c, 0.9, 0);
        grp.add(g);
      } else piece(s0, s1, op.k === "open" ? 2.3 : 2.15, WALL_H, wallMat);
    }
    const mid = f.at(f.L / 2, 0);
    grp.userData = { delay: (Math.hypot(mid[0] - LIVING_C[0], mid[1] - LIVING_C[1]) / 15) * 0.16, cx: mid[0], cz: mid[1], cut: 0 };
    grp.scale.y = 0.001;
    scene.add(grp);
    wallGroups.push(grp);
  }

  /* ---------- Floors ---------- */
  function canvasTex(draw, size = 256, repeat = [1, 1]) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    draw(c.getContext("2d"), size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    t.anisotropy = 4;
    return t;
  }
  const oakTex = canvasTex((g, s) => {
    g.fillStyle = "#cfae80";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 8; i++) {
      const y = (i * s) / 8;
      g.fillStyle = `hsl(33, ${38 + (i % 3) * 4}%, ${64 + ((i * 7) % 5)}%)`;
      g.fillRect(0, y, s, s / 8 - 2);
      g.fillStyle = "rgba(120, 85, 45, 0.25)";
      g.fillRect(((i * 97) % s), y, 2, s / 8);
      g.fillStyle = "rgba(255,255,255,0.06)";
      for (let k = 0; k < 6; k++) g.fillRect(0, y + 4 + k * 4, s, 1);
    }
  }, 256, [1, 1]);
  const tileTex = canvasTex((g, s) => {
    g.fillStyle = "#e9e5dc";
    g.fillRect(0, 0, s, s);
    g.strokeStyle = "rgba(120,110,95,0.25)";
    g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      g.beginPath(); g.moveTo(0, (i * s) / 4); g.lineTo(s, (i * s) / 4); g.stroke();
      g.beginPath(); g.moveTo((i * s) / 4, 0); g.lineTo((i * s) / 4, s); g.stroke();
    }
  }, 256, [1, 1]);
  const floorMats = [];
  for (const r of ROOMS) {
    const [x0, z0, x1, z1] = r.r;
    const tile = ["kitchen", "pooja", "balcony"].includes(r.id);
    const tex = (tile ? tileTex : oakTex).clone();
    tex.needsUpdate = true;
    tex.repeat.set((x1 - x0) / (tile ? 2.4 : 3), (z1 - z0) / (tile ? 2.4 : 3));
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: tile ? 0.5 : 0.75, transparent: true, opacity: 0 });
    floorMats.push(m);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m);
    f.rotation.x = -Math.PI / 2;
    f.position.set((x0 + x1) / 2, 0.012, (z0 + z1) / 2);
    f.receiveShadow = true;
    scene.add(f);
  }
  { // passage
    const m = new THREE.MeshStandardMaterial({ map: oakTex, roughness: 0.75, transparent: true, opacity: 0 });
    floorMats.push(m);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(10, 2), m);
    f.rotation.x = -Math.PI / 2;
    f.position.set(11, 0.012, 5);
    f.receiveShadow = true;
    scene.add(f);
  }

  /* =====================================================================
     Furniture (rounded boxes and cylinders), rising in turn
     ===================================================================== */
  const M = (color, rough = 0.8, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const MAT = {
    fabric: M(0xd9cfbc, 0.95), fabricDark: M(0xbcae95, 0.95), olive: M(COL.olive, 0.8), oliveSoft: M(0x8a9660, 0.85),
    gold: M(COL.gold, 0.35, 0.65), oak: M(0xc69c68, 0.6), walnut: M(0x6b4a33, 0.55), white: M(0xf6f2ea, 0.5),
    quartz: M(0xf3f1ec, 0.25), black: M(0x24241f, 0.4), rug: M(0xe7dfcf, 1), terracotta: M(0xb8693f, 0.85),
    leaf: M(0x5f7a3a, 0.8), leafLight: M(0x7d9548, 0.8), linen: M(0xf1ece0, 0.95), glow: new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffd88f, emissiveIntensity: 2 }),
    sage: M(0x9aa77c, 0.6), steel: M(0xb9bcbd, 0.3, 0.7), screen: M(0x15181c, 0.2),
  };
  function rbox(w, h, d, r, mat) {
    r = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
    const s = new THREE.Shape();
    const x = -w / 2 + r, y = -h / 2 + r, ww = w - 2 * r, hh = h - 2 * r;
    s.moveTo(x, y - r);
    s.lineTo(x + ww, y - r);
    s.quadraticCurveTo(x + ww + r, y - r, x + ww + r, y);
    s.lineTo(x + ww + r, y + hh);
    s.quadraticCurveTo(x + ww + r, y + hh + r, x + ww, y + hh + r);
    s.lineTo(x, y + hh + r);
    s.quadraticCurveTo(x - r, y + hh + r, x - r, y + hh);
    s.lineTo(x - r, y);
    s.quadraticCurveTo(x - r, y - r, x, y - r);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * r), bevelEnabled: true, bevelThickness: r, bevelSize: 0, bevelSegments: 3, curveSegments: 4 });
    g.center();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
  function cyl(rt, rb, h, mat, seg = 18) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
  const at = (m, x, y, z, ry = 0) => { m.position.set(x, y, z); m.rotation.y = ry; return m; };

  const pieces = []; // { group, h }
  const items = []; // selectable
  function piece(group, h) {
    group.userData.h = h;
    group.visible = false;
    scene.add(group);
    pieces.push(group);
    return group;
  }

  function plant(x, z, s = 1) {
    const g = new THREE.Group();
    g.add(at(cyl(0.18 * s, 0.14 * s, 0.38 * s, MAT.terracotta), 0, 0.19 * s, 0));
    const leaves = [[0, 0.7, 0, 0.26], [0.14, 0.86, 0.06, 0.2], [-0.13, 0.82, -0.05, 0.21], [0.03, 1.0, -0.08, 0.17], [-0.06, 0.6, 0.12, 0.17]];
    for (const [lx, ly, lz, r] of leaves) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 1), lx > 0 ? MAT.leaf : MAT.leafLight);
      m.position.set(lx * s, ly * s, lz * s);
      m.castShadow = true;
      g.add(m);
    }
    g.position.set(x, 0, z);
    return piece(g, 1.1 * s);
  }
  const pendantLights = [];
  function pendant(x, z, y = 2.05) {
    const g = new THREE.Group();
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, WALL_H - y, 6), MAT.black);
    cord.position.y = y + (WALL_H - y) / 2;
    g.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.26, 24, 1, true), MAT.gold);
    shade.material = MAT.gold.clone();
    shade.material.side = THREE.DoubleSide;
    shade.position.y = y;
    g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), MAT.glow);
    bulb.position.y = y - 0.1;
    g.add(bulb);
    g.position.set(x, 0, z);
    piece(g, 0.4);
    return g;
  }
  /* Living */
  const item = (id, name, group, stop, c, r, G, S) => {
    const it = { id, name, group, stop, c, r, lines: { G, S } };
    items.push(it);
    return it;
  };
  piece(at(rbox(4.2, 0.02, 3.0, 0.01, MAT.rug), 3.1, 0.01, 9.0), 0.05);
  {
    const g = new THREE.Group();
    g.add(at(rbox(0.42, 0.46, 2.6, 0.04, MAT.walnut), 0.38, 0.32, 9.0));
    for (const z of [8.35, 9.0, 9.65]) g.add(at(rbox(0.02, 0.3, 0.58, 0.01, MAT.gold), 0.6, 0.32, z));
    g.add(at(rbox(0.05, 0.86, 1.56, 0.02, MAT.screen), 0.17, 1.55, 9.0));
    g.add(at(rbox(0.25, 0.04, 1.5, 0.01, MAT.oak), 0.28, 2.15, 9.0));
    piece(g, 2.3);
    item("tv", "TV wall", g, 0, [0.4, 1.1, 9.0], 1.2,
      "The TV sits on the olive wall, about 2.5 metres from the sofa. That's the sweet spot for a 55-inch screen.",
      "We kept it off the window wall, so the afternoon sun never glares on the screen.");
  }
  {
    const g = new THREE.Group();
    g.add(at(rbox(0.95, 0.42, 3.9, 0.08, MAT.fabric), 5.05, 0.21, 9.05));
    g.add(at(rbox(0.26, 0.5, 3.9, 0.09, MAT.fabric), 5.42, 0.62, 9.05));
    g.add(at(rbox(2.0, 0.42, 0.95, 0.08, MAT.fabric), 3.6, 0.21, 10.53));
    g.add(at(rbox(2.0, 0.5, 0.26, 0.09, MAT.fabric), 3.6, 0.62, 10.9));
    g.add(at(rbox(0.95, 0.36, 0.22, 0.08, MAT.fabricDark), 5.05, 0.48, 7.0));
    g.add(at(rbox(0.22, 0.36, 0.95, 0.08, MAT.fabricDark), 2.5, 0.48, 10.53));
    for (const [z, mat] of [[7.6, MAT.olive], [8.5, MAT.linen], [9.4, MAT.oliveSoft]]) g.add(at(rbox(0.16, 0.42, 0.42, 0.07, mat), 5.22, 0.6, z, 0.2));
    for (const [x, mat] of [[3.1, MAT.gold], [4.0, MAT.olive]]) g.add(at(rbox(0.42, 0.42, 0.16, 0.07, mat), x, 0.6, 10.7));
    piece(g, 0.9);
    item("sofa", "L-shaped sofa", g, 0, [4.4, 0.5, 9.6], 1.6,
      "The sofa faces the TV and turns its back on dining, so one open room becomes two zones without a wall.",
      "Seven seats, and the corner one is the best: TV straight ahead, the window light from the side.");
  }
  {
    const g = new THREE.Group();
    g.add(at(cyl(0.55, 0.55, 0.05, MAT.oak, 32), 2.9, 0.42, 9.0));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = cyl(0.018, 0.018, 0.42, MAT.gold, 8);
      leg.position.set(2.9 + Math.cos(a) * 0.38, 0.21, 9.0 + Math.sin(a) * 0.38);
      g.add(leg);
    }
    g.add(at(cyl(0.09, 0.07, 0.16, MAT.terracotta, 14), 2.75, 0.52, 8.9));
    g.add(at(rbox(0.3, 0.05, 0.22, 0.01, MAT.olive), 3.1, 0.47, 9.1, 0.3));
    piece(g, 0.6);
    item("coffee", "Coffee table", g, 0, [2.9, 0.4, 9.0], 0.6,
      "A round coffee table in a busy family room: no corners at little-knee height.",
      "We keep about 450 millimetres between sofa and table, close enough to reach your chai.");
  }
  plant(0.55, 6.6, 1.1);
  plant(6.4, 11.4, 1.25);
  pendant(2.9, 9.0, 2.0);
  {
    // Structural columns between living and dining, clad in marble with a brass band.
    const g = new THREE.Group();
    for (const z of [6.32, 11.68]) {
      g.add(at(rbox(0.36, WALL_H, 0.36, 0.02, MAT.quartz), 7.0, WALL_H / 2, z));
      g.add(at(rbox(0.4, 0.06, 0.4, 0.01, MAT.gold), 7.0, 0.95, z));
    }
    piece(g, WALL_H);
    item("pillar", "Marble-clad pillars", g, 0, [7.0, 1.3, 11.68], 0.4,
      "That's a structural column. We wrapped it in marble, so it reads as a feature, not an obstacle.",
      "And the pair of them quietly marks where living ends and dining begins.");
  }

  /* Dining */
  {
    const g = new THREE.Group();
    g.add(at(rbox(2.0, 0.06, 1.0, 0.025, MAT.oak), 9, 0.75, 9.2));
    for (const [x, z] of [[8.15, 8.82], [9.85, 8.82], [8.15, 9.58], [9.85, 9.58]]) g.add(at(rbox(0.07, 0.72, 0.07, 0.02, MAT.walnut), x, 0.36, z));
    const chair = (x, z, ry) => {
      const c = new THREE.Group();
      c.add(at(rbox(0.46, 0.08, 0.46, 0.03, MAT.olive), 0, 0.46, 0));
      c.add(at(rbox(0.44, 0.48, 0.07, 0.03, MAT.olive), 0, 0.74, -0.2));
      for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) c.add(at(rbox(0.04, 0.44, 0.04, 0.015, MAT.walnut), lx, 0.22, lz));
      c.position.set(x, 0, z);
      c.rotation.y = ry;
      g.add(c);
    };
    for (const x of [8.35, 9, 9.65]) {
      chair(x, 8.35, 0);
      chair(x, 10.05, Math.PI);
    }
    g.add(at(cyl(0.08, 0.06, 0.24, MAT.white, 14), 9, 0.9, 9.2));
    piece(g, 1.0);
    item("dining", "Dining table", g, 0, [9, 0.6, 9.2], 1.3,
      "Six seats right next to the kitchen, so hot food travels three steps, not thirty.",
      "The pendants hang about 750 millimetres above the top: warm light, and you can still see across the table.");
  }
  pendant(8.6, 9.2, 1.75);
  pendant(9.4, 9.2, 1.75);

  /* Kitchen */
  {
    const g = new THREE.Group();
    g.add(at(rbox(0.6, 0.86, 3.4, 0.02, MAT.sage), 15.58, 0.43, 7.95));
    g.add(at(rbox(0.64, 0.04, 3.44, 0.01, MAT.quartz), 15.56, 0.88, 7.95));
    g.add(at(rbox(3.0, 0.86, 0.6, 0.02, MAT.sage), 13.2, 0.43, 6.4));
    g.add(at(rbox(3.04, 0.04, 0.64, 0.01, MAT.quartz), 13.2, 0.88, 6.42));
    for (let i = 0; i < 6; i++) g.add(at(rbox(0.02, 0.02, 0.28, 0.008, MAT.gold), 15.27, 0.72, 6.6 + i * 0.55));
    for (let i = 0; i < 5; i++) g.add(at(rbox(0.28, 0.02, 0.02, 0.008, MAT.gold), 11.95 + i * 0.6, 0.72, 6.71));
    g.add(at(rbox(0.3, 0.02, 0.5, 0.01, MAT.steel), 15.5, 0.91, 7.0));
    piece(g, 1.0);
    item("base", "Base cabinets", g, 1, [15.3, 0.6, 7.6], 0.8,
      "Sage base cabinets with deep drawers instead of shelves, so nothing hides at the back.",
      "The quartz top doesn't stain. Turmeric is welcome here.");
  }
  {
    const g = new THREE.Group();
    g.add(at(rbox(0.36, 0.7, 2.6, 0.02, MAT.white), 15.7, 1.85, 7.55));
    for (let i = 0; i < 4; i++) g.add(at(rbox(0.02, 0.02, 0.24, 0.008, MAT.gold), 15.5, 1.55, 6.55 + i * 0.66));
    piece(g, 2.3);
    item("upper", "Wall cabinets", g, 1, [15.6, 1.85, 7.55], 0.7,
      "Wall cabinets at an easy reach, with LED strips underneath to light the counter, not your eyes.",
      "Light shutters up high keep the kitchen feeling open.");
  }
  {
    const g = new THREE.Group();
    g.add(at(rbox(0.62, 2.3, 0.62, 0.02, MAT.sage), 15.57, 1.15, 9.55));
    g.add(at(rbox(0.02, 0.5, 0.02, 0.008, MAT.gold), 15.25, 1.2, 9.35));
    piece(g, 2.3);
    item("pantry", "Tall pantry", g, 1, [15.5, 1.1, 9.5], 0.5,
      "A tall pantry by the door: groceries go in without crossing the kitchen.",
      "Pull-out baskets inside, so the rice tins at the back are as easy to reach as the front.");
  }
  {
    const g = new THREE.Group();
    g.add(at(rbox(2.0, 0.86, 0.9, 0.03, MAT.olive), 13.1, 0.43, 8.1));
    g.add(at(rbox(2.2, 0.05, 1.0, 0.015, MAT.quartz), 13.1, 0.885, 8.1));
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Group();
      s.add(at(cyl(0.17, 0.17, 0.05, MAT.oak, 18), 0, 0.68, 0));
      s.add(at(cyl(0.02, 0.02, 0.66, MAT.gold, 8), 0, 0.33, 0));
      s.position.set(12.5 + i * 0.6, 0, 8.85);
      g.add(s);
    }
    g.add(at(cyl(0.12, 0.1, 0.1, MAT.terracotta, 14), 12.6, 0.96, 8.0));
    piece(g, 1.0);
    item("island", "Kitchen island", g, 1, [13.1, 0.6, 8.2], 1.1,
      "The island faces the living room, so whoever cooks is part of the conversation.",
      "Three stools: breakfast in the morning, homework while dinner's on.");
  }
  pendant(12.6, 8.1, 1.95);
  pendant(13.6, 8.1, 1.95);
  plant(11.5, 9.5, 0.8);

  /* Master bedroom */
  {
    const g = new THREE.Group();
    g.add(at(rbox(2.3, 1.15, 0.14, 0.06, MAT.olive), 2.6, 0.62, 0.2));
    g.add(at(rbox(1.95, 0.32, 2.1, 0.04, MAT.walnut), 2.6, 0.16, 1.35));
    g.add(at(rbox(1.88, 0.22, 2.0, 0.08, MAT.white), 2.6, 0.42, 1.38));
    g.add(at(rbox(1.92, 0.06, 0.8, 0.03, MAT.gold), 2.6, 0.55, 2.0));
    for (const x of [2.1, 3.1]) g.add(at(rbox(0.7, 0.16, 0.38, 0.07, MAT.linen), x, 0.6, 0.55));
    g.add(at(rbox(2.4, 0.01, 1.6, 0.005, MAT.rug), 2.6, 0.005, 2.7));
    piece(g, 1.3);
    item("bed", "King bed", g, 2, [2.6, 0.5, 1.4], 1.3,
      "The bed sees the door without lining up with it: you know who's coming in, but you're not on display.",
      "Headboard on the solid wall, never under a window. That's the quietest sleep.");
  }
  {
    const g = new THREE.Group();
    for (const x of [1.2, 4.0]) {
      g.add(at(rbox(0.45, 0.48, 0.42, 0.03, MAT.oak), x, 0.24, 0.45));
      g.add(at(cyl(0.05, 0.08, 0.18, MAT.gold, 12), x, 0.57, 0.45));
      g.add(at(cyl(0.13, 0.17, 0.2, MAT.linen, 18), x, 0.76, 0.45));
    }
    piece(g, 1.0);
    item("lamps", "Bedside tables", g, 2, [4.0, 0.6, 0.45], 0.4,
      "A lamp on each side, on its own dimmer, so one of you can read while the other sleeps.",
      "Bedside tables at mattress height: your water glass is right where your hand falls.");
  }
  {
    const g = new THREE.Group();
    g.add(at(rbox(0.62, 2.0, 3.4, 0.02, MAT.oak), 5.55, 1.0, 2.0));
    g.add(at(rbox(0.62, 0.5, 3.4, 0.02, MAT.walnut), 5.55, 2.28, 2.0));
    for (const z of [0.85, 2.0, 3.15]) g.add(at(rbox(0.02, 1.86, 1.1, 0.01, MAT.oak), 5.23, 1.0, z));
    for (const z of [1.38, 2.53]) g.add(at(rbox(0.03, 0.9, 0.03, 0.01, MAT.gold), 5.2, 1.05, z));
    for (const z of [1.0, 2.0, 3.0]) g.add(at(rbox(0.02, 0.02, 0.4, 0.008, MAT.gold), 5.23, 2.3, z));
    piece(g, 2.6);
    item("wardrobe", "Sliding wardrobe", g, 2, [5.5, 1.2, 2.0], 1.2,
      "Sliding shutters, because hinged doors would hit the bed in a room this size.",
      "The loft above takes the suitcases, and lights inside come on as you slide it open.");
  }
  plant(0.5, 5.4, 0.9);

  /* Bedroom 2: bed, study desk, wardrobe */
  {
    const g = new THREE.Group();
    g.add(at(rbox(1.5, 0.9, 0.1, 0.04, MAT.oliveSoft), 8, 0.5, 0.15));
    g.add(at(rbox(1.4, 0.38, 2.0, 0.06, MAT.linen), 8, 0.2, 1.15));
    g.add(at(rbox(1.42, 0.05, 0.6, 0.02, MAT.gold), 8, 0.42, 1.75));
    piece(g, 1.0);
    item("bed2", "Queen bed", g, 3, [8, 0.4, 1.15], 1.0,
      "A queen bed against the back wall leaves a full wall free for the study desk.",
      "Soft olive headboard, linen bedding: calm enough for a teenager to actually sleep.");
  }
  {
    const g = new THREE.Group();
    g.add(at(rbox(0.6, 0.04, 1.2, 0.01, MAT.oak), 9.62, 0.74, 3.0));
    for (const z of [2.45, 3.55]) g.add(at(rbox(0.56, 0.72, 0.04, 0.01, MAT.walnut), 9.62, 0.36, z));
    g.add(at(rbox(0.45, 0.06, 0.45, 0.03, MAT.olive), 9.0, 0.46, 3.0));
    g.add(at(rbox(0.06, 0.45, 0.42, 0.03, MAT.olive), 8.78, 0.72, 3.0));
    g.add(at(cyl(0.02, 0.02, 0.45, MAT.gold, 8), 9.0, 0.23, 3.0));
    g.add(at(cyl(0.05, 0.07, 0.1, MAT.gold, 12), 9.75, 0.81, 2.6));
    g.add(at(cyl(0.1, 0.14, 0.16, MAT.linen, 16), 9.75, 0.97, 2.6));
    piece(g, 1.0);
    item("desk", "Study desk", g, 3, [9.5, 0.7, 3.0], 0.7,
      "The desk sits side-on to the window: daylight across the page, never in your eyes or behind you.",
      "A cable tray under the top, so the charger tangle disappears.");
  }
  {
    const g = new THREE.Group();
    g.add(at(rbox(0.56, 2.1, 1.3, 0.02, MAT.white), 6.36, 1.05, 3.1));
    g.add(at(rbox(0.02, 2.0, 0.02, 0.01, MAT.gold), 6.66, 1.05, 3.1));
    for (const z of [2.75, 3.45]) g.add(at(rbox(0.02, 0.5, 0.02, 0.008, MAT.gold), 6.66, 1.1, z));
    piece(g, 2.1);
    item("wardrobe2", "Hinged wardrobe", g, 3, [6.4, 1.1, 3.1], 0.7,
      "Hinged doors here: in a smaller room, a door swing needs less depth than a sliding track.",
      "Half hanging, half shelves, with a mirror inside the door.");
  }

  /* Other rooms, kept simple */
  for (const [x, z, w] of [[11.5, 1.3, 1.3], [14.5, 1.3, 1.3]]) {
    const g = new THREE.Group();
    g.add(at(rbox(w, 0.9, 0.1, 0.04, MAT.oliveSoft), x, 0.5, 0.15));
    g.add(at(rbox(w - 0.1, 0.38, 2.0, 0.06, MAT.linen), x, 0.2, 1.15));
    piece(g, 1.0);
  }
  {
    const g = new THREE.Group();
    g.add(at(rbox(1.2, 0.8, 0.45, 0.03, MAT.white), 12, 0.4, 11.65));
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 8, 24, Math.PI), MAT.gold);
    arch.position.set(12, 1.3, 11.7);
    g.add(arch);
    g.add(at(cyl(0.05, 0.07, 0.12, MAT.gold, 12), 12, 0.86, 11.6));
    piece(g, 1.8);
  }
  {
    const g = new THREE.Group();
    for (const x of [13.9, 15.1]) g.add(at(rbox(0.6, 0.45, 0.6, 0.1, MAT.oak), x, 0.23, 11.2));
    g.add(at(cyl(0.3, 0.3, 0.04, MAT.white, 20), 14.5, 0.48, 11.2));
    g.add(at(cyl(0.04, 0.04, 0.46, MAT.gold, 8), 14.5, 0.23, 11.2));
    piece(g, 0.6);
  }
  plant(15.6, 10.4, 1);
  plant(13.4, 11.6, 0.8);

  /* Warm pendant lights (a few point lights, no shadows) */
  for (const [x, z, y] of [[2.9, 9.0, 1.85], [9, 9.2, 1.6], [13.1, 8.1, 1.8]]) {
    const p = new THREE.PointLight(0xffc98a, 0, 6, 2);
    p.position.set(x, y, z);
    scene.add(p);
    pendantLights.push(p);
  }

  /* Soft gold outline for selectable pieces */
  for (const it of items) {
    it.outline = new THREE.MeshBasicMaterial({ color: COL.gold, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    it.glow = 0;
    const meshes = [];
    it.group.traverse((o) => o.isMesh && meshes.push(o));
    for (const m of meshes) {
      m.userData.item = it;
      const shell = new THREE.Mesh(m.geometry, it.outline);
      shell.scale.setScalar(1.06);
      shell.raycast = () => {};
      shell.castShadow = false;
      m.add(shell);
    }
    it.meshes = meshes;
  }
  const pickables = items.flatMap((it) => it.meshes);

  /* Floors you can ask about (click an empty patch of floor). */
  const FLOORS = [
    { id: "floor0", name: "Oak floor", stop: 0, c: [5.2, 0, 10.6], r: 0.4, lines: { G: "Engineered oak runs through living and dining, so the whole space reads as one room.", S: "The planks run toward the windows, which makes the room feel longer." } },
    { id: "floor1", name: "Kitchen tiles", stop: 1, c: [12.6, 0, 9.3], r: 0.4, lines: { G: "Large matte tiles in the kitchen: fewer grout lines to scrub, and not slippery when wet.", S: "The floor changes at the doorway, so the oak never meets a spill." } },
    { id: "floor2", name: "Bedroom floor", stop: 2, c: [3.6, 0, 3.8], r: 0.4, lines: { G: "Oak in the bedroom too: warm under bare feet first thing in the morning.", S: "And a rug at the bed, so your very first step is a soft one." } },
    { id: "floor3", name: "Bedroom floor", stop: 3, c: [7.6, 0, 3.0], r: 0.4, lines: { G: "Same oak as the rest of the house, so every room flows into the next.", S: "Easy to clean, and it never feels cold." } },
  ];

  /* ---------- Walkable floor: walls (except doorways) and furniture block the way ---------- */
  const NAV = { x0: -0.6, z0: -0.6, cell: 0.2, w: 0, h: 0, free: null };
  {
    NAV.w = Math.ceil((16 + 1.2) / NAV.cell);
    NAV.h = Math.ceil((12 + 1.2) / NAV.cell);
    const free = new Uint8Array(NAV.w * NAV.h).fill(1);
    const margin = 0.22; // half a body's width, so they don't brush the walls
    const cx = (i) => NAV.x0 + (i + 0.5) * NAV.cell;
    const cz = (j) => NAV.z0 + (j + 0.5) * NAV.cell;
    for (const w of WALLS) {
      const f = wallFrame(w);
      const gaps = w.o.filter((o) => o.k !== "window");
      for (let j = 0; j < NAV.h; j++)
        for (let i = 0; i < NAV.w; i++) {
          const px = cx(i) - w.a[0], pz = cz(j) - w.a[1];
          const along = px * f.u[0] + pz * f.u[1];
          const across = Math.abs(px * f.n[0] + pz * f.n[1]);
          if (along < -w.t / 2 - margin || along > f.L + w.t / 2 + margin || across > w.t / 2 + margin) continue;
          if (gaps.some((o) => Math.abs(along - o.c) < o.w / 2 - 0.12)) continue; // a doorway
          free[j * NAV.w + i] = 0;
        }
    }
    // Furniture footprints (not rugs, not pendants hanging from the ceiling).
    const box = new THREE.Box3();
    for (const g of pieces) {
      g.updateMatrixWorld(true);
      box.setFromObject(g);
      if (box.max.y < 0.12 || box.min.y > 1.2) continue;
      const i0 = Math.floor((box.min.x - 0.18 - NAV.x0) / NAV.cell), i1 = Math.floor((box.max.x + 0.18 - NAV.x0) / NAV.cell);
      const j0 = Math.floor((box.min.z - 0.18 - NAV.z0) / NAV.cell), j1 = Math.floor((box.max.z + 0.18 - NAV.z0) / NAV.cell);
      for (let j = Math.max(0, j0); j <= Math.min(NAV.h - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NAV.w - 1, i1); i++) free[j * NAV.w + i] = 0;
    }
    // Outside the house is off limits too.
    for (let j = 0; j < NAV.h; j++) for (let i = 0; i < NAV.w; i++) if (cx(i) < 0 || cx(i) > 16 || cz(j) < 0 || cz(j) > 12) free[j * NAV.w + i] = 0;
    NAV.free = free;
  }
  const navCell = (x, z) => [clamp(Math.floor((x - NAV.x0) / NAV.cell), 0, NAV.w - 1), clamp(Math.floor((z - NAV.z0) / NAV.cell), 0, NAV.h - 1)];
  const navFree = (i, j) => i >= 0 && j >= 0 && i < NAV.w && j < NAV.h && NAV.free[j * NAV.w + i] === 1;
  /** The nearest walkable cell to (i, j). */
  function navNearest(i, j) {
    if (navFree(i, j)) return [i, j];
    for (let r = 1; r < 30; r++)
      for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) if ((Math.abs(di) === r || Math.abs(dj) === r) && navFree(i + di, j + dj)) return [i + di, j + dj];
    return [i, j];
  }
  /** Straight line between two cells clear of walls and furniture? */
  function navLine(a, b) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) + 1;
    for (let k = 0; k <= n; k++) {
      const i = Math.round(a[0] + ((b[0] - a[0]) * k) / n), j = Math.round(a[1] + ((b[1] - a[1]) * k) / n);
      if (!navFree(i, j)) return false;
    }
    return true;
  }
  /** A walkable path from (ax, az) to (bx, bz): around furniture, through doorways. Returns [{x, z}, ...]. */
  function findPath(ax, az, bx, bz) {
    const s0 = navNearest(...navCell(ax, az));
    const g0 = navNearest(...navCell(bx, bz));
    const W = NAV.w, N = W * NAV.h;
    const gScore = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const open = [s0[1] * W + s0[0]];
    const fScore = new Float32Array(N).fill(Infinity);
    const goal = g0[1] * W + g0[0];
    gScore[open[0]] = 0;
    const hEst = (c) => Math.hypot((c % W) - g0[0], Math.floor(c / W) - g0[1]);
    fScore[open[0]] = hEst(open[0]);
    const closed = new Uint8Array(N);
    let found = false;
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (fScore[open[k]] < fScore[open[bi]]) bi = k;
      const c = open[bi];
      open[bi] = open[open.length - 1];
      open.pop();
      if (c === goal) {
        found = true;
        break;
      }
      closed[c] = 1;
      const ci = c % W, cj = Math.floor(c / W);
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = ci + di, nj = cj + dj;
          if (!navFree(ni, nj) || (di && dj && (!navFree(ci + di, cj) || !navFree(ci, cj + dj)))) continue;
          const n = nj * W + ni;
          if (closed[n]) continue;
          const t = gScore[c] + (di && dj ? 1.414 : 1);
          if (t < gScore[n]) {
            if (gScore[n] === Infinity) open.push(n);
            gScore[n] = t;
            fScore[n] = t + hEst(n);
            came[n] = c;
          }
        }
    }
    if (!found) return [{ x: bx, z: bz }];
    const cells = [];
    for (let c = goal; c !== -1; c = came[c]) cells.push([c % W, Math.floor(c / W)]);
    cells.reverse();
    // Pull the string: keep only the turns.
    const out = [];
    let anchor = cells[0];
    for (let k = 2; k < cells.length; k++) if (!navLine(anchor, cells[k])) {
      anchor = cells[k - 1];
      out.push(anchor);
    }
    out.push(cells[cells.length - 1]);
    const pts = out.map(([i, j]) => ({ x: NAV.x0 + (i + 0.5) * NAV.cell, z: NAV.z0 + (j + 0.5) * NAV.cell }));
    if (navFree(...navCell(bx, bz))) pts[pts.length - 1] = { x: bx, z: bz };
    return pts;
  }
  const walkable = (x, z) => navFree(...navCell(x, z));

  /* Rising order: the list order above. */
  pieces.forEach((g, i) => (g.userData.start = 0.56 + (i / pieces.length) * 0.36));

  /* =====================================================================
     Words
     ===================================================================== */
  const STOPS = [
    { label: "01 · Living", title: "Living room", text: "An olive feature wall, an L-shaped sofa for seven, marble-clad pillars and warm pendants over the coffee table.", pos: [9.6, 6.6, 17.2], tgt: [3.4, 0.55, 9.0], fov: 42, room: [0.6, 6.6, 10.6, 11.5] },
    { label: "02 · Kitchen", title: "Modular kitchen", text: "Sage cabinets with brass handles, a quartz top, a tall pantry and an island that seats three.", pos: [9.0, 5.4, 13.6], tgt: [14.0, 0.7, 8.0], fov: 44, room: [11.5, 6.6, 15.4, 9.6] },
    { label: "03 · Master bedroom", title: "Master bedroom", text: "A king bed with an upholstered headboard, lamps on dimmers and a sliding wardrobe.", pos: [-2.6, 6.6, 9.0], tgt: [3.0, 0.6, 2.4], fov: 42, room: [0.6, 2.6, 5.0, 5.6] },
    { label: "04 · Bedroom 2", title: "Bedroom 2", text: "A queen bed, a study desk by the wall and a hinged wardrobe.", pos: [13.2, 6.4, 9.4], tgt: [8.0, 0.5, 1.9], fov: 44, room: [6.6, 2.4, 9.4, 3.7] },
  ];

  const _v = new THREE.Vector3();

  /* =====================================================================
     State shared by the loop
     ===================================================================== */
  let clock = 0;
  let expTop = 0;
  let expH = 1;
  let hosts = null;
  const st = {
    stageTop: 0,
    draw: REDUCED ? 1 : 0,
    scrollT: 0, scroll: 0,
    build: REDUCED ? 1 : 0, tour: 0,
    introAt: Infinity, introStage: 0,
    stop: 0, stopShown: -1,
    hovered: null, focused: null, selected: null, dialogue: null,
    pointer: { x: 0, y: 0, active: false, moved: false, lastMove: -10, has: false },
    follow: new THREE.Vector3(5, 0, 10), followAt: -10,
    heroRect: { left: 0, right: 0, top: 0, bottom: 0 },
    inRoom: false,
  };

  /* ---------- Layout cache (read once per resize) ---------- */
  const stageEl = document.querySelector(".stage");
  const heroEl = document.getElementById("heroCopy");
  const cueEl = document.getElementById("cue");
  const capEl = document.getElementById("caption");
  const hintEl = document.getElementById("hint");
  function layout() {
    const r = stageEl.getBoundingClientRect();
    view.w = Math.max(1, Math.round(r.width));
    view.h = Math.max(1, Math.round(r.height));
    view.phone = view.w < 640;
    view.wide = view.w >= 1180;
    renderer.setSize(view.w, view.h, false);
    camera.aspect = view.w / view.h;
    camera.updateProjectionMatrix();
    expTop = exp.getBoundingClientRect().top + window.scrollY;
    expH = exp.offsetHeight;
    hosts?.layout();
  }
  /* ---------- Camera ---------- */
  const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3(), camUp = new THREE.Vector3();
  const topPos = new THREE.Vector3(), topTgt = new THREE.Vector3(8, 0, 6), topUp = new THREE.Vector3();
  function stopPose(i, outPos, outTgt) {
    const s = STOPS[i];
    outTgt.set(...s.tgt);
    outPos.set(...s.pos);
    // Narrow screens: step back so the room still fits.
    const a = view.w / view.h;
    if (a < 1) {
      outPos.sub(outTgt).multiplyScalar(lerp(1.75, 1.15, clamp((a - 0.45) / 0.55))).add(outTgt);
    }
    return s.fov + (a < 1 ? 10 : 0);
  }
  const _p1 = new THREE.Vector3(), _t1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _t2 = new THREE.Vector3();
  function placeCamera() {
    const a = view.w / view.h;
    const portrait = a < 0.85;
    const fov0 = 30;
    const tanH = Math.tan(THREE.MathUtils.degToRad(fov0 / 2));
    const planW = (portrait ? 12 : 16) + 5.5, planH = (portrait ? 16 : 12) + 5.5;
    const dist = Math.max(planH / 2 / tanH, planW / 2 / (tanH * a));
    topPos.set(8, dist, 6.001);
    topUp.set(portrait ? -1 : 0, 0, portrait ? 0 : -1);
    const b = REDUCED ? 1 : st.build;
    let fov;
    if (b < 1) {
      const e = easeInOut(range(b, 0.02, 0.62));
      const fovL = stopPose(0, _p2, _t2);
      camPos.lerpVectors(topPos, _p2, e);
      camPos.y += Math.sin(e * Math.PI) * 3;
      camTgt.lerpVectors(topTgt, _t2, e);
      const u = smooth(range(e, 0.05, 0.6));
      camUp.copy(topUp).lerp(THREE.Object3D.DEFAULT_UP, u).normalize();
      fov = lerp(fov0, fovL, e);
    } else {
      const s = clamp(st.tour) * (STOPS.length - 1);
      let i = Math.min(STOPS.length - 2, Math.floor(s));
      let f = s - i;
      if (REDUCED) f = Math.round(f);
      const g = smooth(range(f, 0.22, 0.78));
      const f1 = stopPose(i, _p1, _t1), f2 = stopPose(i + 1, _p2, _t2);
      camPos.lerpVectors(_p1, _p2, g);
      camPos.y += Math.sin(g * Math.PI) * 0.8;
      camTgt.lerpVectors(_t1, _t2, g);
      camUp.copy(THREE.Object3D.DEFAULT_UP);
      fov = lerp(f1, f2, g);
      st.stop = Math.round(s);
    }
    camera.position.copy(camPos);
    camera.up.copy(camUp);
    camera.lookAt(camTgt);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  /* ---------- Build progress: walls, materials, light, furniture ---------- */
  function applyBuild(dt) {
    const b = REDUCED ? 1 : st.build;
    const lineFade = range(b, 0.22, 0.55);
    penMat.opacity = 1 - lineFade;
    pen.visible = penMat.opacity > 0.01;
    const lab = 1 - range(b, 0.08, 0.3);
    labels.visible = lab > 0.01;
    labels.children.forEach((l) => (l.material.opacity = lab));
    grid.material.opacity = 0.35 * (1 - range(b, 0.08, 0.35));
    grid.visible = grid.material.opacity > 0.01;
    const solid = range(b, 0.2, 0.52);
    for (const m of fadeMats) m.opacity = solid;
    glassMat.opacity = 0.35 * solid;
    for (const m of floorMats) m.opacity = range(b, 0.25, 0.5);
    paper.material.color.setHex(COL.paper).lerp(_cGround, range(b, 0.3, 0.7));
    scene.background.setHex(COL.paper).lerp(_cSky, range(b, 0.3, 0.7));

    // Walls extrude, staggered outward from the living room; then walls near the camera dip (a dollhouse cut).
    const cutW = smooth(range(b, 0.6, 0.85));
    _v.set(camera.position.x - camTgt.x, 0, camera.position.z - camTgt.z).normalize();
    for (const g of wallGroups) {
      const d = g.userData;
      const rise = REDUCED ? 1 : smooth(range(b, 0.18 + d.delay, 0.42 + d.delay));
      const ahead = (g.userData.cx - camTgt.x) * _v.x + (g.userData.cz - camTgt.z) * _v.z;
      const cut = cutW * smooth(range(ahead, 0.8, 2.6));
      d.cut = damp(d.cut, cut, 5, dt);
      g.scale.y = Math.max(0.001, rise * (1 - 0.8 * d.cut));
    }
    // Light: flat blueprint light to warm interior light.
    const warm = smooth(range(b, 0.25, 0.75));
    amb.intensity = lerp(1.0, 0.18, warm);
    hemi.intensity = lerp(0, 0.85, warm);
    sun.intensity = lerp(0, 1.7, warm);
    for (const p of pendantLights) p.intensity = lerp(0, 3.2, smooth(range(b, 0.75, 1)));
    renderer.toneMappingExposure = lerp(1.0, 1.08, warm);

    // Furniture rises in turn with a soft overshoot.
    for (const g of pieces) {
      const k = REDUCED ? 1 : range(b, g.userData.start, g.userData.start + 0.1);
      g.visible = k > 0;
      if (!g.visible) continue;
      const e = backOut(k);
      g.position.y = -g.userData.h * (1 - e);
      g.scale.set(lerp(0.85, 1, e), lerp(0.7, 1, e), lerp(0.85, 1, e));
    }
  }
  const _cGround = new THREE.Color(0xe9e3d6);
  const _cSky = new THREE.Color(0xf3efe6);

  /* ---------- Screen helpers ---------- */
  const _proj = new THREE.Vector3();
  const _right = new THREE.Vector3();
  function toScreen(x, y, z, out) {
    _proj.set(x, y, z).project(camera);
    out.x = (_proj.x + 1) * 0.5 * view.w;
    out.y = (1 - _proj.y) * 0.5 * view.h;
    out.z = _proj.z;
    return out;
  }
  const _s1 = { x: 0, y: 0, z: 0 }, _s2 = { x: 0, y: 0, z: 0 };
  function pxPerMetre(x, z) {
    _right.setFromMatrixColumn(camera.matrixWorld, 0);
    toScreen(x, 0, z, _s1);
    toScreen(x + _right.x, _right.y, z + _right.z, _s2);
    return Math.hypot(_s2.x - _s1.x, _s2.y - _s1.y);
  }
  const raycaster = new THREE.Raycaster();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _ndc = new THREE.Vector2();
  const _hit = new THREE.Vector3();

  /* ---------- Room anchors for the guides ---------- */
  function roomRect() {
    return STOPS[st.stop].room;
  }
  function clampRoom(v, rect) {
    v.x = clamp(v.x, rect[0], rect[2]);
    v.z = clamp(v.z, rect[1], rect[3]);
    return v;
  }
  const _anchor = new THREE.Vector3();
  function homeFor(side, out) {
    const s = STOPS[st.stop];
    stopPose(st.stop, _p1, _t1);
    _v.set(_p1.x - _t1.x, 0, _p1.z - _t1.z).normalize();
    _right.set(-_v.z, 0, _v.x);
    const d = s.home ?? 1.6;
    out.set(_t1.x + _v.x * d + _right.x * side * 1.15, 0, _t1.z + _v.z * d + _right.z * side * 1.15);
    return clampRoom(out, s.room);
  }

  function select(it) {
    st.selected = it;
    updateItemButtons();
  }
  function deselect() {
    st.selected = null;
    updateItemButtons();
  }

  /* ---------- Pointer and keyboard ---------- */
  function onPointer(e) {
    st.pointer.x = e.clientX;
    st.pointer.y = e.clientY;
    st.pointer.has = true;
    st.pointer.moved = true;
    st.pointer.lastMove = clock;
  }
  on(window, "pointermove", onPointer, { passive: true });
  on(window, "pointerdown", onPointer, { passive: true });
  on(canvas, "click", (e) => {
    onPointer(e);
    if (!st.inRoom) return;
    const it = pick(e.clientX, e.clientY);
    if (it) select(it);
    else if (floorAt(e.clientX, e.clientY)) {
      // A tap on the floor: the guides come over, and tell you about the floor itself.
      st.follow.copy(_hit);
      st.followAt = clock;
      select(FLOORS[st.stop]);
    }
  });
  on(window, "keydown", (e) => {
    if (e.key === "Escape" && st.selected) deselect();
  });
  function pick(x, y) {
    y -= st.stageTop;
    _ndc.set((x / view.w) * 2 - 1, -(y / view.h) * 2 + 1);
    raycaster.setFromCamera(_ndc, camera);
    const hits = raycaster.intersectObjects(pickables, false);
    for (const h of hits) if (h.object.userData.item) return h.object.userData.item;
    return null;
  }
  function floorAt(x, y) {
    y -= st.stageTop;
    _ndc.set((x / view.w) * 2 - 1, -(y / view.h) * 2 + 1);
    raycaster.setFromCamera(_ndc, camera);
    return raycaster.ray.intersectPlane(floorPlane, _hit);
  }

  const itemsEl = document.getElementById("items");
  for (const it of [...items, ...FLOORS]) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = it.name;
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("focus", () => (st.focused = it));
    b.addEventListener("blur", () => { if (st.focused === it) st.focused = null; });
    b.addEventListener("click", () => {
      if (st.inRoom && st.stop === it.stop) select(it);
      else {
        // Scroll to the room the piece is in, then present it.
        goToStop(it.stop);
        setTimeout(() => select(it), REDUCED ? 50 : 1200);
      }
    });
    it.button = b;
    itemsEl.append(b);
  }
  function updateItemButtons() {
    for (const it of [...items, ...FLOORS]) it.button?.setAttribute("aria-pressed", String(st.selected === it));
  }
  const exp = document.getElementById("journey");
  const TOUR_START = 0.47, TOUR_END = 0.97;
  function goToStop(i) {
    const total = exp.offsetHeight - window.innerHeight;
    const p = TOUR_START + (i / (STOPS.length - 1)) * (TOUR_END - TOUR_START);
    window.scrollTo({ top: exp.offsetTop + total * p, behavior: REDUCED ? "auto" : "smooth" });
  }

  /* ---------- Scroll ---------- */
  const trigger = ScrollTrigger.create({
    trigger: exp,
    start: "top top",
    end: "bottom bottom",
    onUpdate: (self) => (st.scrollT = self.progress),
    onRefresh: (self) => (st.scrollT = self.progress),
  });

  /* ---------- Caption cards ---------- */
  const capLabel = document.getElementById("capLabel"), capTitle = document.getElementById("capTitle"), capText = document.getElementById("capText");
  function captions() {
    const inTour = st.build >= 0.995 || REDUCED;
    const s = clamp(st.tour) * (STOPS.length - 1);
    const near = Math.abs(s - Math.round(s)) < 0.28 && inTour && st.scroll > 0.4;
    const i = Math.round(s);
    if (near && st.stopShown !== i) {
      capEl.classList.remove("show");
      const show = () => {
        capLabel.textContent = STOPS[i].label;
        capTitle.textContent = STOPS[i].title;
        capText.textContent = STOPS[i].text;
        capEl.classList.add("show");
      };
      if (st.stopShown === -1) show();
      else setTimeout(show, 220);
      st.stopShown = i;
    } else if (!near && st.stopShown !== -1) {
      capEl.classList.remove("show");
      st.stopShown = -1;
    }
  }

  /* =====================================================================
     Main loop
     ===================================================================== */
  let last = performance.now();
  let raf = 0;
  let visible = true;
  let lastStop = -1;
  let heroO = -1;
  /** Where the top of the sticky 3D stage is in the viewport (0 while pinned, negative once it scrolls away). */
  function stageTopNow() {
    const sy = window.scrollY, H = window.innerHeight;
    if (sy < expTop) return expTop - sy;
    const end = expTop + expH - H;
    return sy > end ? end - sy : 0;
  }
  function frame(now) {
    raf = 0;
    if (disposed || document.hidden) return;
    const dt = clamp((now - last) / 1000, 0, 0.05); // the first frame can start a hair before `last`
    last = Math.max(last, now);
    clock += dt;

    // Smooth the scroll so everything plays forwards and backwards gently.
    st.scroll = REDUCED ? st.scrollT : damp(st.scroll, st.scrollT, 7, dt);
    const o = REDUCED ? 1 - range(st.scroll, 0.01, 0.03) : 1 - range(st.scroll, 0.004, 0.035);
    if (Math.abs(o - heroO) > 0.002) {
      heroO = o;
      heroEl.style.setProperty("--hero-o", o.toFixed(3));
      cueEl.style.setProperty("--hero-o", o.toFixed(3));
    }
    st.build = REDUCED ? 1 : range(st.scroll, 0.03, 0.42);
    st.tour = range(st.scroll, TOUR_START, TOUR_END);
    st.stageTop = stageTopNow();
    const stageOn = st.stageTop > -view.h;
    st.inRoom = (REDUCED || st.build >= 0.995) && st.stageTop > -view.h * 0.32;

    placeCamera();
    applyBuild(dt);

    // Draw the plan like a pen.
    const segs = Math.floor(penSegs.length * st.draw);
    penGeo.setDrawRange(0, segs * 2);

    if (st.stop !== lastStop) {
      lastStop = st.stop;
      if (st.selected && st.selected.stop !== st.stop) deselect();
    }

    // Hover and the floor point under the cursor, once the room is built.
    if (st.inRoom) {
      if (st.pointer.moved) {
        st.pointer.moved = false;
        const it = pick(st.pointer.x, st.pointer.y);
        if (it !== st.hovered) {
          st.hovered = it;
          canvas.style.cursor = it ? "pointer" : "";
        }
        if (floorAt(st.pointer.x, st.pointer.y)) {
          // Lazy following: only re-aim when the cursor has moved a fair way.
          if (_hit.distanceTo(st.follow) > 0.5) { st.follow.copy(_hit); st.followAt = clock; }
        }
      }
    } else if (st.hovered) {
      st.hovered = null;
      canvas.style.cursor = "";
    }

    // Item glow.
    for (const it of items) {
      const want = st.selected === it ? 0.75 + Math.sin(clock * 4) * 0.15 : st.hovered === it || st.focused === it ? 0.55 : 0;
      it.glow = damp(it.glow, want, 10, dt);
      it.outline.opacity = it.glow * (st.inRoom ? 1 : 0);
    }
    hintEl.classList.toggle("show", st.inRoom && !st.selected && st.scroll > 0.43);
    captions();

    if (stageOn) {
      renderer.clear();
      renderer.render(scene, camera);
    }
    hosts?.update(dt);
    raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (!disposed && !raf && !document.hidden) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }
  on(document, "visibilitychange", kick);

  /* ---------- Start ---------- */
  layout();
  on(window, "resize", () => { layout(); ScrollTrigger.refresh(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => !disposed && layout());
  const drawTween = REDUCED ? null : gsap.to(st, { draw: 1, duration: 2.1, delay: 0.35, ease: "power1.inOut" });
  kick();

  // The hosts, G and S, on their own layer over the whole page.
  hosts = createHosts({
    reduced: REDUCED,
    st,
    stops: STOPS,
    stageEl,
    heroEl,
    pointer: st.pointer,
    stageTop: () => st.stageTop,
    project: (x, y, z, out) => toScreen(x, y, z, out),
    pxPerMetre,
    home: (side, out) => homeFor(side, out),
    clampRoom,
    cameraRight: (out) => out.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize(),
    cameraPos: (out) => out.copy(camera.position),
    findPath,
    walkable,
    onDeselect: () => deselect(),
  });
  layout();

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    for (const off of cleanups.splice(0)) off();
    trigger.kill();
    drawTween?.kill();
    hosts?.dispose();
    itemsEl.innerHTML = "";
    renderer.dispose();
  };

}
