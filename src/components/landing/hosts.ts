/* eslint-disable */
// @ts-nocheck
/**
 * G and S, the hosts of the home page. They live on a see-through layer over the whole page:
 *
 * - On the landing they peek in from the screen edges, run in, say hi, and introduce themselves in turn.
 * - In the 3D house they follow the cursor, and when a piece is hovered one of them runs to it and
 *   presents it with both hands while the other listens and nods; they run from room to room as the
 *   tour moves on.
 * - Below the house they climb down the page from section to section (parkour style: crouch, leap,
 *   hang, pull up; G is the nimble one and helps S), present each section, and climb back up when the
 *   visitor scrolls up. They never appear out of nowhere: every entrance is a peek, a run or a climb.
 */
import * as THREE from "three";
import { disposeRig, faceDirection, guideBone, loadGuide, updateGuide } from "../guides/build";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const dampAngle = (a, b, k, dt) => {
  let d = b - a;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return a + d * (1 - Math.exp(-k * dt));
};

const FIG_M = 1.25; // how tall the hosts read in the house, in metres
const HEADER = 76; // fixed site header height, px

/** What the guides are called: G is Naaveen, S is Karthik. */
const NAMES = { G: "Naaveen", S: "Karthik" };

const INTRO = {
  hi: "Hi!",
  G: "I'm Naaveen. Welcome to Aganira iSpaces!",
  S: "And I'm Karthik. We'll be your hosts. Scroll down and we'll show you around!",
};

