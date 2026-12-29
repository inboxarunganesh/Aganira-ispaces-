"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { RoomDesign } from "@/lib/finishes";
import type { PlacedItem } from "@/lib/plan";
import { defaultElevationMm } from "./furnitureDefaults";
import { boxGeometryM, finishMaterial, fittings, glowMaterial } from "./materials";

/** Materials for the furniture in one room, from the room's chosen finishes. */
export function roomMaterials(d: RoomDesign) {
  return {
    laminate: finishMaterial(d.laminate, "lam-cream"),
    laminate2: finishMaterial(d.laminate2, "lam-latte"),
    veneer: finishMaterial(d.veneer, "veneer-walnut"),
    veneerX: finishMaterial(d.veneer, "veneer-walnut", { rotate: true }),
    worktop: finishMaterial(d.worktop, "stone-crema"),
    fabric: finishMaterial(d.fabric, "fab-ivory-boucle"),
    cushionA: finishMaterial("fab-sage", "fab-sage"),
    cushionB: finishMaterial("fab-rust", "fab-rust"),
    leather: finishMaterial("fab-tan-leather", "fab-tan-leather"),
    rug: finishMaterial("fab-oatmeal", "fab-oatmeal"),
    brass: finishMaterial("metal-brass", "metal-brass"),
    black: finishMaterial("metal-black", "metal-black"),
    steel: finishMaterial("metal-steel", "metal-steel"),
    led: glowMaterial("#ffd29a", 2.2),
  };
}
export type RoomMats = ReturnType<typeof roomMaterials>;

/* ------------------------------------------------------------- helpers */

/** Box UVs in metres on its dominant axis, so fabric and grain keep real size on any shape. */
function metreUVs(g: THREE.BufferGeometry) {
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    const [u, v] = nx >= ny && nx >= nz ? [pos.getZ(i), pos.getY(i)] : ny >= nz ? [pos.getX(i), pos.getZ(i)] : [pos.getX(i), pos.getY(i)];
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

const softCache = new Map<string, THREE.BufferGeometry>();
function softGeometry(w: number, h: number, d: number, r: number) {
  const key = `${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${r.toFixed(3)}`;
  let g = softCache.get(key);
  if (!g) {
    g = metreUVs(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2) * 0.999));
    softCache.set(key, g);
  }
  return g;
}

type P = { w: number; h: number; d: number; x?: number; y?: number; z?: number; m: THREE.Material; ry?: number; rx?: number };

/* ------------------------------------------------------------ artwork */

const artCache = new Map<number, THREE.MeshStandardMaterial>();
/** A soft abstract landscape print (hills, sun, sky in warm earth tones), drawn once per variant. */
function artMaterial(variant: number) {
  const hit = artCache.get(variant);
  if (hit) return hit;
  const W = 512;
  const H = 640;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const palettes = [
    ["#efe6d6", "#d9c4a3", "#a8794f", "#6f7a52", "#c98a5c"],
    ["#ece5da", "#c9cdbd", "#8e9b7c", "#4f5d45", "#b88a5a"],
    ["#f1e9df", "#e0c9b4", "#b46e4f", "#7d5a43", "#d8b27a"],
  ];
  const [bg, far, mid, near, sun] = palettes[variant % palettes.length];
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = sun;
  g.globalAlpha = 0.85;
  g.beginPath();
  g.arc(W * (0.35 + 0.3 * (variant % 2)), H * 0.3, W * 0.12, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  const hill = (base: number, amp: number, colour: string, phase: number) => {
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, H * base - Math.sin(x / W * Math.PI * 1.6 + phase) * H * amp - Math.sin(x / W * Math.PI * 4.3 + phase * 2) * H * amp * 0.25);
    g.lineTo(W, H);
    g.fill();
  };
  hill(0.55, 0.08, far, variant);
  hill(0.68, 0.07, mid, variant + 1.7);
  hill(0.82, 0.05, near, variant + 3.1);
  // Paper grain
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 10;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
  artCache.set(variant, m);
  return m;
}

/** A framed print hung on the wall behind a piece (its back edge is at z = 0), centred `y` above the floor. */
function Artwork({ w, h, y, z, variant, frame }: { w: number; h: number; y: number; z: number; variant: number; frame: THREE.Material }) {
  const mat = 0.05;
  return (
    <group position={[0, y, z]}>
      <B w={w} h={h} d={0.03} y={-h / 2} z={0.015} m={frame} />
      <B w={w - 0.03} h={h - 0.03} d={0.002} y={-h / 2 + 0.015} z={0.031} m={fittings.linen} />
      <mesh position={[0, 0, 0.033]}>
        <planeGeometry args={[w - 0.03 - mat * 2, h - 0.03 - mat * 2]} />
        <primitive object={artMaterial(variant)} attach="material" />
      </mesh>
    </group>
  );
}

