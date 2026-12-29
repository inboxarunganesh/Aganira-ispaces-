/**
 * Physically based materials for the finishes in lib/finishes.ts: each finish
 * gets a procedurally drawn colour texture (wood grain, marble veins, grout,
 * weave…), a matching relief (bump) map and its real sheen, at real-world
 * scale. Geometry built with `boxGeometryM` has UVs in metres, so a texture
 * that covers `size` metres is simply repeated 1/size times.
 */
import * as THREE from "three";
import { finishOf, type Finish, type Pattern } from "@/lib/finishes";
import { floorTexture } from "./textures";

/* ---------------------------------------------------------------- noise */

function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Smooth value noise, tileable with period `p`. */
function noise(x: number, y: number, p: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const m = (a: number) => ((a % p) + p) % p;
  const a = hash(m(xi), m(yi), seed);
  const b = hash(m(xi + 1), m(yi), seed);
  const c = hash(m(xi), m(yi + 1), seed);
  const d = hash(m(xi + 1), m(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Fractal noise in 0..1, tileable over the unit square at base frequency `f`. */
function fbm(x: number, y: number, f: number, octaves: number, seed = 1) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const p = f * 2 ** o;
    sum += noise(x * p, y * p, p, seed + o) * amp;
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

/* ------------------------------------------------------------- textures */

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => {
  const c = new THREE.Color(hex);
  return [c.r * 255, c.g * 255, c.b * 255];
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];

/** Metres covered by one texture for each pattern (or the finish's tile size). */
function textureMetres(fin: Finish): [number, number] {
  if (fin.tileMm) return [fin.tileMm[0] / 1000, fin.tileMm[1] / 1000];
  switch (fin.pattern) {
    case "wood":
      return [0.6, 1.2];
    case "plank":
      return [1.2, 1.2];
    case "weave":
      return [0.08, 0.08];
    case "boucle":
      return [0.12, 0.12];
    case "speckle":
      return [0.6, 0.6];
    case "brushed":
      return [0.3, 0.3];
    case "plaster":
      return [1.5, 1.5];
    default:
      return [1, 1];
  }
}

type Maps = { map: THREE.Texture; bump?: THREE.Texture; metres: [number, number] };
const texCache = new Map<string, Maps>();

function toTexture(canvas: HTMLCanvasElement, srgb: boolean) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Draws colour and relief for a finish. Returns null for plain finishes (colour only). */
function finishMaps(fin: Finish): Maps | null {
  if (fin.pattern === "plain") return null;
  const hit = texCache.get(fin.id);
  if (hit) return hit;
  const metres = textureMetres(fin);
  if (fin.pattern === "athangudi" || fin.pattern === "terracotta") {
    const map = floorTexture(fin.pattern, fin.colour, fin.accent ?? fin.colour).clone();
    map.repeat.set(1, 1);
    map.needsUpdate = true;
    const out = { map, metres: [0.6, 0.6] as [number, number] };
    texCache.set(fin.id, out);
    return out;
  }
  const W = fin.pattern === "weave" || fin.pattern === "boucle" ? 256 : 1024;
  const H = Math.round((W * metres[1]) / metres[0]) > 2048 ? 2048 : Math.max(256, Math.round((W * metres[1]) / metres[0]));
  const colour = document.createElement("canvas");
  colour.width = W;
  colour.height = H;
  const bump = document.createElement("canvas");
  bump.width = W;
  bump.height = H;
  const cImg = colour.getContext("2d")!.createImageData(W, H);
  const bImg = bump.getContext("2d")!.createImageData(W, H);
  const base = rgb(fin.colour);
  const acc = rgb(fin.accent ?? fin.colour);
  const grout = fin.tileMm && fin.pattern !== "stone-cladding" ? Math.max(1.5, (W / (fin.tileMm[0] / 1000)) * 0.0015) : 0;

  // Stone cladding: a staggered bond of 300 × 100 mm stones, each a different shade.
  const rowsC = Math.round(metres[1] / 0.1);
  const colsC = Math.round(metres[0] / 0.3);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const v = y / H;
      let c: Rgb = base;
      let h = 0.5;
      switch (fin.pattern) {
        case "wood": {
          // Grain runs along the length (v); figure from warped stripes.
          const warp = fbm(u, v, 3, 4, 3) * 6;
          const g = Math.sin((u * 60 + warp) * Math.PI);
          const fine = fbm(u * 8, v, 6, 3, 9);
          const t = Math.max(0, Math.min(1, 0.5 + g * 0.22 + (fine - 0.5) * 0.5));
          c = mix(base, acc, t * 0.5);
          h = 0.5 + g * 0.08;
          break;
        }
        case "plank": {
          const rows = Math.round(metres[1] / 0.2);
          const row = Math.floor(v * rows);
          const offset = hash(row, 0, 5) * 0.8;
          const along = (u + offset) % 1;
          const warp = fbm(along, v, 2, 4, row + 1) * 5;
          const g = Math.sin((v * rows * 6 + warp) * Math.PI);
          const tone = 0.9 + hash(row, 1, 7) * 0.2;
          c = scale(mix(base, acc, 0.35 + g * 0.2), tone);
          const seam = Math.min((v * rows) % 1, 1 - ((v * rows) % 1)) < 0.012 || along < 0.003 || (along > 0.5 && along < 0.503);
          if (seam) {
            c = scale(c, 0.6);
            h = 0.2;
          } else h = 0.5 + g * 0.04;
          break;
        }
        case "marble": {
          // Domain-warped veins: a few fine main veins, finer secondary ones, and soft clouding.
          const t = fbm(u, v, 2, 5, 11) * 2 + fbm(u, v, 7, 3, 13) * 0.35;
          const main = Math.abs(Math.sin((u * 1.4 + v * 0.7) * Math.PI * 2 + t * 4.5));
          const fine = Math.abs(Math.sin((u * 3.1 - v * 2.3) * Math.PI * 2 + t * 7));
          const vein = Math.pow(1 - Math.min(1, main / 0.045), 2) * 0.75 + Math.pow(1 - Math.min(1, fine / 0.018), 2) * 0.3;
          const cloud = (fbm(u, v, 4, 4, 21) - 0.5) * 0.09;
          c = mix(scale(base, 1 + cloud), acc, Math.min(0.85, vein));
          break;
        }
        case "speckle": {
          const n = fbm(u, v, 24, 3, 31);
          const dot = hash(Math.floor(u * W * 0.6), Math.floor(v * H * 0.6), 41);
          c = scale(base, 0.92 + n * 0.16);
          if (dot > 0.93) c = mix(c, acc, 0.7);
          else if (dot < 0.05) c = scale(c, 0.75);
          break;
        }
        case "tile": {
          const n = fbm(u, v, 6, 3, 51);
          c = scale(base, 0.96 + n * 0.08);
          break;
        }
        case "plaster": {
          const n = fbm(u, v, 3, 5, 61);
          const fine = fbm(u, v, 40, 2, 67);
          c = scale(base, 0.95 + n * 0.1 + (fine - 0.5) * 0.03);
          h = 0.5 + (n - 0.5) * 0.6 + (fine - 0.5) * 0.4;
          break;
        }
        case "weave": {
          const tx = Math.sin(u * Math.PI * 2 * 24);
          const ty = Math.sin(v * Math.PI * 2 * 24);
          const over = (Math.floor(u * 48) + Math.floor(v * 48)) % 2 === 0 ? tx : ty;
          c = scale(base, 0.9 + over * 0.07 + (hash(x, y, 71) - 0.5) * 0.06);
          h = 0.5 + over * 0.35;
          break;
        }
        case "boucle": {
          const n = fbm(u, v, 16, 3, 81);
          const loops = Math.abs(Math.sin(n * 40));
          c = scale(base, 0.86 + loops * 0.16);
          h = loops;
          break;
        }
        case "stone-cladding": {
          const row = Math.floor(v * rowsC);
          const shift = row % 2 ? 0.5 / colsC : 0;
          const cu = (u + shift) * colsC;
          const col = Math.floor(cu);
          const lu = cu - col;
          const lv = v * rowsC - row;
          const joint = lu < 0.02 || lu > 0.98 || lv < 0.05 || lv > 0.95;
          const n = fbm(u, v, 12, 4, 91);
          const tone = 0.85 + hash(col, row, 93) * 0.25;
          c = joint ? scale(acc, 0.7) : mix(scale(base, tone), acc, (n - 0.4) * 0.6);
          h = joint ? 0.1 : 0.55 + (n - 0.5) * 0.8;
          break;
        }
        case "brushed": {
          const streak = fbm(u * 0.5, v * 40, 4, 3, 101);
          c = scale(base, 0.9 + streak * 0.2);
          h = 0.5 + (streak - 0.5) * 0.3;
          break;
        }
      }
      if (grout) {
        const gx = Math.min(x, W - 1 - x);
        const gy = Math.min(y, H - 1 - y);
        if (gx < grout || gy < grout) {
          c = scale(mix(base, acc, 0.4), 0.82);
          h = 0.25;
        }
      }
      const i = (y * W + x) * 4;
      cImg.data[i] = c[0];
      cImg.data[i + 1] = c[1];
      cImg.data[i + 2] = c[2];
      cImg.data[i + 3] = 255;
      const hb = Math.max(0, Math.min(255, h * 255));
      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = hb;
      bImg.data[i + 3] = 255;
    }
  }
  colour.getContext("2d")!.putImageData(cImg, 0, 0);
  bump.getContext("2d")!.putImageData(bImg, 0, 0);
  const out: Maps = { map: toTexture(colour, true), bump: toTexture(bump, false), metres };
  texCache.set(fin.id, out);
  return out;
}

/* ------------------------------------------------------------ materials */

const matCache = new Map<string, THREE.MeshPhysicalMaterial>();

/**
 * A physically based material for a finish. `rotate` turns the pattern a
 * quarter turn (grain running across rather than along).
 */
export function finishMaterial(id: string, fallback: string, opts: { rotate?: boolean; side?: THREE.Side } = {}) {
  const fin = finishOf(id, fallback);
  const key = `${fin.id}:${opts.rotate ? 1 : 0}:${opts.side ?? 0}`;
  const hit = matCache.get(key);
  if (hit) return hit;
  const maps = finishMaps(fin);
  const m = new THREE.MeshPhysicalMaterial({
    color: maps ? "#ffffff" : fin.colour,
    roughness: fin.roughness,
    metalness: fin.metalness ?? 0,
    clearcoat: fin.gloss ? 0.7 : 0,
    clearcoatRoughness: 0.06,
    sheen: fin.kind === "fabric" ? 0.6 : 0,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(fin.colour).lerp(new THREE.Color("#ffffff"), 0.3),
    side: opts.side ?? THREE.FrontSide,
  });
  if (maps) {
    const map = maps.map.clone();
    map.repeat.set(1 / maps.metres[0], 1 / maps.metres[1]);
    if (opts.rotate) map.rotation = Math.PI / 2;
    map.needsUpdate = true;
    m.map = map;
    if (maps.bump) {
      const bump = maps.bump.clone();
      bump.repeat.copy(map.repeat);
      bump.rotation = map.rotation;
      bump.needsUpdate = true;
      m.bumpMap = bump;
      // Gentle relief: fine high-frequency patterns (grain, weave) need very little or the shading breaks up.
      // Fine patterns (grain, weave) read best from colour alone; relief darkens them at this scale.
      const relief: Partial<Record<Pattern, number>> = { "stone-cladding": 0.9, plank: 0.04 };
      const r = relief[fin.pattern];
      if (r) m.bumpScale = r;
      else m.bumpMap = null;
    }
  }
  matCache.set(key, m);
  return m;
}

/** Plain, untextured materials for fittings (glass, LED strips, black frames…). */
export const fittings = {
  glass: new THREE.MeshPhysicalMaterial({ color: "#e4eef2", roughness: 0.04, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.18, depthWrite: false }),
  frameBlack: new THREE.MeshStandardMaterial({ color: "#1d1e20", roughness: 0.45, metalness: 0.5 }),
  // Casts shadow from both faces so a ceiling keeps the sun out of the room (it comes in through the windows).
  gypsum: new THREE.MeshStandardMaterial({ color: "#f6f4f0", roughness: 0.9, shadowSide: THREE.DoubleSide }),
  shadowGap: new THREE.MeshStandardMaterial({ color: "#2a2723", roughness: 1 }),
  linen: new THREE.MeshPhysicalMaterial({ color: "#f3efe8", roughness: 1, sheen: 0.5, sheenRoughness: 0.9 }),
  leaf: new THREE.MeshStandardMaterial({ color: "#4d6b3a", roughness: 0.8, side: THREE.DoubleSide }),
  pot: new THREE.MeshStandardMaterial({ color: "#cfc6b8", roughness: 0.9 }),
  screen: new THREE.MeshPhysicalMaterial({ color: "#0d0f12", roughness: 0.15, clearcoat: 1 }),
  porcelain: new THREE.MeshPhysicalMaterial({ color: "#fbfbf9", roughness: 0.15, clearcoat: 0.8 }),
  mirror: new THREE.MeshStandardMaterial({ color: "#d9dde0", roughness: 0.02, metalness: 1 }),
};

/** An emissive material for LED strips and lamp shades, by colour temperature and brightness. */
export function glowMaterial(colour: string, intensity: number) {
  return new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: intensity, roughness: 1, toneMapped: true });
}

/* --------------------------------------------------------------- geometry */

const boxCache = new Map<string, THREE.BoxGeometry>();

/** A box whose UVs are in metres on every face, so textures keep their real size. */
export function boxGeometryM(w: number, h: number, d: number) {
  const key = `${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}`;
  const hit = boxCache.get(key);
  if (hit) return hit;
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Face order: +x, -x, +y, -y, +z, -z; four vertices each.
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let face = 0; face < 6; face++)
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      uv.setXY(i, uv.getX(i) * dims[face][0], uv.getY(i) * dims[face][1]);
    }
  uv.needsUpdate = true;
  boxCache.set(key, g);
  return g;
}

export type { Pattern };