export function createHosts(house) {
  const REDUCED = house.reduced;
  let disposed = false;

  /* ---------------------------------------------------------------- layer */
  const layer = document.createElement("div");
  layer.className = "host-layer";
  layer.setAttribute("aria-hidden", "false");
  const canvas = document.createElement("canvas");
  canvas.className = "host-canvas";
  canvas.setAttribute("aria-hidden", "true");
  layer.append(canvas);
  const bubbles = {};
  for (const k of ["G", "S"]) {
    const b = document.createElement("div");
    b.className = "bubble";
    b.setAttribute("role", "status");
    b.setAttribute("aria-live", "polite");
    layer.append(b);
    bubbles[k] = b;
  }
  document.body.append(layer);

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -3000, 3000);
  cam.position.z = 1000;
  scene.add(new THREE.HemisphereLight(0xfff6ea, 0x8aa0c0, 0.7));
  scene.add(new THREE.AmbientLight(0xfff8ef, 0.28));
  {
    const key = new THREE.DirectionalLight(0xfff3e2, 2.1);
    key.position.set(2.4, 5, 6);
    const fill = new THREE.DirectionalLight(0xd5e2ff, 0.65);
    fill.position.set(-4, 2, 4);
    const rim = new THREE.DirectionalLight(0xffe0b8, 1.15);
    rim.position.set(-1.5, 3.5, -5);
    scene.add(key, fill, rim);
  }

  const vp = { w: 1, h: 1, phone: false, wide: true };
  let heroRect = { left: 0, right: 0, top: 0, bottom: 0 };
  let perches = []; // page ledges, in page coordinates
  let platforms = []; // tops of text blocks the hosts jump between, in page coordinates
  let sections = [];

  function layout() {
    vp.w = window.innerWidth;
    vp.h = window.innerHeight;
    vp.phone = vp.w < 640;
    vp.wide = vp.w >= 1180;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, vp.phone ? 1.5 : 2));
    renderer.setSize(vp.w, vp.h, false);
    cam.left = -vp.w / 2;
    cam.right = vp.w / 2;
    cam.top = vp.h / 2;
    cam.bottom = -vp.h / 2;
    cam.updateProjectionMatrix();
    const sr = house.stageEl.getBoundingClientRect();
    const hr = house.heroEl.getBoundingClientRect();
    heroRect = { left: hr.left - sr.left, right: hr.right - sr.left, top: hr.top - sr.top, bottom: hr.bottom - sr.top };
    // Ledges: each section's top edge, and the main content block inside it.
    const sy = window.scrollY;
    sections = [...document.querySelectorAll("[data-host-section]")].map((el) => {
      const r = el.getBoundingClientRect();
      const lines = [];
      if (el.dataset.hostFirst === "S") lines.push({ who: "S", text: el.dataset.hostS }, { who: "G", text: el.dataset.hostG });
      else lines.push({ who: "G", text: el.dataset.hostG }, { who: "S", text: el.dataset.hostS });
      return { el, id: el.dataset.hostSection, top: r.top + sy, bottom: r.bottom + sy, lines: lines.filter((l) => l.text) };
    });
    // Ledges: the line along each section's top edge. The hosts stand on it and climb between them.
    // They stand on a section's bottom edge, under the content they talk about.
    perches = sections.map((sec, i) => ({ kind: "edge", section: sec, top: sec.bottom - 1, i }));
    // Platforms to jump between: the top edge of each paragraph, heading, card and form row.
    platforms = [...perches.map((p) => ({ left: 0, right: vp.w, top: p.top })), ...sections.map((sec) => ({ left: 0, right: vp.w, top: sec.top }))];
    for (const el of document.querySelectorAll("[data-host-section] :is(h2, h3, p, li, article, label, button)")) {
      const r = el.getBoundingClientRect();
      if (r.width < 110 || r.height < 12) continue;
      platforms.push({ left: r.left, right: r.right, top: r.top + sy });
    }
    for (const sec of sections) {
      const c = sec.el.querySelector("[data-perch]");
      if (!c) continue;
      const r = c.getBoundingClientRect();
      sec.content = { cx: r.left + r.width / 2, cy: r.top + sy + r.height / 2 };
    }
    for (const m of GUIDES) if (m.bubbleOn) placeBubble(m, true);
  }

  const heroPx = () => (vp.phone ? 104 : vp.wide ? 190 : 150);
  const pagePx = () => (vp.phone ? 92 : 140);
  function heroSpot(m) {
    const px = heroPx();
    if (vp.wide) {
      const foot = Math.min(vp.h - 60, heroRect.bottom + 70);
      return m.kind === "G" ? { x: Math.max(px * 0.5 + 40, heroRect.left - px * 0.55), y: foot } : { x: Math.min(vp.w - px * 0.5 - 90, heroRect.right + px * 0.55), y: foot };
    }
    const foot = vp.h - (vp.phone ? 90 : 108);
    return m.kind === "G" ? { x: Math.round(vp.w * 0.27), y: foot } : { x: Math.round(vp.w * 0.73), y: foot };
  }
  /**
   * Where each host stands on a section's ledge. They frame the section from both sides and swap
   * sides from one section to the next (G left and S right, then G right and S left), so every climb
   * between sections is a diagonal and the two cross in a zig-zag.
   */
  function lane(kind, i = 0) {
    const px = pagePx();
    const inset = vp.phone ? vp.w * 0.16 : clamp(vp.w * 0.09, px * 0.55 + 14, 170); // clear of the back-to-top button
    const left = (kind === "G") === (i % 2 === 0);
    return left ? inset : vp.w - inset;
  }

  /* ---------------------------------------------------------------- hosts */
  let G = null;
  let S = null;
  let GUIDES = [];
  function makeHost(kind, rig) {
    rig.root.rotation.order = "ZYX";
    rig.root.visible = false;
    rig.root.traverse((o) => (o.frustumCulled = false));
    scene.add(rig.root);
    const hand = (n) => guideBone(rig.model, n);
    return {
      kind, rig, root: rig.root,
      side: kind === "G" ? -1 : 1,
      bones: { lArm: rig.bones.leftArm, lFore: rig.bones.leftForeArm, lHand: hand("mixamorig:LeftHand"), rArm: rig.bones.rightArm, rFore: rig.bones.rightForeArm, rHand: hand("mixamorig:RightHand") },
      region: "none",
      at: null, // { k: 'stage' | 'world' | 'perch', ... }
      x: -999, y: 0, px: 120, pageX: 0, pageY: 0,
      sx: 0, sy: 0, gsx: 0, gsy: 0, // landing, stage pixels
      wx: 0, wz: 0, gx: 0, gz: 0, wv: 0, boost: 0, // house, metres
      hop: null, path: [], step: 0,
      vx: 0, vy: 0, speedRel: 0, lastDir: kind === "G" ? 1 : -1,
      yaw: 0, yawT: 0, lean: 0, leanT: 0, squash: 1,
      look: { yaw: 0, pitch: 0 }, lookAt: null, lookAround: 0, lookIdle: { yaw: 0, pitch: 0 },
      clip: "idle", clipUntil: 0, waveT: 0,
      gest: null, gestW: 0, gestUntil: 0, gestTarget: null, lastGest: null,
      talkUntil: 0, nodUntil: 0,
      bubble: bubbles[kind], bubbleOn: false, bubbleUntil: 0, bubbleW: 0, bubbleH: 0,
      idleNext: 9 + Math.random() * 6,
      visible: false,
    };
  }

  /* ---------------------------------------------------------------- speech */
  function say(m, text, seconds, talkClip) {
    m.talkClip = talkClip || TALK[m.kind];
    const b = m.bubble;
    b.innerHTML = "";
    const tag = document.createElement("b");
    tag.textContent = NAMES[m.kind];
    b.append(tag, document.createTextNode(text));
    const maxW = vp.phone ? Math.min(210, vp.w * 0.46) : 260;
    b.style.width = "auto";
    b.style.maxWidth = maxW + "px";
    m.bubbleW = Math.min(maxW, b.offsetWidth);
    b.style.width = m.bubbleW + "px";
    m.bubbleH = b.offsetHeight;
    b.classList.add("show");
    if (!m.bubbleOn) m.bubbleSince = clock;
    m.bubbleOn = true;
    m.bubbleUntil = seconds ? clock + seconds : Infinity;
    m.talkUntil = clock + (seconds || 3);
  }
  function hush(m) {
    m.bubbleOn = false;
    m.bubble.classList.remove("show");
  }
  /** Seconds a line stays up: long enough to read. */
  const readTime = (text) => clamp(1.6 + text.length * 0.055, 2.6, 6.5);

  /* ------------------------------------------------------------- gestures */
  // Each host has his own repertoire, so they never feel like copies.
  // Listening: both nod along (the "agree" clip); S also rests his chin on his hand.
  const LISTEN = { G: null, S: "chin" };
  // Their own idle flourishes and talking styles, from the animation library.
  const EXTRAS = { G: ["wave", "bow", "cheer"], S: ["thumbs", "scratch", "wave"] };
  const TALK = { G: "present", S: "raiseTalk" };
  const clipDur = (m, name) => m.rig.actions.get(name)?.getClip().duration ?? 1;
  function gesture(m, name, seconds, target = null) {
    m.gest = name;
    m.gestUntil = clock + seconds;
    m.gestTarget = target;
  }
  function clipAct(m, name, seconds) {
    m.clip = name;
    m.clipUntil = clock + seconds;
  }

  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d0 = new THREE.Vector3(), _d = new THREE.Vector3(), _d2 = new THREE.Vector3();
  const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion();
  const F = new THREE.Vector3(), U = new THREE.Vector3(0, 1, 0), LFT = new THREE.Vector3();
  /** Rotate a bone so it points along `dir` (world), blending by `w`. */
  function aim(bone, child, dir, w) {
    if (!bone || !child || w <= 0.001) return;
    bone.getWorldPosition(_a);
    child.getWorldPosition(_b);
    _d0.subVectors(_b, _a);
    if (_d0.lengthSq() < 1e-10) return;
    _d0.normalize();
    _qa.setFromUnitVectors(_d0, dir);
    bone.getWorldQuaternion(_qb);
    _qa.multiply(_qb);
    bone.parent.getWorldQuaternion(_qc).invert();
    _qc.multiply(_qa);
    bone.quaternion.slerp(_qc, w);
    bone.updateMatrixWorld(true);
  }
  /** A direction in the host's own frame: forward, up, and outward from the given arm's side. */
  function dirOf(out, fwd, up, outward, armSide) {
    return out.copy(F).multiplyScalar(fwd).addScaledVector(U, up).addScaledVector(LFT, outward * armSide).normalize();
  }
  function arm(m, side, upper, fore, w) {
    const b = m.bones;
    if (side > 0) {
      aim(b.lArm, b.lFore, upper, w);
      aim(b.lFore, b.lHand, fore, w);
    } else {
      aim(b.rArm, b.rFore, upper, w);
      aim(b.rFore, b.rHand, fore, w);
    }
  }
  const _u = new THREE.Vector3(), _f = new THREE.Vector3(), _t = new THREE.Vector3(), _sh = new THREE.Vector3();
  function applyGesture(m, w) {
    const name = m.gest;
    if (!name || w < 0.01) return;
    m.root.updateMatrixWorld(true);
    F.copy(faceDirection(m.rig)).setY(0).normalize();
    LFT.crossVectors(U, F).normalize();
    const t = clock;
    switch (name) {
      case "present": {
        // Both hands toward the piece: one high, one low, like showing it off.
        const tg = m.gestTarget;
        if (!tg) return;
        _t.set(tg.x - vp.w / 2, vp.h / 2 - tg.y, 60);
        const near = tg.x >= m.x ? 1 : -1; // which side the piece is on, on screen
        // The character's left arm is on screen-right when facing us.
        const nearArm = (LFT.x >= 0 ? 1 : -1) * near;
        for (const side of [nearArm, -nearArm]) {
          const sh = side > 0 ? m.bones.lArm : m.bones.rArm;
          sh.getWorldPosition(_sh);
          _d.subVectors(_t, _sh).setZ(0).normalize();
          const high = side === nearArm;
          _u.copy(_d).multiplyScalar(0.85).addScaledVector(U, high ? 0.75 : -0.6).addScaledVector(F, 0.35).normalize();
          _f.copy(_u).addScaledVector(U, high ? 0.25 : 0.1).addScaledVector(F, 0.15).normalize();
          arm(m, side, _u, _f, w);
        }
        break;
      }
      case "hips":
        for (const s of [1, -1]) arm(m, s, dirOf(_u, -0.25, -0.75, 0.62, 1), dirOf(_f, 0.35, -0.12, -0.93, 1), w);
        break;
      case "chin":
        arm(m, -1, dirOf(_u, 0.5, -0.85, 0.12, 1), dirOf(_f, 0.25, 0.96, -0.15, 1), w);
        arm(m, 1, dirOf(_u, 0.35, -0.93, 0.1, 1), dirOf(_f, 0.55, 0.05, -0.85, 1), w);
        break;
      case "welcome":
        for (const s of [1, -1]) arm(m, s, dirOf(_u, 0.35, -0.2 + Math.sin(t * 1.4) * 0.05, 0.9, 1), dirOf(_f, 0.55, 0.15, 0.8, 1), w);
        break;
      case "smallWave":
        arm(m, -1, dirOf(_u, 0.18, 0.3, 0.93, 1), dirOf(_f, 0.12, 0.95, Math.sin(t * 3.0) * 0.32, 1), w);
        break;
      case "thumbs":
        arm(m, -1, dirOf(_u, 0.6, -0.65, 0.3, 1), dirOf(_f, 0.5, 0.85, 0, 1), w);
        break;
      case "watch":
        arm(m, 1, dirOf(_u, 0.35, -0.9, 0.25, 1), dirOf(_f, 0.8, 0.35, -0.5, 1), w);
        break;
      case "stretch":
        for (const s of [1, -1]) arm(m, s, dirOf(_u, 0.05, 0.98, 0.18, 1), dirOf(_f, 0.0, 1, 0.08, 1), w);
        break;
      case "armsUp":
        for (const s of [1, -1]) arm(m, s, dirOf(_u, 0.25, 0.92, 0.3, 1), dirOf(_f, 0.2, 0.97, 0.12, 1), w);
        break;
      case "hang":
        for (const s of [1, -1]) arm(m, s, dirOf(_u, 0.08, 1, 0.12, 1), dirOf(_f, 0.05, 1, 0.05, 1), w);
        break;
      case "catch":
        for (const s of [1, -1]) arm(m, s, dirOf(_u, 0.6, 0.3, 0.3, 1), dirOf(_f, 0.75, 0.5, 0.15, 1), w);
        break;
      case "reach": {
        // Reach a hand toward the other host (to help him up or down).
        const tg = m.gestTarget;
        if (!tg) return;
        _t.set(tg.x - vp.w / 2, vp.h / 2 - tg.y, 30);
        const side = (LFT.x >= 0 ? 1 : -1) * (tg.x >= m.x ? 1 : -1);
        const sh = side > 0 ? m.bones.lArm : m.bones.rArm;
        sh.getWorldPosition(_sh);
        _u.subVectors(_t, _sh).normalize();
        arm(m, side, _u, _u, w);
        arm(m, -side, dirOf(_f, 0.3, -0.6, 0.6, 1), dirOf(_d2, 0.4, -0.3, 0.3, 1), w * 0.7);
        break;
      }
    }
  }

  /* ---------------------------------------------------------------- state */
  let clock = 0;
  let stageTop = 0;
  let scrollY = 0;
  const intro = { stage: "wait", t: 0, done: REDUCED };
  let lastPresenter = null;
  const pres = { item: null, presenter: null, listener: null, started: false, t: 0, until: 0 };
  let hoverItem = null, hoverSince = 0, doneItem = null;
  let pageTarget = null; // ledge both hosts are heading for
  let talkedSection = null;
  let sectionTalk = null;
  let pageHover = null, pageHoverAt = 0, pageHoverDone = null;
  let lastStop = -1;
  /** Set when the visitor uses the nav bar (or back-to-top): the hosts go there in one jump. */
  const nav = { target: null, until: 0, top: 0 };

  /* --------------------------------------------------------------- anchors */
  const _sp = { x: 0, y: 0, z: 0 };
  const _w = new THREE.Vector3();
  function worldToView(x, z, out) {
    house.project(x, 0, z, _sp);
    out.x = _sp.x;
    out.y = _sp.y + stageTop;
    out.px = clamp(house.pxPerMetre(x, z) * FIG_M, vp.phone ? 64 : 84, vp.phone ? 140 : 200);
    return out;
  }
  function anchorView(a, out) {
    if (a.k === "stage") {
      out.x = a.x;
      out.y = a.y + stageTop;
      out.px = heroPx();
    } else if (a.k === "world") worldToView(a.x, a.z, out);
    else if (a.k === "pg") {
      out.x = a.x;
      out.y = a.pageY - scrollY;
      out.px = pagePx();
    }
    return out;
  }
  const _v1 = { x: 0, y: 0, px: 0 }, _v2 = { x: 0, y: 0, px: 0 };

  /* ------------------------------------------------------------------ hops */
  // A hop is a jump between two places: crouch, leap (with a hang and pull-up when climbing), land.
  function startHop(m, to, opts = {}) {
    const fromX = m.x, fromY = m.y, fromPx = m.px;
    anchorView(to, _v1);
    const dy = _v1.y - fromY;
    const climb = dy < -fromPx * 0.5 ? "up" : dy > fromPx * 0.5 ? "down" : "flat";
    const quick = (m.kind === "G" ? 0.8 : 1) * (opts.fast ? 0.6 : 1);
    m.hop = {
      to, climb, t: 0, phase: "crouch", start: clock,
      fromX, fromPageY: fromY + scrollY, fromStageY: fromY - stageTop, fromPx,
      relStage: opts.relStage ?? false, // from a place that moves with the 3D stage (landing/house)
      fixed: opts.fixed ?? false, // from a spot fixed on the screen (by the consultation button)
      fromViewY: fromY,
      dur: { crouch: 0.2 * quick, air: (climb === "up" ? 0.5 : climb === "down" ? 0.6 : 0.55) * quick, hang: 0.35 * quick, pull: 0.6 * quick, land: 0.3 * quick },
      total: 0, pullStart: 0,
      helper: opts.helper || null,
      onLand: opts.onLand || null,
    };
    hush(m);
    m.gest = null;
    m.wall = null;
    m.jump = null;
    m.climb = null;
    m.route = [];
    m.routeKey = null;
  }
  function hopFrom(h) {
    return { x: h.fromX, y: h.fixed ? h.fromViewY : h.relStage ? h.fromStageY + stageTop : h.fromPageY - scrollY };
  }
  function updateHop(m, dt) {
    const h = m.hop;
    // G helps S: when G is already standing on the ledge S is heading for.
    if (REDUCED) {
      landHop(m);
      return;
    }
    h.t += dt;
    h.total += dt;
    // Which library clip plays, and how far through it: jump, jump down, or grab, hang and climb up.
    if (h.climb === "up") {
      if (h.phase === "crouch" || h.phase === "air") {
        m.hopClip = "grabWall";
        m.hopClipT = clamp(h.total / (h.dur.crouch + h.dur.air));
      } else if (h.phase === "hang") {
        m.hopClip = "hang";
        m.hopClipT = null;
        h.pullStart = h.total;
      } else {
        m.hopClip = "climbUp";
        m.hopClipT = clamp((h.total - h.pullStart) / (h.dur.pull + h.dur.land));
      }
    } else {
      m.hopClip = h.climb === "down" ? "jumpDown" : "jump";
      m.hopClipT = clamp(h.total / (h.dur.crouch + h.dur.air + h.dur.land));
    }
    const d = h.dur[h.phase];
    const k = clamp(h.t / d);
    const from = hopFrom(h);
    anchorView(h.to, _v1);
    let x = from.x, y = from.y, px = h.fromPx;
    m.squash = 1;
    switch (h.phase) {
      case "crouch":
        m.squash = lerp(1, 0.92, smooth(k));
        if (k >= 1) next(h, "air");
        break;
      case "air": {
        const u = smooth(k);
        const endY = h.climb === "up" ? _v1.y + _v1.px * 0.82 : _v1.y; // climbing: hands reach the edge
        x = lerp(from.x, _v1.x, u);
        const lift = h.climb === "up" ? _v1.px * 0.25 : h.climb === "down" ? h.fromPx * 0.35 : Math.max(h.fromPx, _v1.px) * 0.55;
        y = lerp(from.y, endY, u) - Math.sin(k * Math.PI) * lift;
        px = lerp(h.fromPx, _v1.px, u);
        m.squash = lerp(1.05, 1.0, k);
        if (k >= 1) next(h, h.climb === "up" ? "hang" : "land");
        break;
      }
      case "hang": {
        // Hanging from the ledge, legs dangling; a helper on the ledge shortens it.
        x = _v1.x;
        y = _v1.y + _v1.px * 0.82 + Math.sin(h.t * 9) * 2;
        px = _v1.px;
        if (h.helper) {
          gesture(h.helper, "reach", 0.4, { x, y: y - _v1.px * 0.95 });
          h.dur.hang = Math.min(h.dur.hang, 0.2);
        }
        if (k >= 1) next(h, "pull");
        break;
      }
      case "pull": {
        const u = smooth(k);
        x = _v1.x;
        y = lerp(_v1.y + _v1.px * 0.82, _v1.y, u) - Math.sin(k * Math.PI) * _v1.px * 0.08;
        px = _v1.px;
        m.squash = lerp(0.95, 1.02, u);
        if (h.helper) gesture(h.helper, "reach", 0.3, { x, y: y - _v1.px * 0.95 });
        if (k >= 1) next(h, "land");
        break;
      }
      case "land":
        x = _v1.x;
        y = _v1.y;
        px = _v1.px;
        m.squash = k < 0.35 ? lerp(0.92, 0.9, k / 0.35) : lerp(0.9, 1, smooth((k - 0.35) / 0.65)) + Math.sin(k * 9) * 0.015 * (1 - k);
        if (k >= 1) landHop(m);
        break;
    }
    if (m.hop) {
      m.x = x;
      m.y = y;
      m.px = px;
      if (h.phase === "air" && h.climb === "down" && h.helper) gesture(h.helper, "catch", 0.3);
    }
  }
  function next(h, phase) {
    h.phase = phase;
    h.t = 0;
  }
  function landHop(m) {
    const h = m.hop;
    m.hop = null;
    m.at = h.to;
    if (h.to.k === "pg") {
      m.at = { k: "pg" };
      m.pgX = h.to.x;
      m.pgY = h.to.pageY;
      m.wall = null;
    } else if (h.to.k === "world") {
      m.wx = m.gx = h.to.x;
      m.wz = m.gz = h.to.z;
      m.at = { k: "world" };
    } else if (h.to.k === "stage") {
      m.sx = m.gsx = h.to.x;
      m.sy = m.gsy = h.to.y;
      m.at = { k: "stage" };
    }
    anchorView(h.to, _v1);
    m.x = _v1.x;
    m.y = _v1.y;
    m.px = _v1.px;
    m.squash = 1;
    m.step++;
    h.onLand?.();
  }

  /* ----------------------------------------------------------- house parts */
  const _goal = new THREE.Vector3();
  const _r = new THREE.Vector3();
  function homeIn(m, out) {
    return house.home(m.side, out);
  }
  /** A spot in front of the piece, to its left (lat -1) or right (lat 1) as seen from the camera. */
  function salesSpot(it, lat, out, back = 0) {
    house.cameraPos(_w);
    _d.set(_w.x - it.c[0], 0, _w.z - it.c[2]).normalize();
    _r.set(-_d.z, 0, _d.x);
    const side = it.r * 0.7 + 0.55;
    out.set(it.c[0] + _d.x * (it.r + 0.5 + back) + _r.x * lat * side, 0, it.c[2] + _d.z * (it.r + 0.5 + back) + _r.z * lat * side);
    return house.clampRoom(out, house.stops[it.stop].room);
  }
  function itemView(it, out) {
    house.project(it.c[0], it.c[1], it.c[2], _sp);
    out.x = _sp.x;
    out.y = _sp.y + stageTop;
    return out;
  }

  /* ------------------------------------------------------------ main step */
  function regionWanted() {
    if (house.st.build < 0.03 && !REDUCED) return "landing";
    if (REDUCED && house.st.scroll < 0.02 && stageTop > -vp.h * 0.3) return "landing";
    if (stageTop > -vp.h * 0.32) return "house";
    return "page";
  }

  /** Hosts not busy at the consultation button. */
  const active = () => GUIDES.filter((m) => !m.cta);

  /* ------------------------------------------------- the consultation button */
  // At the contact form, both hosts make their way to the "Request a consultation" button and point
  // at it (after their lines there, or whenever it's hovered); then they go back to their ledge.
  const cta = { el: null, hoverAt: -1, until: 0, phase: "off", next: 0, pending: 0 };
  function ctaRect() {
    const el = document.querySelector("[data-host-cta]");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  }
  /* ---------------------------------------------------- the contact form */
  // Field by field: both hosts stand on the field's line, one asks for it, and they move on only once
  // it's filled in properly (a valid email, a mobile number with the country code). Then the button.
  const FIELDS = [
    { name: "name", ask: "Let's start with your name. Type it right here.", ok: (v) => v.trim().length >= 2 },
    {
      name: "email",
      ask: "Now your email address, please.",
      bad: "Hmm, that email doesn't look right. Could you check it?",
      ok: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()),
    },
    {
      name: "phone",
      ask: "Your mobile number, with the country code, like +91 98765 43210.",
      bad: "Please add the country code, like +91, and the full mobile number.",
      ok: (v) => /^\+\d{1,3}\d{7,12}$/.test(v.replace(/[\s-]/g, "")),
    },
    { name: "city", ask: "Which city is your home in?", ok: (v) => v.trim().length >= 2 },
    { name: "projectType", ask: "And what kind of project is it? Pick one here.", ok: (_v, el) => el.dataset.hostTouched === "1" },
  ];
  const form = { active: false, pending: 0, step: 0, said: false, askAt: 0, lastBad: "", reminded: false };
  const fieldInputAt = {};
  const onFieldInput = (e) => {
    const el = e.target;
    if (!(el instanceof HTMLElement) || !el.closest("[data-host-section='contact']")) return;
    const n = el.getAttribute("name");
    if (!n) return;
    fieldInputAt[n] = clock;
    if (el.tagName === "SELECT") el.dataset.hostTouched = "1";
  };
  document.addEventListener("input", onFieldInput, true);
  document.addEventListener("change", onFieldInput, true);
  const fieldEl = (name) => document.querySelector(`[data-host-section="contact"] [name="${name}"]`);
  const firstOpen = (from) => {
    for (let i = from; i < FIELDS.length; i++) {
      const el = fieldEl(FIELDS[i].name);
      if (el && !FIELDS[i].ok(el.value, el)) return i;
    }
    return FIELDS.length;
  };
  function formGoals() {
    const el = fieldEl(FIELDS[form.step].name);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const px = pagePx();
    const y = r.bottom + scrollY;
    const speaker = form.step % 2 ? S : G;
    const other = speaker === G ? S : G;
    // Standing on the field's line at its right end, so what you type stays in view.
    speaker.pgGoal = { x: clamp(r.right - px * 0.3, r.left + px * 0.4, vp.w - px * 0.5), y };
    other.pgGoal = { x: clamp(r.right - px * 1.05, r.left + px * 0.4, vp.w - px * 0.5), y };
    form.speaker = speaker;
    form.said = false;
    form.reminded = false;
    return true;
  }
  function endForm() {
    form.active = false;
    for (const m of GUIDES) {
      m.cta = false;
      m.gest = null;
      m.lookAt = null;
      hush(m);
    }
  }
  function runForm() {
    if (!form.active && form.pending && clock > form.pending) {
      if (regionWanted() !== "page" || talkedSection?.id !== "contact") form.pending = 0;
      else if (GUIDES.every((m) => m.at?.k === "pg" && !m.hop && !m.jump && !m.climb)) {
        form.pending = 0;
        endPresentation();
        sectionTalk = null;
        form.step = firstOpen(0);
        if (form.step >= FIELDS.length) {
          cta.pending = clock + 0.2;
          return;
        }
        for (const m of GUIDES) {
          m.cta = true;
          hush(m);
        }
        form.active = formGoals();
        if (!form.active) endForm();
      }
    }
    if (!form.active) return;
    if (regionWanted() !== "page") return endForm();
    const f = FIELDS[form.step];
    const el = fieldEl(f.name);
    if (!el) return endForm(); // the enquiry was sent
    const P = form.speaker, L = P === G ? S : G;
    const r = el.getBoundingClientRect();
    const tg = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    if (!form.said) {
      if (!GUIDES.every(arrived)) return;
      form.said = true;
      form.askAt = clock;
      form.lastBad = "";
      say(P, f.ask, 6, "present");
      gesture(P, "present", 6, tg);
      P.lookAt = tg;
      listen(L, P, 4);
      return;
    }
    if (f.ok(el.value, el)) {
      // Done: on to the next field that still needs filling, or to the button.
      form.step = firstOpen(form.step + 1);
      for (const m of GUIDES) {
        hush(m);
        m.gest = null;
        m.lookAt = null;
      }
      if (form.step >= FIELDS.length) {
        form.active = false;
        for (const m of GUIDES) m.cta = false;
        cta.pending = clock + 0.2; // to the button as soon as both are standing
      } else formGoals();
      return;
    }
    const typedPause = clock - (fieldInputAt[f.name] ?? -99) > 1.8;
    const left = document.activeElement !== el;
    if (f.bad && el.value.trim() && (typedPause || left) && el.value !== form.lastBad) {
      form.lastBad = el.value;
      say(P, f.bad, 4.5, "present");
      listen(L, P, 3);
    } else if (!el.value.trim() && !form.reminded && clock - form.askAt > 14) {
      form.reminded = true;
      say(P, f.ask, 5, "present");
    }
  }

  function startCta(reason) {
    if (form.active) return;
    if (cta.phase !== "off" || clock < cta.next || REDUCED) return;
    if (regionWanted() !== "page" || !GUIDES.every((m) => m.at?.k === "pg" && !m.hop && !m.jump && !m.climb)) return;
    const r = ctaRect();
    if (!r) return;
    endPresentation();
    sectionTalk = null;
    cta.phase = "go";
    cta.spoke = false;
    cta.started = clock;
    cta.until = Infinity;
    // G on the left of the button, S on the right; they climb down to its line, then walk over.
    const px = pagePx();
    const y = r.bottom + scrollY;
    let gx = r.left - px * 0.55, sx = r.right + px * 0.55;
    if (gx < px * 0.5 + 8) {
      gx = r.right + px * 0.55;
      sx = r.right + px * 1.45;
    }
    G.pgGoal = { x: gx, y };
    S.pgGoal = { x: Math.min(sx, vp.w - px * 0.5 - 8), y };
    for (const m of GUIDES) {
      m.cta = true;
      hush(m);
      m.gest = null;
    }
  }
  function runCta() {
    if (cta.phase === "off" && cta.pending && clock > cta.pending) {
      // Still on the contact section: go now (retries until both hosts have finished moving).
      if (regionWanted() !== "page" || talkedSection?.id !== "contact") cta.pending = 0;
      else {
        cta.next = 0;
        startCta("contact");
        if (cta.phase === "go") cta.pending = 0;
      }
    }
    if (cta.phase !== "go") return;
    const leave = () => {
      cta.phase = "off";
      cta.next = clock + 8;
      for (const m of GUIDES) {
        m.cta = false;
        m.gest = null;
        m.lookAt = null;
        hush(m);
      }
    };
    if (regionWanted() !== "page" || clock - cta.started > 25) return leave();
    const r = ctaRect();
    const tg = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    if (!cta.spoke) {
      if (!GUIDES.every(arrived)) return;
      cta.spoke = true;
      cta.until = clock + 9;
      for (const m of GUIDES) {
        gesture(m, "present", 9, tg);
        m.lookAt = tg;
      }
      say(G, "Just tap Request a consultation, and you're all set!", 4.2, "present");
      listen(S, G, 4.2);
      setTimeout(() => {
        if (disposed || !S.cta) return;
        say(S, "A designer will call you back to plan your home together.", 3.8, "raiseTalk");
        listen(G, S, 3.8);
      }, 4400);
    }
    if (tg) for (const m of GUIDES) if (m.gest === "present") m.gestTarget = tg;
    const hovering = cta.el && clock - cta.hoverAt < 0.2;
    if (hovering) cta.until = Math.max(cta.until, clock + 2.5);
    if (clock > cta.until) leave(); // back up to the ledge (page mode sets their goals again)
  }

  function update(dt) {
    if (disposed) return;
    clock += dt;
    scrollY = window.scrollY;
    stageTop = house.stageTop();
    if (!G) return;
    const want = regionWanted();

    if (want === "landing") landing(dt);
    else if (want === "house") houseMode(dt);
    else pageMode(dt);
    runForm();
    runCta();

    for (const m of GUIDES) step(m, dt);
    for (const m of GUIDES) placeBubble(m);
    renderer.render(scene, cam);
  }

  /* -------------------------------------------------------------- landing */
  function landing(dt) {
    const st = house.st;
    for (const m of active()) {
      if (m.region === "house" && !m.hop) {
        // Back to the top: hop out of the house onto the landing.
        const hs = heroSpot(m);
        startHop(m, { k: "stage", x: hs.x, y: hs.y }, { relStage: true });
        m.region = "landing";
      } else if (m.region === "page" && !m.hop) {
        const hs = heroSpot(m);
        startHop(m, { k: "stage", x: hs.x, y: hs.y }, { fast: true });
        m.region = "landing";
      }
    }
    if (!intro.done) runIntro(dt);
    else {
      // After the introductions: follow the cursor along their side of the heading.
      const p = house.pointer;
      const fresh = p.has && clock - p.lastMove < 5;
      for (const m of active()) {
        if (m.at?.k !== "stage" || m.hop) continue;
        const hs = heroSpot(m);
        let gx = hs.x;
        if (fresh && !REDUCED) {
          const half = (vp.wide ? Math.max(70, (m.kind === "G" ? heroRect.left : vp.w - heroRect.right) - 110) : vp.w * 0.2);
          gx = clamp(p.x, hs.x - half, hs.x + half);
          gx = clamp(gx, m.px * 0.45 + 12, vp.w - m.px * 0.45 - 12);
        }
        if (Math.abs(gx - m.gsx) > 30) m.gsx = gx;
        m.gsy = hs.y;
        m.lookAt = fresh ? { x: p.x, y: p.y } : null;
      }
    }
  }

  function runIntro(dt) {
    const st = house.st;
    intro.t += dt;
    const t = intro.t;
    switch (intro.stage) {
      case "wait":
        if (st.draw >= 1) {
          intro.stage = "jumpG";
          intro.t = 0;
          for (const m of GUIDES) {
            m.region = "landing";
            m.px = heroPx();
            m.at = null; // off stage until his jump
          }
          enterJump(G);
        }
        break;
      case "jumpG":
        // G lands, turns to the room; a beat later S jumps in from the other side.
        if (!G.sjump && t > 0.4 && !S.at) enterJump(S);
        if (S.at && !S.sjump && !G.sjump) {
          intro.stage = "hi";
          intro.t = 0;
          clipAct(G, "wave", 3.4);
          clipAct(S, "wave", 3.4);
          say(G, INTRO.hi, 2.6);
          setTimeout(() => !disposed && intro.stage === "hi" && say(S, INTRO.hi, 2.4), 350);
          G.lookAt = S.lookAt = null;
        }
        break;
      case "hi":
        if (t > 3.0) {
          intro.stage = "introG";
          intro.t = 0;
          say(G, INTRO.G, readTime(INTRO.G), "present");
          listen(S, G, readTime(INTRO.G));
        }
        break;
      case "introG":
        if (t > readTime(INTRO.G) + 0.2) {
          intro.stage = "introS";
          intro.t = 0;
          hush(G);
          say(S, INTRO.S, readTime(INTRO.S) + 1.5, "raiseTalk");
          listen(G, S, readTime(INTRO.S));
        }
        break;
      case "introS":
        if (t > readTime(INTRO.S) + 0.4) {
          intro.stage = "done";
          intro.done = true;
          for (const m of GUIDES) m.lookAt = null;

        }
        break;
    }
  }
  /** Jump onto the landing from just off his edge of the screen (G from the left, S from the right). */
  function enterJump(m) {
    const hs = heroSpot(m);
    const px = heroPx();
    const fromX = m.kind === "G" ? -px * 0.7 : vp.w + px * 0.7;
    m.sx = m.gsx = hs.x;
    m.sy = m.gsy = hs.y;
    m.at = { k: "stage" };
    m.sjump = makeJump(m, fromX, hs.y - px * 0.15, hs.x, hs.y, px * 0.75);
    m.sjump.crouch = 0.05; // already in the air as he comes into view
  }

  /** While the other talks: stand and watch him, and clap when he finishes his line. */
  function listen(m, speaker, seconds) {
    m.listenTo = speaker;
    m.listenUntil = clock + seconds;
    m.clapAt = clock + Math.max(0.3, seconds - 1.6);
    m.clapUntil = m.clapAt + 1.5;
  }

  /* ---------------------------------------------------------------- house */
  function houseMode(dt) {
    const st = house.st;
    intro.done = true; // scrolled in: the introductions are over
    for (const m of active()) {
      if (m.hop) continue;
      if (m.region === "none" || (m.region === "landing" && (m.at?.k === "stage" || !m.at))) {
        // Hop from the landing into the room (crouch, arms-up leap, land).
        homeIn(m, _goal);
        const fromEdge = m.region === "none" || !m.at || m.sjump; // not on the landing yet: run in from the side
        m.sjump = null;
        if (fromEdge) {
          // Not on stage yet: come running in from the side of the room.
          house.cameraRight(_r);
          m.wx = _goal.x + _r.x * m.side * 3.2;
          m.wz = _goal.z + _r.z * m.side * 3.2;
          house.clampRoom(_goal, house.stops[st.stop].room);
          m.gx = _goal.x;
          m.gz = _goal.z;
          m.at = { k: "world" };
          m.boost = 1;
        } else {
          startHop(m, { k: "world", x: _goal.x, z: _goal.z }, { relStage: true });
          if (m === S) m.hop.dur.crouch += 0.15; // S a beat behind G
        }
        m.region = "house";
        hush(m);
      } else if (m.region === "page" && m.at?.k === "pg" && clock < nav.top) {
        // Back to the top: one jump up into the house.
        homeIn(m, _goal);
        startHop(m, { k: "world", x: _goal.x, z: _goal.z }, {});
        m.region = "house";
      } else if (m.region === "page" && m.at?.k === "pg") {
        // Climb back up the page to the first ledge, then hop up into the house.
        m.pgGoal = { x: lane(m.kind, 0), y: sections[0].top };
        if (arrived(m)) {
          homeIn(m, _goal);
          startHop(m, { k: "world", x: _goal.x, z: _goal.z }, {});
          if (m === S) m.hop.dur.crouch += 0.2;
          m.region = "house";
        }
      }
    }

    if (st.stop !== lastStop) {
      // New room: both run there through the house, and any presentation ends.
      lastStop = st.stop;
      endPresentation();
      for (const m of active()) if (m.at?.k === "world" && !m.hop) {
        homeIn(m, _goal);
        m.gx = _goal.x;
        m.gz = _goal.z;
        m.boost = 1;
      }
    }

    // What to present: a clicked piece, or one hovered for a moment.
    const hovered = st.inRoom ? st.hovered : null;
    if (hovered !== hoverItem) {
      hoverItem = hovered;
      hoverSince = clock;
      if (hovered !== doneItem) doneItem = null;
    }
    let cand = st.selected && st.inRoom ? st.selected : hoverItem && clock - hoverSince > 0.28 ? hoverItem : null;
    if (cand && cand === doneItem && !st.selected) cand = null; // already told you about this one
    if (GUIDES.some((m) => m.cta)) cand = null;
    if (cand && cand !== pres.item && (!pres.item || clock - pres.t > 1.4 || st.selected === cand)) startPresentation(cand);
    runPresentation();

    if (!pres.item && st.inRoom) {
      // Follow the cursor (or the last tap) lazily, staying in the room.
      const fresh = clock - st.followAt < 6;
      const rect = house.stops[st.stop].room;
      house.cameraRight(_r);
      for (const m of active()) {
        if (m.at?.k !== "world" || m.hop) continue;
        if (fresh) {
          // Either side of the cursor, a good arm's length apart.
          _goal.set(st.follow.x + _r.x * m.side * 1.0, 0, st.follow.z + _r.z * m.side * 1.0);
          house.clampRoom(_goal, rect);
        } else homeIn(m, _goal);
        if (Math.hypot(_goal.x - m.gx, _goal.z - m.gz) > 0.3) {
          m.gx = _goal.x;
          m.gz = _goal.z;
        }
        m.lookAt = house.pointer.has && clock - house.pointer.lastMove < 4 ? { x: house.pointer.x, y: house.pointer.y } : null;
      }
    }
  }

  function startPresentation(it) {
    endPresentation();
    const presenter = lastPresenter === G ? S : G;
    const listener = presenter === G ? S : G;
    lastPresenter = presenter;
    pres.item = it;
    pres.presenter = presenter;
    pres.listener = listener;
    pres.started = false;
    pres.t = clock;
    // The presenter takes the side of the piece nearer him; the listener goes to the other side.
    itemView(it, _iv);
    const lat = presenter.x < _iv.x ? -1 : 1;
    salesSpot(it, lat, _goal);
    presenter.gx = _goal.x;
    presenter.gz = _goal.z;
    presenter.boost = 1;
    salesSpot(it, -lat, _goal, 0.15);
    listener.gx = _goal.x;
    listener.gz = _goal.z;
    listener.boost = 1;
    for (const m of GUIDES) {
      hush(m);
      m.gest = null;
    }
  }
  function endPresentation() {
    if (!pres.item) return;
    for (const m of GUIDES) {
      hush(m);
      m.gest = null;
      m.listenTo = null;
      m.nodUntil = 0;
    }
    pres.item = null;
  }
  const _iv = { x: 0, y: 0 };
  function runPresentation() {
    if (!pres.item) return;
    const it = pres.item;
    const P = pres.presenter, L = pres.listener;
    itemView(it, _iv);
    if (!pres.started) {
      const arrived = Math.hypot(P.gx - P.wx, P.gz - P.wz) < 0.15;
      if (!arrived && clock - pres.t < 3) return;
      pres.started = true;
      const line = it.lines[P.kind];
      const dur = readTime(line) + 0.6;
      say(P, line, dur, "present");
      gesture(P, "present", dur, { x: _iv.x, y: _iv.y });
      listen(L, P, dur);
      pres.until = clock + dur + 1.2;
    }
    if (P.gest === "present") P.gestTarget = { x: _iv.x, y: _iv.y };
    P.lookAt = { x: _iv.x, y: _iv.y };
    if (clock > pres.until) {
      // A small reaction from the listener, each in his own way, then back to following.
      doneItem = it;
      endPresentation();
      house.st.selected = null;
      house.onDeselect?.();
    }
  }

  /* ----------------------------------------------------------------- page */
  function bestPerch() {
    const px = pagePx();
    let best = null, bestD = Infinity;
    for (const p of perches) {
      const y = p.top - scrollY;
      const lo = HEADER + px + 10, hi = vp.h - 24;
      const d = y < lo ? lo - y + 400 : y > hi ? y - hi + 200 : Math.abs(y - vp.h * 0.8);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }
  /** Standing still at his goal on the page (not climbing, not walking). */
  function arrived(m) {
    const g = m.pgGoal;
    return m.at?.k === "pg" && !m.hop && !m.jump && !m.climb && !m.route?.length && (!g || (Math.abs(m.pgY - g.y) < 3 && Math.abs(m.pgX - g.x) < 4));
  }

  function pageMode(dt) {
    if (nav.target && clock > nav.until && GUIDES.every((m) => arrived(m))) nav.target = null;
    const target = nav.target || bestPerch();
    if (!target) return;
    for (const m of active()) {
      if (m.region !== "page") {
        if (m.hop) continue;
        // Leaving the house: hop down onto the first ledge, into his own lane.
        m.region = "page";
        endPresentation();
        const t0 = nav.target; // straight to the chosen section, or onto the first ledge
        startHop(m, { k: "pg", x: lane(m.kind, t0 ? t0.i : 0), pageY: t0 ? t0.top : sections[0].top }, { relStage: m.at?.k === "world" || m.at?.k === "stage" });
        if (m === S) m.hop.dur.crouch += 0.2; // S a beat behind G
      }
    }
    pageTarget = target;
    for (const m of active()) if (m.at?.k === "pg") m.pgGoal = { x: lane(m.kind, target.i), y: target.top };

    // Arriving at a new section: they present it, one after the other.
    const both = !GUIDES.some((m) => m.cta) && GUIDES.every((m) => arrived(m) && m.pgGoal?.y === target.top);
    const sec = target.section;
    if (both && sec !== talkedSection) {
      talkedSection = sec;
      sectionTalk = { sec, i: 0, next: clock + 0.3 };
    }
    runSectionTalk();
    runPageHover();
  }



  function runSectionTalk() {
    const t = sectionTalk;
    if (!t || clock < t.next) return;
    const lines = t.sec.lines;
    if (t.i >= lines.length) {
      sectionTalk = null;
      const btn = t.sec.el.querySelector("[data-host-point]");
      if (btn) {
        // The host standing nearer the button points it out and asks; the other watches.
        const r = btn.getBoundingClientRect();
        const bx = r.left + r.width / 2;
        const near = Math.abs(G.x - bx) <= Math.abs(S.x - bx) ? G : S;
        const other = near === G ? S : G;
        const text = btn.dataset.hostPoint;
        const dur = readTime(text);
        say(near, text, dur, "present");
        gesture(near, "present", dur, { x: bx, y: r.top + r.height / 2 });
        near.lookAt = { x: bx, y: r.top + r.height / 2 };
        setTimeout(() => (near.lookAt = null), dur * 1000);
        listen(other, near, dur);
      }
      if (t.sec.id === "contact") form.pending = clock + 0.4; // walk them through the form, field by field
      return;
    }
    const line = lines[t.i];
    const speaker = line.who === "G" ? G : S;
    const other = speaker === G ? S : G;
    const dur = readTime(line.text);
    say(speaker, line.text, dur, "present");
    hush(other);
    const c = t.sec.content;
    const tg = c ? { x: c.cx, y: c.cy - scrollY } : { x: vp.w * 0.4, y: vp.h * 0.6 };
    gesture(speaker, "present", dur, tg);
    speaker.presentPage = c;
    listen(other, speaker, dur);
    t.i++;
    t.next = clock + dur + 0.25;
  }

  function runPageHover() {
    if (GUIDES.some((m) => m.cta)) return;
    if (!pageHover || pageHover === pageHoverDone || clock - pageHoverAt < 0.3 || sectionTalk) return;
    if (!GUIDES.every(arrived)) return;
    pageHoverDone = pageHover;
    const text = pageHover.dataset.hostTarget;
    if (!text) return;
    const presenter = lastPresenter === G ? S : G;
    lastPresenter = presenter;
    const other = presenter === G ? S : G;
    const r = pageHover.getBoundingClientRect();
    const dur = readTime(text);
    say(presenter, text, dur, "present");
    hush(other);
    gesture(presenter, "present", dur, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    listen(other, presenter, dur);
  }
  const onOver = (e) => {
    const c = e.target instanceof Element ? e.target.closest("[data-host-cta]") : null;
    if (c) {
      cta.el = c;
      cta.hoverAt = clock;
      startCta("hover");
    }
    const el = e.target instanceof Element ? e.target.closest("[data-host-target]") : null;
    if (el && el !== pageHover) {
      pageHover = el;
      pageHoverAt = clock;
    }
  };
  document.addEventListener("pointerover", onOver, { passive: true });
  const onNavClick = (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href*="#"]') : null;
    if (!a || a.closest(".host-layer")) return;
    const id = a.getAttribute("href").split("#")[1];
    if (!id) return;
    const el = document.getElementById(id);
    const sec = el && sections.find((x) => x.el === el);
    if (sec) {
      nav.target = perches[sections.indexOf(sec)];
      nav.until = clock + 3;
    } else if (id === "journey" || id === "top") nav.top = clock + 6;
  };
  document.addEventListener("click", onNavClick, true);
  const onNavJump = () => (nav.top = clock + 6);
  window.addEventListener("aganira:nav-jump", onNavJump);
  // Where the cursor is, for the hosts' eyes (they follow it everywhere on the page).
  const cursor = { x: 0, y: 0, at: 0, has: false };
  const onCursor = (e) => {
    cursor.x = e.clientX;
    cursor.y = e.clientY;
    cursor.at = performance.now();
    cursor.has = true;
  };
  window.addEventListener("pointermove", onCursor, { passive: true });
  const onCtaMove = (e) => {
    if (cta.el && e.target instanceof Element && e.target.closest("[data-host-cta]")) cta.hoverAt = clock;
  };
  document.addEventListener("pointermove", onCtaMove, { passive: true });

  /* ---------------------------------------------------------- page jumping */
  // Between sections the hosts jump from paragraph to paragraph, landing on the top edge of each one.
  // Each jump follows the jump animation's own timing: the crouch (0 to 0.55 s), the moment the feet
  // leave the ground, the flight (to 1.12 s), the landing crouch and recovery (to 1.45 s). The body
  // only travels during the flight, so the push-off and the landing happen with the feet planted.
  const J = { take: 0.55, land: 1.12, end: 1.45 };

  /**
   * The way from where he stands to his goal. Going down: jumps from paragraph to paragraph. Going up:
   * he climbs the wall from one section's bottom edge to the next one up (diagonally, swapping sides),
   * except out of the Contact section, where he jumps up to the section above first.
   */
  function planAll(m, goal) {
    if (goal.y >= m.pgY - 3) return planRoute(m.pgX, m.pgY, goal);
    const steps = [];
    let x = m.pgX, y = m.pgY;
    const n = perches.length;
    const contactTop = sections[n - 1].top;
    if (y > contactTop + 4) {
      // In the Contact section: jump up to its top edge (the bottom of the section above).
      const up = perches[n - 2];
      if (goal.y >= up.top - 3) return planRoute(x, y, goal);
      const pre = planRoute(x, y, { x: lane(m.kind, up.i), y: up.top });
      steps.push(...pre);
      x = lane(m.kind, up.i);
      y = up.top;
    }
    // Section ends above him, nearest first: each section's bottom edge, then the house's edge.
    const ends = [...perches.map((p) => ({ y: p.top, i: p.i })), { y: sections[0].top, i: 0 }].filter((e) => e.y < y - 3 && e.y >= goal.y - 3).sort((a, b) => b.y - a.y);
    for (const e of ends) {
      const last = Math.abs(e.y - goal.y) <= 3;
      steps.push({ x: last ? goal.x : lane(m.kind, e.i), y: e.y, mode: "climb" });
    }
    if (!ends.length) return planRoute(x, y, goal);
    return steps;
  }

  /** The platforms to jump across, from (fromX, fromY) to his goal (page coordinates). */
  function planRoute(fromX, fromY, goal) {
    const m = { pgX: fromX, pgY: fromY };
    const px = pagePx();
    const dir = goal.y > m.pgY ? 1 : -1;
    const maxStep = dir > 0 ? px * 2.2 : px * 1.15; // drops can be bigger than jumps up
    const minStep = px * 0.22;
    const reach = px * 2.6;
    const route = [];
    let cx = m.pgX, cy = m.pgY;
    for (let n = 0; n < 40; n++) {
      const left = (goal.y - cy) * dir;
      if (left <= maxStep) {
        const x = Math.abs(goal.x - cx) <= reach ? goal.x : cx + Math.sign(goal.x - cx) * reach;
        route.push({ x, y: goal.y });
        break;
      }
      let best = null, bestScore = -Infinity;
      const want = cx + clamp(goal.x - cx, -reach * 0.8, reach * 0.8);
      for (const p of platforms) {
        const d = (p.top - cy) * dir;
        if (d < minStep || d > maxStep || (p.top - goal.y) * dir >= 0) continue;
        const x = clamp(want, p.left + px * 0.3, p.right - px * 0.3);
        if (Math.abs(x - cx) > reach) continue;
        const score = d - Math.abs(x - goal.x) * 0.12 - Math.abs(x - cx) * 0.05;
        if (score > bestScore) {
          bestScore = score;
          best = { x, y: p.top };
        }
      }
      if (!best) {
        // Nothing in reach: take the nearest platform on the way (a longer jump), or straight to the goal.
        for (const p of platforms) {
          const d = (p.top - cy) * dir;
          if (d < minStep || (p.top - goal.y) * dir >= 0) continue;
          if (!best || d < (best.y - cy) * dir) best = { x: clamp(want, p.left + px * 0.3, p.right - px * 0.3), y: p.top };
        }
        if (!best) {
          route.push({ x: goal.x, y: goal.y });
          break;
        }
      }
      route.push(best);
      cx = best.x;
      cy = best.y;
    }
    return route;
  }

  function makeJump(m, fromX, fromY, toX, toY, arc) {
    const px = m.px;
    const dist = Math.hypot(toX - fromX, toY - fromY);
    const k = clamp(Math.sqrt(dist / (px * 1.4)), 0.85, 1.45); // longer jumps hang a little longer
    const up = Math.max(0, fromY - toY);
    return {
      fromX, fromY, toX, toY, t: 0, x: fromX, y: fromY,
      air: (J.land - J.take) * k,
      crouch: J.take * (m === G ? 0.62 : 0.72), // G is the nimbler one
      recover: (J.end - J.land) * (m === G ? 0.85 : 1),
      arc: arc ?? px * 0.32 + up * 0.55,
    };
  }
  function startJump(m, to) {
    m.jump = makeJump(m, m.pgX, m.pgY, to.x, to.y);
  }

  /** Advances a jump; returns the clip time to show. */
  function updateJump(m, dt, j = m.jump, onPage = true) {
    j.t += dt;
    const off = onPage && ((m.y < -m.px * 2 && j.toY - scrollY < -m.px * 2) || (m.y > vp.h + m.px * 2 && j.toY - scrollY > vp.h + m.px * 2));
    if (off || REDUCED) j.t = j.crouch + j.air + j.recover; // out of view: no need to animate it
    if (j.t < j.crouch) {
      j.x = j.fromX;
      j.y = j.fromY;
      return (j.t / j.crouch) * J.take;
    }
    if (j.t < j.crouch + j.air) {
      const u = (j.t - j.crouch) / j.air;
      j.x = lerp(j.fromX, j.toX, u);
      j.y = lerp(j.fromY, j.toY, u) - j.arc * 4 * u * (1 - u);
      return J.take + u * (J.land - J.take);
    }
    j.x = j.toX;
    j.y = j.toY;
    const v = (j.t - j.crouch - j.air) / j.recover;
    if (v >= 1) {
      j.done = true;
      return J.end;
    }
    return J.land + v * (J.end - J.land);
  }

  /** Climbing the first section's wall: hang from the edge and climb down, or grab, climb up and pull over. */
  function updateClimb(m, dt) {
    const c = m.climb;
    const px = m.px;
    c.t += dt;
    const k = (dur) => clamp(c.t / dur);
    const off = (m.y < -px * 1.5 || m.y > vp.h + px * 1.5) && (c.toY - scrollY < -px * 1.5 || c.toY - scrollY > vp.h + px * 1.5);
    if (off) {
      // Out of view: skip ahead, so they're there when the visitor arrives.
      m.pgY = c.toY;
      m.climb = null;
      return;
    }
    // Keep up with the visitor: the further behind, the faster he climbs.
    const behind = Math.abs((m.pgGoal?.y ?? c.toY) - m.pgY);
    const hurry = clamp(1 + behind / (vp.h * 0.5), 1, 4);
    c.t += dt * (hurry - 1); // the grab, pull and landing play faster too
    const v = px * (m === G ? 2.0 : 1.7) * hurry;
    const step = (phase) => {
      c.phase = phase;
      c.t = 0;
    };
    if (REDUCED) {
      m.pgY = c.toY;
      m.climb = null;
      return;
    }
    switch (c.phase) {
      case "over": // lower himself until hanging from the edge by his hands
        m.pgY = c.y0 + smooth(k(0.45)) * px * 0.95;
        if (k(0.45) >= 1) step("climb");
        break;
      case "grab": // jump and grab the wall
        m.pgY = c.y0 - smooth(k(0.45)) * px * 0.25;
        if (k(0.45) >= 1) step("climb");
        break;
      case "climb":
        {
          // Drift sideways in step with the climb, so he ends up on his new side.
          const remY = c.dir === "down" ? c.toY - m.pgY : m.pgY - (c.toY + px * 0.95);
          const stepY = Math.min(Math.max(remY, 0), v * dt);
          if (c.toX !== undefined && Math.abs(c.toX - m.pgX) > 0.5) m.pgX += remY > 1 ? (c.toX - m.pgX) * (stepY / remY) : c.toX - m.pgX;
        }
        if (c.dir === "down") {
          m.pgY = Math.min(c.toY, m.pgY + v * dt);
          if (m.pgY >= c.toY) step("land");
        } else {
          m.pgY = Math.max(c.toY + px * 0.95, m.pgY - v * dt);
          if (m.pgY <= c.toY + px * 0.95) {
            c.y0 = m.pgY;
            step("pull");
          }
        }
        break;
      case "pull": // hands on the edge: pull up and over
        if (c.toX !== undefined) m.pgX = c.toX;
        m.pgY = lerp(c.y0, c.toY, smooth(k(0.55)));
        if (k(0.55) >= 1) step("land");
        break;
      case "land":
        m.pgY = c.toY;
        if (k(0.25) >= 1) m.climb = null;
        break;
    }
  }

  function pgMove(m, dt) {
    const g = m.pgGoal;
    const px = m.px;
    let vx = 0, vy = 0;
    const x0 = m.pgX, y0 = m.pgY;
    if (m.jump) {
      const behind = Math.abs((g?.y ?? m.jump.toY) - m.pgY);
      m.jumpClipT = updateJump(m, dt * (m.jump.leap ? 1 : clamp(1 + behind / (vp.h * 0.8), 1, 2.5)));
      m.pgX = m.jump.x;
      m.pgY = m.jump.y;
      if (m.jump.done) m.jump = null;
    } else if (m.climb) {
      updateClimb(m, dt);
    } else if (g) {
      const key = `${Math.round(g.x)},${Math.round(g.y)}`;
      if (m.routeKey !== key) {
        m.routeKey = key;
        if (nav.target && Math.abs(g.y - nav.target.top) < 3 && Math.abs(g.y - m.pgY) > 3) m.route = [{ x: g.x, y: g.y, mode: "leap" }]; // from the nav bar: one jump
        else m.route = Math.abs(g.y - m.pgY) > 3 ? planAll(m, g) : [];
        if (m.route.length) {
          // Setting off for another section: stop talking, and drop the old section's lines.
          hush(m);
          m.gest = null;
          m.listenTo = null;
          if (sectionTalk && sectionTalk.sec.top !== g.y) sectionTalk = null;
        }
        m.waitUntil = clock + (m === S ? 0.45 : 0); // S follows G a beat behind
      }
      if (clock < (m.waitUntil ?? 0)) return { vx: 0, vy: 0 };
      const next = m.route?.[0];
      if (next && (Math.abs(next.y - m.pgY) > 3 || Math.abs(next.x - m.pgX) > px * 1.2)) {
        m.route.shift();
        if (next.mode === "climb") m.climb = { dir: next.y > m.pgY ? "down" : "up", phase: next.y > m.pgY ? "over" : "grab", t: 0, y0: m.pgY, toY: next.y, toX: next.x };
        else if (next.mode === "leap") {
          const dy = Math.abs(next.y - m.pgY);
          m.jump = makeJump(m, m.pgX, m.pgY, next.x, next.y, m.px * 0.9 + Math.min(dy, vp.h) * 0.12);
          m.jump.leap = true;
          m.jump.air = clamp(0.6 + dy / 2500, 0.7, 1.1);
          m.jumpClipT = 0;
        } else {
          startJump(m, next);
          m.jumpClipT = 0;
        }
      } else {
        if (next) m.route.shift();
        if (Math.abs(g.x - m.pgX) > 2 && Math.abs(g.y - m.pgY) <= 3) {
          // Walk (or run, when far) along the ledge.
          const d = g.x - m.pgX;
          const sp = REDUCED ? 1e9 : Math.min(px * (Math.abs(d) > px * 1.6 ? 3.0 : 1.2), Math.max(px * 0.6, Math.abs(d) * 4));
          m.pgX += Math.sign(d) * Math.min(Math.abs(d), sp * dt);
        }
      }
    }
    vx = (m.pgX - x0) / Math.max(dt, 1e-3);
    vy = (m.pgY - y0) / Math.max(dt, 1e-3);
    return { vx, vy };
  }

  /* ------------------------------------------------------- per-host frame */
  function step(m, dt) {
    let prevX = m.x, prevY = m.y;
    let ownVX = 0, ownVY = 0;
    if (m.hop) {
      updateHop(m, dt);
      ownVX = (m.x - prevX) / Math.max(dt, 1e-3);
    } else if (m.at?.k === "stage" && m.sjump) {
      // Jumping onto the landing.
      const x0 = m.sx;
      m.jumpClipT = updateJump(m, dt, m.sjump, false);
      m.sx = m.sjump.x;
      m.sy = m.sjump.y;
      ownVX = (m.sx - x0) / Math.max(dt, 1e-3);
      if (m.sjump.done) m.sjump = null;
      m.px = heroPx();
      m.x = m.sx;
      m.y = m.sy + stageTop;
    } else if (m.at?.k === "stage") {
      // Landing: running in screen space.
      const dx = m.gsx - m.sx, dy = m.gsy - m.sy;
      const d = Math.hypot(dx, dy);
      const sp = REDUCED ? 1e9 : Math.min(m.px * (intro.stage === "run" ? 3.2 : d > m.px * 1.2 ? 3.0 : 1.1), Math.max(m.px * 0.6, d * 5));
      if (d > 0.5) {
        const st = Math.min(d, sp * dt);
        m.sx += (dx / d) * st;
        m.sy += (dy / d) * st;
        ownVX = ((dx / d) * st) / Math.max(dt, 1e-3);
        ownVY = ((dy / d) * st) / Math.max(dt, 1e-3);
      }
      m.px = damp(m.px, heroPx(), 6, dt);
      m.x = m.sx;
      m.y = m.sy + stageTop;
    } else if (m.at?.k === "world") {
      // In the house: running on the floor, around furniture and through doorways only.
      const key = `${m.gx.toFixed(2)},${m.gz.toFixed(2)}`;
      if (m.navKey !== key && house.findPath) {
        m.navKey = key;
        m.nav = Math.hypot(m.gx - m.wx, m.gz - m.wz) > 0.08 ? house.findPath(m.wx, m.wz, m.gx, m.gz) : [];
      }
      while (m.nav?.length > 1 && Math.hypot(m.nav[0].x - m.wx, m.nav[0].z - m.wz) < 0.15) m.nav.shift();
      const wp = m.nav?.[0] ?? { x: m.gx, z: m.gz };
      let pathLeft = 0;
      if (m.nav?.length) {
        pathLeft = Math.hypot(m.nav[0].x - m.wx, m.nav[0].z - m.wz);
        for (let k = 1; k < m.nav.length; k++) pathLeft += Math.hypot(m.nav[k].x - m.nav[k - 1].x, m.nav[k].z - m.nav[k - 1].z);
      }
      const tx = wp.x - m.wx, tz = wp.z - m.wz;
      const d = m.nav?.length > 1 ? Math.max(Math.hypot(tx, tz), pathLeft) : Math.hypot(tx, tz);
      const run = d > 2.0 || m.boost > 0;
      const vmax = REDUCED ? 1e9 : run ? (m.boost ? 4.2 : 3.3) : 1.3;
      const want = d > 0.06 ? Math.min(vmax, Math.max(0.6, d * 2.6)) : 0;
      m.wv = damp(m.wv, want, 6, dt);
      if (d < 0.1) m.boost = 0;
      worldToView(m.wx, m.wz, _v2);
      const seg = Math.hypot(tx, tz);
      if (seg > 0.001) {
        const st = Math.min(seg, m.wv * dt);
        m.wx += (tx / seg) * st;
        m.wz += (tz / seg) * st;
      }
      const other = m === G ? S : G;
      if (other.at?.k === "world") {
        const ox = m.wx - other.wx, oz = m.wz - other.wz, od = Math.hypot(ox, oz);
        if (od < 0.6 && od > 1e-4) {
          const nx = m.wx + (ox / od) * (0.6 - od) * dt * 3, nz = m.wz + (oz / od) * (0.6 - od) * dt * 3;
          if (!house.walkable || house.walkable(nx, nz)) {
            m.wx = nx;
            m.wz = nz;
          }
        }
      }
      worldToView(m.wx, m.wz, _v1);
      ownVX = (_v1.x - _v2.x) / Math.max(dt, 1e-3);
      ownVY = (_v1.y - _v2.y) / Math.max(dt, 1e-3);
      m.x = _v1.x;
      m.y = _v1.y;
      m.px = damp(m.px, _v1.px, 8, dt);
    } else if (m.at?.k === "pg") {
      const v = pgMove(m, dt);
      ownVX = v.vx;
      ownVY = m.wall ? 0 : v.vy;
      m.x = m.pgX;
      m.y = m.pgY - scrollY;
      m.px = damp(m.px, pagePx(), 8, dt);
    }

    if (m.gest === "present" && m.presentPage) m.gestTarget = { x: m.presentPage.cx, y: m.presentPage.cy - scrollY };
    const onWall = !!m.climb && m.climb.phase !== "land";
    const jumping = !!m.jump || !!m.sjump;
    if (m.gest !== "present") m.presentPage = null;

    m.vx = damp(m.vx, ownVX, 14, dt);
    m.vy = damp(m.vy, ownVY, 14, dt);
    const speed = Math.hypot(m.vx, m.vy);
    m.speedRel = REDUCED || m.hop || jumping ? 0 : speed / Math.max(40, m.px);
    const visible = !!m.at || !!m.hop;
    m.root.visible = visible && m.y > -m.px * 0.2 && m.y < vp.h + m.px * 1.2 && m.x > -m.px && m.x < vp.w + m.px;

    // Facing: toward travel in three-quarter view (never the back); toward a speaker when listening.
    let yawT = m.side * -0.2;
    if (onWall) {
      yawT = Math.PI; // facing the page, hands on the wall
    } else if (jumping) {
      // Three-quarter toward where he is jumping, so you see his face and the direction.
      const jj = m.jump || m.sjump;
      const dx = jj.toX - jj.fromX;
      yawT = Math.abs(dx) > m.px * 0.25 ? Math.sign(dx) * 0.85 : m.side * -0.2;
    } else if (m.speedRel > 0.25 || (m.hop && Math.abs(m.vx) > 30)) {
      const sideways = Math.abs(m.vx) > 0.3 * Math.abs(m.vy) ? Math.sign(m.vx) : m.lastDir;
      m.lastDir = sideways;
      const towardUs = clamp(m.vy / (speed + 1e-3), 0, 1);
      yawT = sideways * lerp(1.15, 0.55, towardUs);
    } else if (m.gest === "present" && m.gestTarget) {
      yawT = Math.sign(m.gestTarget.x - m.x) * 0.7;
    } else if (m.listenTo && clock < m.listenUntil) {
      yawT = Math.sign(m.listenTo.x - m.x) * 0.5;
    } else if (m.gest === "reach" && m.gestTarget) {
      yawT = Math.sign(m.gestTarget.x - m.x) * 0.6;
    } else if (m.peek) {
      yawT = m.kind === "G" ? 0.5 : -0.5;
    }
    m.yaw = dampAngle(m.yaw, yawT, REDUCED ? 60 : 8, dt);

    // Where the head looks: the speaker, the item, the cursor, or around now and then.
    let lx = null, ly = null;
    if (m.listenTo && clock < m.listenUntil) {
      lx = m.listenTo.x;
      ly = m.listenTo.y - m.listenTo.px * 0.85;
    } else if (m.lookAt) {
      lx = m.lookAt.x;
      ly = m.lookAt.y;
    } else if (cursor.has && performance.now() - cursor.at < 5000) {
      lx = cursor.x;
      ly = cursor.y;
    }
    const headY = m.y - m.px * 0.86;
    let tyaw, tpitch;
    if (lx !== null) {
      tyaw = clamp((lx - m.x) / Math.max(240, vp.w * 0.4), -0.85, 0.85);
      tpitch = clamp((ly - headY) / Math.max(280, vp.h * 0.55), -0.3, 0.4);
    } else {
      if (clock > m.lookAround) {
        m.lookIdle = Math.random() < 0.4 ? { yaw: 0, pitch: 0 } : { yaw: (Math.random() - 0.5) * 1.0, pitch: (Math.random() - 0.4) * 0.2 };
        m.lookAround = clock + 2 + Math.random() * 3;
      }
      tyaw = m.lookIdle.yaw;
      tpitch = m.lookIdle.pitch;
    }
    m.look.yaw = damp(m.look.yaw, tyaw, 7, dt);
    m.look.pitch = damp(m.look.pitch, tpitch, 7, dt);

    // Idle extras, different for each host.
    const idle = !m.hop && m.speedRel < 0.1 && !m.gest && m.clip === "idle" && !m.bubbleOn && !pres.item && !sectionTalk && intro.done;
    if (false && !REDUCED && idle && clock > m.idleNext) {
      const pick = EXTRAS[m.kind][Math.floor(Math.random() * EXTRAS[m.kind].length)];
      clipAct(m, pick, clamp(clipDur(m, pick), 2.5, 5));
      m.idleNext = clock + 10 + Math.random() * 8;
    }
    if (m.gest && clock > m.gestUntil) m.gest = null;
    if (m.listenTo && clock > m.listenUntil) m.listenTo = null;

    // Clip: run or walk at their real pace, else a gesture clip, else idle.
    const moving = m.speedRel > 0.25 && !REDUCED && !m.hop;
    let p = "idle";
    m.rig.manualTime = undefined;
    m.rig.waveTime = undefined;
    if (onWall) {
      const c = m.climb;
      p = c.phase === "over" ? "hang" : c.phase === "grab" ? "grabWall" : c.dir === "down" && c.phase === "climb" ? "climbDown" : "climbUp";
      if (c.phase === "grab") m.rig.manualTime = clamp(c.t / 0.45) * clipDur(m, p);
    } else if (jumping) {
      p = "jump";
      m.rig.manualTime = m.jumpClipT ?? 0;
    } else if (m.hop) {
      // Jumps and climbs: the clip is scrubbed in step with the hop itself.
      p = m.hopClip || "jump";
      if (m.hopClipT != null) m.rig.manualTime = m.hopClipT * clipDur(m, p);
    } else if (moving) p = m.speedRel > 1.25 ? "run" : "walk";
    else if (m.clip !== "idle" && clock < m.clipUntil) p = m.clip;
    else if (m.peek) p = "sneak";
    else if (clock < m.talkUntil) p = m.talkClip || TALK[m.kind];
    else if (m.clapUntil && clock > m.clapAt && clock < m.clapUntil && m.rig.actions.has("clap")) {
      // The standing clap from the middle of the clip (it starts and ends seated).
      p = "clap";
      m.rig.manualTime = 0.95 + ((clock - m.clapAt) % 1.5);
    }
    else m.clip = "idle";
    const runA = m.rig.actions.get("run") || m.rig.actions.get("Running");
    if (runA) runA.timeScale = clamp(m.speedRel / 1.9, 0.8, 1.5);
    const walkA = m.rig.actions.get("walk") || m.rig.actions.get("Walking");
    if (walkA) walkA.timeScale = clamp(m.speedRel / 0.7, 0.6, 1.5);
    const waveA = m.rig.actions.get("wave");
    if (waveA) waveA.timeScale = 0.85; // a touch slower and smoother

    // Squash, peek lean, run lean.
    let sq = m.hop || m.wall ? m.squash ?? 1 : p === "walk" ? 1 - Math.abs(Math.sin(clock * 11)) * 0.03 : 1;
    m.squashD = damp(m.squashD ?? 1, sq, 18, dt);
    const peekLean = m.peek ? (m.kind === "G" ? -1 : 1) * 0.32 * m.peek : 0;
    const wallLean = 0;
    m.lean = damp(m.lean, p === "run" ? -Math.sign(m.vx) * 0.07 : onWall ? wallLean : peekLean, 8, dt);
    const s = m.squashD, sw = Math.sqrt(s);
    const bob = REDUCED || moving || m.hop ? 0 : Math.sin(clock * 2.2 + m.side) * m.px * 0.006;
    m.root.position.set(m.x - vp.w / 2, vp.h / 2 - m.y + bob, m.y * 0.01);
    m.root.scale.set(m.px / sw, m.px * s, m.px / sw);
    m.root.rotation.set(0, m.rig.faceYaw + m.yaw, m.lean);

    // Animate the rig, then layer the gesture and the head on top.
    const aimY = vp.h / 2 - (m.y - m.px * 0.86) - m.look.pitch * m.px * 2;
    _d2.set(m.x - vp.w / 2, aimY, 220);
    updateGuide(m.rig, p, dt, clock, _d2, REDUCED);
    // The hop itself moves them through the air, so keep the clip's own rise and fall out of it.
    if (m.hop || onWall || p === "clap") m.rig.bones.hips.position.y = m.rig.hipsRest.y;
    // Models with their own talking clips (the Meshy rigs) play them untouched: no arm bending in code,
    // which fought the animation. They face what they talk about instead.
    const codeArms = !m.rig.actions.has("present");
    const gw = m.gest && !moving && !onWall && (codeArms || m.gest === "reach") ? 1 : 0;
    m.gestW = damp(m.gestW, gw, 7, dt);
    if (m.gest) m.lastGest = m.gest;
    if (m.gestW > 0.01) {
      const keep = m.gest;
      m.gest = m.gest || m.lastGest;
      applyGesture(m, m.gestW);
      m.gest = keep;
    }
    const head = m.rig.bones.head;
    head.parent.getWorldQuaternion(_qc).invert();
    // Standing: the head turns toward the viewer and follows the cursor. Running or climbing: eyes front.
    const turn = onWall || m.hop || jumping ? 0 : moving ? m.look.yaw * 0.25 : clamp(-m.yaw * 0.8 + m.look.yaw, -1.1, 1.1);
    _d.set(0, 1, 0).applyQuaternion(_qc).normalize();
    head.quaternion.premultiply(_qa.setFromAxisAngle(_d, turn));
    // Listening: nods with a warm tilt of the head. Talking: a lively bob.
    let nod = 0, tilt = 0;
    if (clock < m.talkUntil && !REDUCED) nod = Math.sin(clock * 6.5) * 0.05;
    if (nod) {
      _d.set(1, 0, 0).applyQuaternion(_qc).normalize();
      head.quaternion.premultiply(_qa.setFromAxisAngle(_d, nod));
    }
    if (tilt) {
      _d.set(0, 0, 1).applyQuaternion(_qc).normalize();
      head.quaternion.premultiply(_qa.setFromAxisAngle(_d, tilt));
    }
  }

  /* --------------------------------------------------------------- bubbles */
  function placeBubble(m, force) {
    if (!m.bubbleOn) return;
    if (clock > m.bubbleUntil) {
      hush(m);
      return;
    }
    const bw = m.bubbleW, bh = m.bubbleH;
    const headTop = m.y - m.px * 1.02;
    let x = m.x - bw / 2;
    let y = headTop - bh - 14;
    const landingNow = m.at?.k === "stage" && stageTop > -vp.h * 0.5;
    if (landingNow && vp.wide) {
      const hr = heroRect;
      if (m === G) x = Math.min(x, hr.left - bw - 12);
      else x = Math.max(x, hr.right + 12);
    }
    const other = m === G ? S : G;
    if (other && other.bubbleOn && Math.abs(other.x - m.x) < bw + 40) x = m.x <= other.x ? m.x + 30 - bw : m.x - 30;
    x = clamp(x, 12, vp.w - bw - 12);
    if (landingNow && !vp.wide) y = Math.max(y, heroRect.bottom + stageTop + 10);
    y = clamp(y, HEADER + 8, vp.h - bh - 12);
    m.bubble.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    m.bubble.style.setProperty("--tail", `${clamp(m.x - x, 18, bw - 18).toFixed(0)}px`);
    m.bubble.style.opacity = m.root.visible ? "" : "0";
  }

  /* ---------------------------------------------------------------- start */
  layout();
  Promise.all([loadGuide("G"), loadGuide("S")])
    .then(([g, s]) => {
      if (disposed) {
        disposeRig(g);
        disposeRig(s);
        return;
      }
      G = makeHost("G", g);
      S = makeHost("S", s);
      GUIDES = [G, S];
      if (REDUCED) {
        intro.stage = "done";
        for (const m of GUIDES) {
          const hs = heroSpot(m);
          m.sx = m.gsx = hs.x;
          m.sy = m.gsy = hs.y;
          m.px = heroPx();
          m.at = { k: "stage" };
          m.region = "landing";
        }
        say(G, INTRO.G, 0);
        say(S, INTRO.S, 0);
      }
    })
    .catch((err) => console.error(err));

  return {
    update,
    layout,
    present(it) {
      startPresentation(it);
    },
    dispose() {
      disposed = true;
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("click", onNavClick, true);
      window.removeEventListener("aganira:nav-jump", onNavJump);
      document.removeEventListener("input", onFieldInput, true);
      document.removeEventListener("change", onFieldInput, true);
      document.removeEventListener("pointermove", onCtaMove);
      window.removeEventListener("pointermove", onCursor);
      for (const m of GUIDES) disposeRig(m.rig);
      renderer.dispose();
      layer.remove();
    },
  };
}
