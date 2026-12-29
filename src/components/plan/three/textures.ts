import * as THREE from "three";
import type { FloorKind } from "@/lib/catalog-seed";

/** Size in metres that one texture tile covers, so floors repeat at a believable scale. */
export const floorTileMetres: Record<FloorKind, number> = { wood: 1.2, tile: 1.2, marble: 1.2, athangudi: 0.6, terracotta: 0.6 };

const cache = new Map<string, THREE.CanvasTexture>();

function shade(hex: string, amt: number) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amt)));
  return `#${c.getHexString()}`;
}

/** Deterministic pseudo-random numbers so textures look the same every time. */
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function draw(kind: FloorKind, base: string, accent: string, ctx: CanvasRenderingContext2D, s: number) {
  const r = rng(7);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  if (kind === "wood") {
    // 1.2 m tile: 6 planks of 200 mm, staggered joints.
    const plank = s / 6;
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = shade(base, (r() - 0.5) * 0.08);
      ctx.fillRect(0, i * plank, s, plank);
      for (let g = 0; g < 18; g++) {
        ctx.strokeStyle = `rgba(60,35,15,${0.05 + r() * 0.06})`;
        ctx.lineWidth = 1 + r() * 2;
        const y = i * plank + r() * plank;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(s * 0.3, y + (r() - 0.5) * 6, s * 0.6, y + (r() - 0.5) * 6, s, y);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(40,25,10,0.45)";
      ctx.fillRect(0, i * plank, s, 2);
      const joint = (i % 2 ? 0.35 : 0.8) * s;
      ctx.fillRect(joint, i * plank, 2, plank);
    }
  } else if (kind === "tile" || kind === "marble") {
    // 600 mm tiles.
    const t = s / 2;
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = shade(base, (r() - 0.5) * 0.04);
        ctx.fillRect(i * t, j * t, t, t);
      }
    if (kind === "marble")
      for (let v = 0; v < 14; v++) {
        ctx.strokeStyle = `rgba(120,110,100,${0.08 + r() * 0.12})`;
        ctx.lineWidth = 1 + r() * 2.5;
        ctx.beginPath();
        let x = r() * s;
        let y = r() * s;
        ctx.moveTo(x, y);
        for (let k = 0; k < 6; k++) {
          x += (r() - 0.3) * s * 0.25;
          y += (r() - 0.5) * s * 0.2;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    ctx.strokeStyle = shade(accent, -0.1);
    ctx.lineWidth = 3;
    for (let i = 0; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * t, 0);
      ctx.lineTo(i * t, s);
      ctx.moveTo(0, i * t);
      ctx.lineTo(s, i * t);
      ctx.stroke();
    }
  } else if (kind === "terracotta") {
    // 300 mm hand-made tiles with colour variation.
    const t = s / 2;
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = shade(i === j ? base : accent, (r() - 0.5) * 0.08);
        ctx.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
      }
    ctx.fillStyle = "rgba(230,220,205,0.6)";
    ctx.fillRect(0, 0, s, 3);
    ctx.fillRect(0, 0, 3, s);
  } else {
    // Athangudi: cream tile with a central flower and quarter rosettes that join across tiles.
    const c = s / 2;
    ctx.fillStyle = "#efe6d4";
    ctx.fillRect(0, 0, s, s);
    for (const [x, y] of [
      [0, 0],
      [s, 0],
      [0, s],
      [s, s],
    ]) {
      ctx.fillStyle = base;
      ctx.beginPath();
      ctx.arc(x, y, s * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c8902e";
      ctx.beginPath();
      ctx.arc(x, y, s * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(c, c);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = i % 2 ? accent : base;
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.15, s * 0.055, s * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(60,40,25,0.35)";
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, s, s);
  }
}

export function floorTexture(kind: FloorKind, base: string, accent: string) {
  const key = `${kind}:${base}:${accent}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  draw(kind, base, accent, canvas.getContext("2d")!, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const m = 1 / floorTileMetres[kind];
  tex.repeat.set(m, m);
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
}