/** Box sized in metres; `y` is the bottom. */
function B({ w, h, d, x = 0, y = 0, z = 0, m, ry = 0, rx = 0 }: P) {
  return <mesh geometry={boxGeometryM(Math.max(w, 0.003), Math.max(h, 0.003), Math.max(d, 0.003))} material={m} position={[x, y + h / 2, z]} rotation={[rx, ry, 0]} castShadow receiveShadow />;
}

/** Upholstered (rounded) box. */
function S({ w, h, d, x = 0, y = 0, z = 0, m, ry = 0, rx = 0, r = 0.04 }: P & { r?: number }) {
  return <mesh geometry={softGeometry(w, h, d, r)} material={m} position={[x, y + h / 2, z]} rotation={[rx, ry, 0]} castShadow receiveShadow />;
}

function Cyl({ r, h, x = 0, y = 0, z = 0, m, r2 }: { r: number; h: number; x?: number; y?: number; z?: number; m: THREE.Material; r2?: number }) {
  return (
    <mesh position={[x, y + h / 2, z]} material={m} castShadow receiveShadow>
      <cylinderGeometry args={[r, r2 ?? r, h, 24]} />
    </mesh>
  );
}

/** A row of shutters across a cabinet front, with 3 mm gaps, optional two-tone and long profile handles. */
function Shutters({ W, H, D, n, y = 0, a, b, twoTone, handle, handles = true }: { W: number; H: number; D: number; n: number; y?: number; a: THREE.Material; b: THREE.Material; twoTone: boolean; handle: THREE.Material; handles?: boolean }) {
  const sw = W / n;
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const x = -W / 2 + sw * (i + 0.5);
        // Two-tone: accent doors on alternate pairs, like the striped wardrobes in Aganira's drafts.
        const m = twoTone && i % 3 === 1 ? b : a;
        const left = i % 2 === 0;
        return (
          <group key={i}>
            <B w={sw - 0.003} h={H - 0.003} d={0.018} x={x} y={y} z={D / 2 + 0.009} m={m} />
            {handles && H > 0.5 && <B w={0.012} h={Math.min(0.9, H * 0.45)} d={0.02} x={x + (left ? sw / 2 - 0.04 : -sw / 2 + 0.04)} y={y + H * 0.35} z={D / 2 + 0.028} m={handle} />}
          </group>
        );
      })}
    </>
  );
}

function Plant({ s = 1 }: { s?: number }) {
  const leaves = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => {
        const a = (i / 22) * Math.PI * 2 * 2.618;
        const r = 0.08 + (i % 5) * 0.035;
        return { x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.45 + (i % 7) * 0.09, ry: a, rx: 0.5 + (i % 3) * 0.25 };
      }),
    [],
  );
  return (
    <group scale={s}>
      <Cyl r={0.17} r2={0.13} h={0.36} m={fittings.pot} />
      <Cyl r={0.012} h={0.5} y={0.3} m={fittings.leaf} />
      {leaves.map((l, i) => (
        <mesh key={i} position={[l.x, l.y, l.z]} rotation={[l.rx, l.ry, 0]} material={fittings.leaf} castShadow>
          <sphereGeometry args={[0.07, 8, 6]} />
        </mesh>
      ))}
    </group>
  );
}

/* --------------------------------------------------------------- models */

/** A realistic model of a catalogue piece at its exact size. Local frame: width on x, depth on z, front toward +z. */

/**
 * A placed piece in 3D: lifted to its mounting height, and dressed in its own materials from the
 * library where the designer chose them (otherwise the room's finishes).
 */
export function FurnitureModel({ item, mats, ceiling }: { item: PlacedItem; mats: RoomMats; ceiling: number }) {
  const own = useMemo(() => {
    if (!item.finish && !item.finish2 && !item.top) return mats;
    return {
      ...mats,
      laminate: item.finish ? finishMaterial(item.finish, "lam-cream") : mats.laminate,
      veneer: item.finish ? finishMaterial(item.finish, "veneer-walnut") : mats.veneer,
      veneerX: item.finish ? finishMaterial(item.finish, "veneer-walnut", { rotate: true }) : mats.veneerX,
      laminate2: item.finish2 ? finishMaterial(item.finish2, "lam-latte") : mats.laminate2,
      worktop: item.top ? finishMaterial(item.top, "stone-crema") : mats.worktop,
    };
  }, [item.finish, item.finish2, item.top, mats]);
  const lift = (item.elevationMm ?? defaultElevationMm(item.model)) / 1000;
  return (
    <group position={[0, lift, 0]}>
      <FurnitureShape item={item} mats={own} ceiling={ceiling} />
    </group>
  );
}

function FurnitureShape({ item, mats, ceiling }: { item: PlacedItem; mats: RoomMats; ceiling: number }) {
  const W = item.widthMm / 1000;
  const D = item.depthMm / 1000;
  const H = item.heightMm / 1000;
  const back = -D / 2;
  switch (item.model) {
    case "sofa":
    case "armchair": {
      const arm = Math.min(0.18, W * 0.14);
      const seats = Math.max(1, Math.round((W - arm * 2) / 0.7));
      const sw = (W - arm * 2) / seats;
      return (
        <group>
          <B w={W - 0.06} h={0.08} d={D - 0.08} m={mats.black} />
          <S w={W} h={0.24} d={D} y={0.08} m={mats.fabric} r={0.03} />
          {Array.from({ length: seats }, (_, i) => (
            <S key={i} w={sw - 0.01} h={0.16} d={D - 0.3} x={-W / 2 + arm + sw * (i + 0.5)} y={0.32} z={0.12} m={mats.fabric} r={0.06} />
          ))}
          {Array.from({ length: seats }, (_, i) => (
            <S key={`b${i}`} w={sw - 0.02} h={H - 0.4} d={0.2} x={-W / 2 + arm + sw * (i + 0.5)} y={0.34} z={back + 0.16} m={mats.fabric} r={0.08} rx={-0.12} />
          ))}
          <S w={W} h={H - 0.08} d={0.16} y={0.08} z={back + 0.08} m={mats.fabric} r={0.05} />
          <S w={arm} h={0.58} d={D} x={-W / 2 + arm / 2} y={0.08} m={mats.fabric} r={0.06} />
          <S w={arm} h={0.58} d={D} x={W / 2 - arm / 2} y={0.08} m={mats.fabric} r={0.06} />
          {W > 1.2 && (
            <>
              <S w={0.42} h={0.42} d={0.12} x={-W / 2 + arm + 0.3} y={0.46} z={back + 0.34} m={mats.cushionA} r={0.06} rx={-0.25} />
              <S w={0.42} h={0.42} d={0.12} x={W / 2 - arm - 0.3} y={0.46} z={back + 0.34} m={mats.cushionB} r={0.06} rx={-0.25} />
              {/* A pair of prints on the wall above the sofa */}
              {[-1, 1].map((sx) => (
                <group key={`art${sx}`} position={[sx * Math.min(0.42, W * 0.16), 0, back - 0.035]}>
                  <Artwork w={0.6} h={0.8} y={H + 1.05} z={0} variant={sx < 0 ? 0 : 1} frame={mats.veneer} />
                </group>
              ))}
            </>
          )}
        </group>
      );
    }
    case "sofa-l": {
      const seatD = 0.95;
      const chaise = W > 2 ? seatD : W * 0.4;
      return (
        <group>
          <group position={[0, 0, back + seatD / 2]}>
            <S w={W} h={0.4} d={seatD} m={mats.fabric} r={0.05} />
            <S w={W - 0.2} h={0.42} d={0.22} y={0.36} z={-seatD / 2 + 0.13} m={mats.fabric} r={0.09} rx={-0.1} />
            <S w={0.2} h={0.6} d={seatD} x={-W / 2 + 0.1} m={mats.fabric} r={0.07} />
            <S w={0.42} h={0.42} d={0.12} x={-W / 2 + 0.5} y={0.46} z={-seatD / 2 + 0.33} m={mats.cushionA} r={0.06} rx={-0.25} />
            <S w={0.42} h={0.42} d={0.12} x={0} y={0.46} z={-seatD / 2 + 0.33} m={mats.cushionB} r={0.06} rx={-0.25} />
          </group>
          <S w={chaise} h={0.4} d={D - seatD} x={W / 2 - chaise / 2} z={back + seatD + (D - seatD) / 2} m={mats.fabric} r={0.05} />
        </group>
      );
    }
    case "coffee-table":
      return (
        <group>
          <S w={W} h={0.06} d={D} y={H - 0.06} m={mats.veneerX} r={0.012} />
          <B w={W * 0.7} h={H - 0.06} d={D * 0.6} m={mats.veneer} />
          <S w={0.22} h={0.03} d={0.32} x={W * 0.18} y={H} m={mats.laminate2} r={0.005} />
          <Cyl r={0.07} r2={0.05} h={0.14} x={-W * 0.15} y={H} m={fittings.pot} />
        </group>
      );
    case "side-table":
      return (
        <group>
          <Cyl r={Math.min(W, D) / 2} h={0.03} y={H - 0.03} m={mats.worktop} />
          <Cyl r={0.025} h={H - 0.03} m={mats.brass} />
          <Cyl r={Math.min(W, D) / 3} h={0.015} m={mats.brass} />
        </group>
      );
    case "dining-table":
      return (
        <group>
          <S w={W} h={0.035} d={D} y={H - 0.035} m={mats.worktop} r={0.01} />
          {[-1, 1].map((s) => (
            <group key={s} position={[s * (W / 2 - 0.35), 0, 0]}>
              <B w={0.05} h={H - 0.035} d={0.05} x={0} z={0} rx={0} ry={0} m={mats.black} />
              <B w={0.05} h={0.04} d={D - 0.1} m={mats.black} />
              <B w={0.05} h={0.04} d={D - 0.1} y={H - 0.075} m={mats.black} />
            </group>
          ))}
          <B w={W - 0.7} h={0.04} d={0.05} y={H * 0.45} m={mats.black} />
          <Cyl r={0.08} r2={0.06} h={0.22} y={H} m={mats.brass} />
        </group>
      );
    case "chair":
      return (
        <group>
          {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <B key={`${sx}${sz}`} w={0.03} h={0.45} d={0.03} x={sx * (W / 2 - 0.05)} z={sz * (D / 2 - 0.06)} m={mats.veneer} />))}
          <S w={W} h={0.09} d={D - 0.02} y={0.44} m={mats.leather} r={0.035} />
          <S w={W} h={H - 0.5} d={0.07} y={0.5} z={back + 0.05} m={mats.leather} r={0.03} rx={-0.08} />
        </group>
      );
    case "tv-unit": {
      const n = Math.max(2, Math.round(W / 0.6));
      return (
        <group>
          <B w={W - 0.1} h={0.12} d={D - 0.08} z={-0.04} m={mats.black} />
          <B w={W} h={H - 0.12} d={D - 0.02} y={0.12} z={-0.01} m={mats.veneer} />
          <Shutters W={W} H={H - 0.16} D={D - 0.02} n={n} y={0.14} a={mats.veneerX} b={mats.laminate2} twoTone={false} handle={mats.black} handles={false} />
          <B w={Math.min(0.6, W * 0.3)} h={(H - 0.16) * 0.55} d={0.02} y={0.14 + (H - 0.16) * 0.25} z={D / 2} m={fittings.shadowGap} />
          {W >= 1.5 && <B w={Math.min(1.65, W * 0.72)} h={0.95} d={0.04} y={H + 0.35} z={back + 0.03} m={fittings.screen} />}
          <B w={W - 0.04} h={0.008} d={0.01} y={0.12} z={D / 2 - 0.03} m={mats.led} />
        </group>
      );
    }
    case "bed": {
      const channels = Math.max(4, Math.round(W / 0.22));
      return (
        <group>
          <S w={W} h={0.32} d={D - 0.08} y={0.06} z={0.04} m={mats.fabric} r={0.04} />
          <B w={W - 0.12} h={0.06} d={D - 0.2} z={0.04} m={mats.black} />
          <S w={W - 0.1} h={0.22} d={D - 0.22} y={0.36} z={0.08} m={fittings.linen} r={0.06} />
          <S w={W - 0.06} h={0.06} d={(D - 0.22) * 0.7} y={0.56} z={D / 2 - 0.08 - ((D - 0.22) * 0.7) / 2} m={fittings.linen} r={0.03} />
          <S w={W + 0.02} h={0.025} d={0.55} y={0.6} z={D / 2 - 0.4} m={mats.cushionA} r={0.012} />
          {[-1, 1].map((s) => (
            <S key={s} w={W / 2 - 0.14} h={0.15} d={0.42} x={s * (W / 4)} y={0.58} z={back + 0.36} m={fittings.linen} r={0.07} rx={-0.35} />
          ))}
          <S w={0.42} h={0.36} d={0.12} x={-0.18} y={0.64} z={back + 0.6} m={mats.cushionA} r={0.06} rx={-0.3} />
          <S w={0.42} h={0.36} d={0.12} x={0.22} y={0.64} z={back + 0.6} m={mats.cushionB} r={0.06} rx={-0.3} />
          {Array.from({ length: channels }, (_, i) => (
            <S key={`h${i}`} w={W / channels - 0.008} h={H - 0.06} d={0.1} x={-W / 2 + (W / channels) * (i + 0.5)} y={0.06} z={back + 0.05} m={mats.fabric} r={0.045} />
          ))}
          {/* A wide print above the headboard */}
          {W >= 1.3 && (
            <group position={[0, 0, back - 0.035]}>
              <Artwork w={Math.min(1.3, W * 0.62)} h={0.7} y={H + 0.95} z={0} variant={2} frame={mats.black} />
            </group>
          )}
        </group>
      );
    }
    case "bedside":
      return (
        <group>
          <B w={W} h={H - 0.16} d={D} y={0.16} m={mats.veneer} />
          <B w={W - 0.02} h={(H - 0.16) * 0.5} d={0.012} y={0.16 + (H - 0.16) * 0.45} z={D / 2 + 0.006} m={mats.veneerX} />
          <B w={W * 0.4} h={0.01} d={0.015} y={0.16 + (H - 0.16) * 0.7} z={D / 2 + 0.015} m={mats.brass} />
          <B w={W - 0.04} h={0.006} d={0.01} y={0.155} z={D / 2 - 0.05} m={mats.led} />
          <Cyl r={0.05} r2={0.08} h={0.18} y={H} x={W * 0.2} m={fittings.pot} />
          <Cyl r={0.09} r2={0.11} h={0.14} y={H + 0.2} x={W * 0.2} m={glowMaterial("#ffe2b8", 0.8)} />
        </group>
      );
    case "wardrobe":
    case "kitchen-tall":
    case "shoe-rack": {
      const isWard = item.model === "wardrobe";
      const loft = isWard && H > 2.2 ? Math.min(0.6, H - 2.1) : 0;
      const body = H - loft;
      const n = Math.max(2, Math.round(W / (isWard ? 0.5 : 0.6)));
      return (
        <group>
          <B w={W} h={H} d={D - 0.02} z={-0.01} m={mats.laminate2} />
          <B w={W - 0.04} h={0.08} d={0.01} z={D / 2 - 0.02} m={fittings.shadowGap} />
          <Shutters W={W} H={body - 0.1} D={D - 0.02} n={n} y={0.1} a={mats.laminate} b={mats.laminate2} twoTone={isWard} handle={isWard ? mats.black : mats.steel} />
          {loft > 0 && <Shutters W={W} H={loft - 0.006} D={D - 0.02} n={n} y={body + 0.003} a={mats.laminate} b={mats.laminate2} twoTone={isWard} handle={mats.black} handles={false} />}
          {item.model === "shoe-rack" && <S w={W * 0.55} h={0.07} d={D - 0.04} x={-W * 0.2} y={H} m={mats.fabric} r={0.03} />}
        </group>
      );
    }
    case "dresser":
      return (
        <group>
          <B w={W} h={0.5} d={D * 0.7} y={0.72} z={-D * 0.15} m={mats.veneer} />
          <B w={W - 0.02} h={0.18} d={0.012} y={1.0} z={D * 0.2 + 0.006} m={mats.laminate} />
          <B w={W * 0.6} h={Math.max(0.6, H - 1.35)} d={0.015} y={1.35} z={back + 0.01} m={fittings.mirror} />
          <B w={W * 0.6 + 0.03} h={Math.max(0.6, H - 1.35) + 0.03} d={0.008} y={1.335} z={back} m={mats.led} />
          <S w={0.4} h={0.45} d={0.4} y={0} z={D / 2 + 0.15} m={mats.fabric} r={0.06} />
        </group>
      );
    case "pooja":
      return (
        <group>
          <B w={W} h={0.12} d={D + 0.1} z={0.05} m={finishMaterial("stone-black-galaxy", "stone-black-galaxy")} />
          <B w={W - 0.2} h={0.55} d={D - 0.05} y={0.12} z={-0.025} m={mats.laminate} />
          <B w={W - 0.2} h={0.03} d={D} y={0.67} m={finishMaterial("stone-statuario-slab", "stone-statuario-slab")} />
          <B w={W - 0.2} h={H - 0.7} d={0.03} y={0.7} z={back + 0.02} m={finishMaterial("stone-statuario-slab", "stone-statuario-slab")} />
          {[-1, 1].map((s) => (
            <group key={s}>
              <Cyl r={0.07} h={H - 0.12} x={s * (W / 2 - 0.07)} y={0.12} z={D / 2 - 0.07} m={mats.veneer} />
              <B w={0.01} h={0.4} d={0.01} x={s * (W / 2 - 0.25)} y={H - 0.55} z={0.05} m={mats.brass} />
              <Cyl r={0.04} r2={0.06} h={0.09} x={s * (W / 2 - 0.25)} y={H - 0.65} z={0.05} m={mats.brass} />
            </group>
          ))}
          <B w={W + 0.12} h={0.12} d={D + 0.12} y={H - 0.12} m={mats.veneer} />
          <B w={0.008} h={H - 0.85} d={0.01} x={-(W - 0.2) / 2 + 0.02} y={0.72} z={back + 0.05} m={mats.led} />
          <B w={0.008} h={H - 0.85} d={0.01} x={(W - 0.2) / 2 - 0.02} y={0.72} z={back + 0.05} m={mats.led} />
        </group>
      );
    case "bookshelf": {
      const shelves = Math.max(3, Math.round(H / 0.38));
      return (
        <group>
          <B w={0.03} h={H} d={D} x={-W / 2 + 0.015} m={mats.veneer} />
          <B w={0.03} h={H} d={D} x={W / 2 - 0.015} m={mats.veneer} />
          <B w={W} h={H} d={0.015} z={back + 0.008} m={mats.veneerX} />
          {Array.from({ length: shelves + 1 }, (_, i) => {
            const y = (H - 0.03) * (i / shelves);
            return (
              <group key={i}>
                <B w={W - 0.06} h={0.03} d={D - 0.02} y={y} m={mats.veneerX} />
                {i > 0 && <B w={W - 0.1} h={0.006} d={0.01} y={y - 0.008} z={D / 2 - 0.05} m={mats.led} />}
                {i < shelves && (
                  <>
                    <B w={0.18} h={0.24} d={D * 0.6} x={-W / 4} y={y + 0.03} m={i % 2 ? mats.laminate2 : mats.cushionB} />
                    <Cyl r={0.05} r2={0.07} h={0.18} x={W / 4} y={y + 0.03} m={fittings.pot} />
                  </>
                )}
              </group>
            );
          })}
        </group>
      );
    }
    case "kitchen-base":
    case "vanity": {
      const vanity = item.model === "vanity";
      const n = Math.max(1, Math.round(W / 0.45));
      return (
        <group>
          {!vanity && <B w={W - 0.02} h={0.1} d={D - 0.08} z={-0.04} m={mats.black} />}
          <B w={W} h={H - 0.14} d={D - 0.04} y={vanity ? 0.25 : 0.1} z={-0.02} m={mats.laminate2} />
          <Shutters W={W} H={H - (vanity ? 0.3 : 0.14)} D={D - 0.04} n={n} y={vanity ? 0.25 : 0.1} a={mats.laminate} b={mats.laminate2} twoTone={false} handle={mats.steel} handles={false} />
          <B w={W - 0.02} h={0.012} d={0.012} y={H - 0.07} z={D / 2 - 0.015} m={mats.steel} />
          <B w={W + 0.02} h={0.04} d={D + 0.02} y={H - 0.04} m={mats.worktop} />
          {vanity && <S w={Math.min(0.5, W * 0.6)} h={0.13} d={0.36} y={H} m={fittings.porcelain} r={0.06} />}
          {vanity && <B w={W - 0.04} h={0.008} d={0.01} y={0.24} z={D / 2 - 0.05} m={mats.led} />}
        </group>
      );
    }
    case "fridge":
      return (
        <group>
          <S w={W - 0.04} h={H} d={D - 0.08} z={-0.04} m={mats.steel} r={0.02} />
          <B w={0.006} h={H - 0.1} d={0.004} y={0.05} z={D / 2 - 0.078} m={fittings.shadowGap} />
          <B w={0.02} h={0.5} d={0.03} x={-0.05} y={H * 0.45} z={D / 2 - 0.06} m={mats.black} />
        </group>
      );
    case "swing":
      return (
        <group>
          <B w={W} h={0.05} d={D * 0.85} y={0.42} m={mats.veneerX} />
          <B w={W} h={0.03} d={D * 0.85 + 0.04} y={0.39} m={mats.brass} />
          <S w={W - 0.2} h={0.08} d={D * 0.7} y={0.47} m={mats.fabric} r={0.03} />
          {[-1, 1].flatMap((sx) =>
            [-1, 1].map((sz) => <Cyl key={`${sx}${sz}`} r={0.008} h={ceiling - 0.45} x={sx * (W / 2 - 0.06)} y={0.45} z={sz * (D * 0.38)} m={mats.brass} />),
          )}
        </group>
      );
    case "plant":
      return <Plant s={Math.min(1.6, Math.max(0.6, H / 1.1))} />;
    case "rug":
      return <S w={W} h={0.014} d={D} m={mats.rug} r={0.006} />;
    case "desk":
      return (
        <group>
          <B w={W} h={0.04} d={D} y={H - 0.04} m={mats.veneerX} />
          <B w={0.45} h={H - 0.04} d={D - 0.04} x={W / 2 - 0.225} m={mats.laminate} />
          <B w={0.03} h={H - 0.04} d={D - 0.04} x={-W / 2 + 0.015} m={mats.veneer} />
        </group>
      );
    case "kitchen-corner": {
      // Square carousel corner (front and side shutters) or a blind corner (one shutter, blank end).
      const square = Math.abs(W - D) < 0.05;
      return (
        <group>
          <B w={W - 0.02} h={0.1} d={D - 0.08} z={-0.04} m={mats.black} />
          <B w={W} h={H - 0.14} d={D - 0.04} y={0.1} z={-0.02} m={mats.laminate2} />
          <Shutters W={square ? W * 0.5 : W * 0.55} H={H - 0.14} D={D - 0.04} n={1} y={0.1} a={mats.laminate} b={mats.laminate2} twoTone={false} handle={mats.steel} handles={false} />
          {square && (
            <group position={[-W / 4, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <Shutters W={D * 0.5} H={H - 0.14} D={W * 0.5 - 0.04} n={1} y={0.1} a={mats.laminate} b={mats.laminate2} twoTone={false} handle={mats.steel} handles={false} />
            </group>
          )}
          <B w={W + 0.02} h={0.04} d={D + 0.02} y={H - 0.04} m={mats.worktop} />
        </group>
      );
    }
    case "kitchen-sink":
    case "kitchen-hob":
    case "dishwasher":
    case "washing-machine": {
      const appliance = item.model === "dishwasher" || item.model === "washing-machine";
      const n = Math.max(1, Math.round(W / 0.45));
      return (
        <group>
          <B w={W - 0.02} h={0.1} d={D - 0.08} z={-0.04} m={mats.black} />
          {appliance ? (
            <>
              <S w={W - 0.01} h={H - 0.06} d={D - 0.06} y={0.02} z={-0.02} m={item.model === "washing-machine" ? fittings.porcelain : mats.steel} r={0.015} />
              {item.model === "washing-machine" ? (
                <>
                  <Cyl r={W * 0.3} h={0.02} x={0} y={0.42} z={D / 2 - 0.02} m={fittings.glass} />
                  <B w={W - 0.06} h={0.08} d={0.01} y={H - 0.16} z={D / 2 - 0.03} m={mats.steel} />
                </>
              ) : (
                <B w={W - 0.08} h={0.03} d={0.03} y={H - 0.14} z={D / 2 - 0.02} m={mats.black} />
              )}
            </>
          ) : (
            <>
              <B w={W} h={H - 0.14} d={D - 0.04} y={0.1} z={-0.02} m={mats.laminate2} />
              <Shutters W={W} H={H - 0.14} D={D - 0.04} n={n} y={0.1} a={mats.laminate} b={mats.laminate2} twoTone={false} handle={mats.steel} handles={false} />
              <B w={W - 0.02} h={0.012} d={0.012} y={H - 0.07} z={D / 2 - 0.015} m={mats.steel} />
            </>
          )}
          <B w={W + 0.02} h={0.04} d={D + 0.02} y={H - 0.04} m={mats.worktop} />
          {item.model === "kitchen-sink" && (
            <group position={[W > 1 ? -W * 0.18 : 0, H, 0]}>
              <B w={Math.min(0.55, W * 0.6)} h={0.006} d={0.42} y={0.001} m={mats.steel} />
              <B w={Math.min(0.5, W * 0.55)} h={0.004} d={0.37} y={0.006} m={fittings.shadowGap} />
              <Cyl r={0.018} h={0.3} z={-0.24} m={mats.steel} />
              <B w={0.03} h={0.03} d={0.2} y={0.28} z={-0.15} m={mats.steel} />
            </group>
          )}
          {item.model === "kitchen-sink" && W > 1 && <B w={W * 0.32} h={0.004} d={0.42} x={W * 0.27} y={H + 0.002} m={mats.steel} />}
          {item.model === "kitchen-hob" && (
            <group position={[0, H, 0]}>
              <B w={Math.min(0.86, W - 0.06)} h={0.008} d={0.5} y={0.004} m={fittings.screen} />
              {(W > 0.8 ? [-0.2, 0.2, -0.2, 0.2] : [-0.2, 0, 0.2]).map((x, i) => (
                <Cyl key={i} r={0.07} h={0.02} x={x} y={0.012} z={W > 0.8 ? (i < 2 ? -0.1 : 0.1) : 0} m={mats.black} />
              ))}
            </group>
          )}
        </group>
      );
    }
    case "kitchen-wall": {
      const n = Math.max(1, Math.round(W / 0.45));
      return (
        <group>
          <B w={W} h={H} d={D - 0.02} z={-0.01} m={mats.laminate2} />
          <Shutters W={W} H={H - 0.006} D={D - 0.02} n={n} y={0.003} a={mats.laminate} b={mats.laminate2} twoTone={false} handle={mats.steel} handles={false} />
          {/* Under-cabinet strip light */}
          <B w={W - 0.04} h={0.008} d={0.012} y={-0.004} z={D / 2 - 0.06} m={mats.led} />
        </group>
      );
    }
    case "chimney":
      return (
        <group>
          <S w={W} h={0.08} d={D} m={mats.steel} r={0.01} />
          <B w={W * 0.9} h={0.004} d={D - 0.06} y={-0.002} m={fittings.shadowGap} />
          <B w={W * 0.36} h={H - 0.08} d={0.3} y={0.08} z={back + 0.16} m={mats.steel} />
        </group>
      );
    case "oven-tall":
      return (
        <group>
          <B w={W} h={H} d={D - 0.02} z={-0.01} m={mats.laminate2} />
          <Shutters W={W} H={0.7} D={D - 0.02} n={1} y={0.1} a={mats.laminate} b={mats.laminate2} twoTone={false} handle={mats.steel} />
          <B w={W - 0.04} h={0.58} d={0.02} y={0.82} z={D / 2 - 0.02} m={fittings.screen} />
          <B w={W - 0.12} h={0.02} d={0.03} y={1.36} z={D / 2} m={mats.steel} />
          <B w={W - 0.04} h={0.38} d={0.02} y={1.42} z={D / 2 - 0.02} m={fittings.screen} />
          <Shutters W={W} H={H - 1.84} D={D - 0.02} n={1} y={1.82} a={mats.laminate} b={mats.laminate2} twoTone={false} handle={mats.steel} />
        </group>
      );
    case "microwave":
      return (
        <group>
          <S w={W} h={H} d={D} m={mats.black} r={0.01} />
          <B w={W * 0.66} h={H * 0.75} d={0.005} x={-W * 0.12} y={H * 0.12} z={D / 2} m={fittings.screen} />
        </group>
      );
    case "kitchen-props": {
      // Canisters, a cutting board, a kettle (or pots), arranged along the counter's back.
      const pots = item.widthMm < 700;
      return (
        <group>
          {(pots ? [-0.18, 0.05] : [-W / 2 + 0.08, -W / 2 + 0.19, -W / 2 + 0.3]).map((x, i) => (
            <Cyl key={i} r={pots ? 0.1 : 0.05} r2={pots ? 0.09 : undefined} h={pots ? 0.14 - i * 0.03 : 0.16 + (i % 2) * 0.05} x={x} z={back + 0.1} m={pots ? mats.steel : fittings.porcelain} />
          ))}
          {!pots && <B w={0.3} h={0.02} d={0.22} x={W / 2 - 0.3} z={0.02} m={mats.veneerX} />}
          {!pots && <Cyl r={0.08} r2={0.065} h={0.2} x={W / 2 - 0.1} z={back + 0.12} m={mats.steel} />}
          {pots && <Cyl r={0.06} h={0.18} x={0.24} z={back + 0.1} m={fittings.porcelain} />}
        </group>
      );
    }
    case "open-shelf":
      return (
        <group>
          <B w={W} h={0.03} d={D} m={mats.veneerX} />
          {[-W / 2 + 0.1, -W / 2 + 0.22, W / 2 - 0.2].map((x, i) => (
            <Cyl key={i} r={0.045} h={0.14 + (i % 2) * 0.04} x={x} y={0.03} m={i === 2 ? mats.steel : fittings.glass} />
          ))}
          <Plant s={0.35} />
        </group>
      );
    default:
      return <B w={W} h={H} d={D} m={mats.veneer} />;
  }
}
