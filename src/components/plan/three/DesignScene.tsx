"use client";

import { useEffect, useMemo, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { defaultRoomDesign, kelvinColour, type RoomDesign } from "@/lib/finishes";
import { mmPerPx, openingHeights, pointInPolygon, polygonAreaPx, type PlanData, type Pt, type Room } from "@/lib/plan";
import { boxGeometryM, finishMaterial, fittings, glowMaterial } from "./materials";

export const DOOR_HEAD = 2.1;
export const WINDOW_SILL = 0.9;
const SKIRTING = 0.1;

/* ------------------------------------------------------------ geometry */

type V2 = { x: number; z: number };
export type EdgeOpening = { s: number; e: number; kind: "door" | "window" | "opening"; sill: number; head: number };
export type RoomEdge = {
  a: V2;
  b: V2;
  len: number;
  dir: V2;
  /** Points into the room. */
  normal: V2;
  openings: EdgeOpening[];
  /** How far into the room the wall's face is from the room outline (walls can stand a little proud). */
  face: number;
};
export type RoomShell = {
  room: Room;
  pts: V2[];
  min: V2;
  max: V2;
  rect: boolean;
  centre: V2;
  edges: RoomEdge[];
  design: RoomDesign;
};

/** Each room's outline in metres, its walls' inward faces and the doors and windows on them. */
export function roomShells(plan: PlanData): RoomShell[] {
  const mmPx = mmPerPx(plan)!;
  const m = (p: Pt): V2 => ({ x: (p.x * mmPx) / 1000, z: (p.y * mmPx) / 1000 });
  const walls = plan.walls.map((w) => {
    const a = m(w.a);
    const b = m(w.b);
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { id: w.id, a, b, len, dir: { x: (b.x - a.x) / len, z: (b.z - a.z) / len }, t: w.thicknessMm / 1000 };
  });
  return plan.rooms.map((room) => {
    const pts = room.points.map(m);
    const xs = pts.map((p) => p.x);
    const zs = pts.map((p) => p.z);
    const min = { x: Math.min(...xs), z: Math.min(...zs) };
    const max = { x: Math.max(...xs), z: Math.max(...zs) };
    const areaPx = polygonAreaPx(room.points);
    const rect = pts.length === 4 && Math.abs(areaPx * (mmPx / 1000) ** 2 - (max.x - min.x) * (max.z - min.z)) < 0.02 * (max.x - min.x) * (max.z - min.z);
    const inside = (p: V2) => pointInPolygon({ x: p.x, y: p.z }, pts.map((q) => ({ x: q.x, y: q.z })));
    const edges: RoomEdge[] = pts.map((a, i) => {
      const b = pts[(i + 1) % pts.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const dir = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      let normal = { x: -dir.z, z: dir.x };
      if (!inside({ x: mid.x + normal.x * 0.05, z: mid.z + normal.z * 0.05 })) normal = { x: dir.z, z: -dir.x };
      // The nearest parallel wall along this side: finishes must sit on its face, not inside it.
      let face = 0;
      for (const w of walls) {
        if (Math.abs(w.dir.x * dir.z - w.dir.z * dir.x) > 0.05) continue;
        const off = (w.a.x - a.x) * normal.x + (w.a.z - a.z) * normal.z;
        if (Math.abs(off) > w.t / 2 + 0.2) continue;
        const s0 = (w.a.x - a.x) * dir.x + (w.a.z - a.z) * dir.z;
        const s1 = (w.b.x - a.x) * dir.x + (w.b.z - a.z) * dir.z;
        if (Math.min(Math.max(s0, s1), len) - Math.max(Math.min(s0, s1), 0) < len * 0.3) continue;
        face = Math.max(face, off + w.t / 2);
      }
      const openings: EdgeOpening[] = [];
      for (const o of plan.openings) {
        const w = walls.find((x) => x.id === o.wallId);
        if (!w) continue;
        if (Math.abs(w.dir.x * dir.z - w.dir.z * dir.x) > 0.05) continue; // not parallel
        const c = { x: w.a.x + (w.b.x - w.a.x) * o.t, z: w.a.z + (w.b.z - w.a.z) * o.t };
        const off = Math.abs((c.x - a.x) * normal.x + (c.z - a.z) * normal.z);
        if (off > w.t / 2 + 0.15) continue;
        const half = o.widthMm / 2000;
        const along = (c.x - a.x) * dir.x + (c.z - a.z) * dir.z;
        const s = Math.max(0, along - half);
        const e = Math.min(len, along + half);
        if (e - s > 0.1) openings.push({ s, e, kind: o.kind, ...openingHeights(o) });
      }
      return { a, b, len, dir, normal, openings: openings.sort((p, q) => p.s - q.s), face: Math.min(face, 0.3) };
    });
    const design = plan.design.rooms[room.id] ?? defaultRoomDesign(room.type, plan.design.roomThemes[room.id] ?? plan.design.theme);
    return { room, pts, min, max, rect, centre: { x: (min.x + max.x) / 2, z: (min.z + max.z) / 2 }, edges, design };
  });
}

type Piece = { s: number; e: number; y0: number; y1: number };

/** Solid parts of a wall face around its openings. */
function facePieces(len: number, openings: EdgeOpening[], height: number): Piece[] {
  const out: Piece[] = [];
  let cursor = 0;
  for (const o of openings) {
    if (o.s > cursor) out.push({ s: cursor, e: o.s, y0: 0, y1: height });
    if (o.sill > 0) out.push({ s: o.s, e: o.e, y0: 0, y1: o.sill });
    out.push({ s: o.s, e: o.e, y0: Math.min(o.head, height), y1: height });
    cursor = Math.max(cursor, o.e);
  }
  if (len > cursor) out.push({ s: cursor, e: len, y0: 0, y1: height });
  return out.filter((p) => p.e - p.s > 0.005 && p.y1 - p.y0 > 0.005);
}

/** A thin panel lying on a room edge, `inset` metres into the room, from s to e along it. */
function EdgePanel({ edge, s, e, y0, y1, inset, depth, m }: { edge: RoomEdge; s: number; e: number; y0: number; y1: number; inset: number; depth: number; m: THREE.Material }) {
  const c = (s + e) / 2;
  const off = edge.face + inset + depth / 2;
  const x = edge.a.x + edge.dir.x * c + edge.normal.x * off;
  const z = edge.a.z + edge.dir.z * c + edge.normal.z * off;
  const ry = -Math.atan2(edge.dir.z, edge.dir.x);
  return <mesh geometry={boxGeometryM(e - s, y1 - y0, depth)} material={m} position={[x, (y0 + y1) / 2, z]} rotation={[0, ry, 0]} castShadow receiveShadow />;
}

/* ---------------------------------------------------------- room shell */

function FeatureWall({ edge, design, height }: { edge: RoomEdge; design: RoomDesign; height: number }) {
  const { style, finish } = design.accent;
  const top = height;
  const solid = facePieces(edge.len, edge.openings, top);
  const led = useMemo(() => glowMaterial(kelvinColour(design.ceiling.kelvin), 3), [design.ceiling.kelvin]);
  if (style === "paint" || style === "stone")
    return (
      <>
        {solid.map((p, i) => (
          <EdgePanel key={i} edge={edge} s={p.s} e={p.e} y0={Math.max(p.y0, style === "stone" ? 0 : SKIRTING)} y1={p.y1} inset={0.004} depth={style === "stone" ? 0.025 : 0.003} m={finishMaterial(finish, "paint-terracotta")} />
        ))}
      </>
    );
  if (style === "fluted") {
    // Vertical wooden flutes: 45 mm slats with 15 mm shadow gaps, wall to ceiling.
    const slats: number[] = [];
    for (let s = 0.03; s < edge.len - 0.03; s += 0.06) if (!edge.openings.some((o) => s > o.s - 0.03 && s < o.e + 0.03)) slats.push(s);
    const m = finishMaterial(finish, "veneer-walnut");
    return (
      <>
        <EdgePanel edge={edge} s={0} e={edge.len} y0={0} y1={top} inset={0.003} depth={0.004} m={finishMaterial(finish, "veneer-walnut", { rotate: true })} />
        {slats.map((s, i) => (
          <EdgePanel key={i} edge={edge} s={s - 0.0225} e={s + 0.0225} y0={0} y1={top} inset={0.007} depth={0.02} m={m} />
        ))}
      </>
    );
  }
  if (style === "panel-moulding") {
    const w = Math.min(edge.len * 0.6, 2.4);
    const s = (edge.len - w) / 2;
    const m = finishMaterial(finish, "paint-ivory");
    return (
      <>
        {solid.map((p, i) => (
          <EdgePanel key={i} edge={edge} s={p.s} e={p.e} y0={Math.max(p.y0, SKIRTING)} y1={p.y1} inset={0.004} depth={0.003} m={m} />
        ))}
        {/* Raised frame with a hidden LED strip behind its edge. */}
        {[
          [s, s + 0.04, 0.35, top - 0.35],
          [s + w - 0.04, s + w, 0.35, top - 0.35],
          [s, s + w, 0.35, 0.39],
          [s, s + w, top - 0.39, top - 0.35],
        ].map(([a, b, y0, y1], i) => (
          <EdgePanel key={i} edge={edge} s={a} e={b} y0={y0} y1={y1} inset={0.007} depth={0.025} m={fittings.gypsum} />
        ))}
        <EdgePanel edge={edge} s={s + 0.05} e={s + w - 0.05} y0={0.4} y1={0.41} inset={0.006} depth={0.004} m={led} />
        <EdgePanel edge={edge} s={s + 0.05} e={s + w - 0.05} y0={top - 0.41} y1={top - 0.4} inset={0.006} depth={0.004} m={led} />
      </>
    );
  }
  if (style === "slab") {
    // A book-matched marble slab in the middle of the wall, framed by vertical light strips.
    const w = Math.min(edge.len * 0.55, 2.6);
    const s = (edge.len - w) / 2;
    return (
      <>
        <EdgePanel edge={edge} s={s} e={s + w} y0={0} y1={top} inset={0.005} depth={0.02} m={finishMaterial(finish, "stone-statuario-slab")} />
        <EdgePanel edge={edge} s={s - 0.02} e={s - 0.008} y0={0} y1={top} inset={0.006} depth={0.01} m={led} />
        <EdgePanel edge={edge} s={s + w + 0.008} e={s + w + 0.02} y0={0} y1={top} inset={0.006} depth={0.01} m={led} />
      </>
    );
  }
  return null;
}

function Ceiling({ shell, height, kelvin, night, rich, photo }: { shell: RoomShell; height: number; kelvin: number; night: boolean; rich: boolean; photo: boolean }) {
  const { design, min, max, rect } = shell;
  const c = design.ceiling;
  const type = rect ? c.type : "plain";
  const drop = type === "plain" ? 0 : Math.max(0.12, c.dropMm / 1000);
  const band = Math.min(c.bandMm / 1000, (max.x - min.x) / 3, (max.z - min.z) / 3);
  const W = max.x - min.x;
  const D = max.z - min.z;
  const cx = shell.centre.x;
  const cz = shell.centre.z;
  const colour = kelvinColour(kelvin);
  const led = useMemo(() => glowMaterial(colour, night ? 6 : 1.2), [colour, night]);
  const disc = useMemo(() => glowMaterial(colour, night ? 9 : 2.5), [colour, night]);
  const veneer = finishMaterial(design.veneer, "veneer-walnut", { rotate: true });
  const rafters = Math.max(2, Math.round(W / 0.6));

  const slab = (
    <mesh position={[cx, height, cz]} rotation={[Math.PI / 2, 0, 0]} material={type === "wood-panel" ? veneer : fittings.gypsum} castShadow receiveShadow>
      <planeGeometry args={[W + 0.02, D + 0.02]} />
    </mesh>
  );

  // Downlights: along the false-ceiling band, about every 1.2 m; or a grid for plain ceilings.
  const spots: V2[] = [];
  if (c.downlights) {
    if (type === "peripheral" || type === "tray") {
      const inset = band / 2;
      const nx = Math.max(1, Math.round((W - band) / 1.2));
      const nz = Math.max(1, Math.round((D - band) / 1.2));
      for (let i = 0; i <= nx; i++) {
        const x = min.x + inset + ((W - band) * i) / nx;
        spots.push({ x, z: min.z + inset }, { x, z: max.z - inset });
      }
      for (let i = 1; i < nz; i++) {
        const z = min.z + inset + ((D - band) * i) / nz;
        spots.push({ x: min.x + inset, z }, { x: max.x - inset, z });
      }
    } else {
      const nx = Math.max(1, Math.round(W / 1.5));
      const nz = Math.max(1, Math.round(D / 1.5));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) spots.push({ x: min.x + (W * (i + 0.5)) / nx, z: min.z + (D * (j + 0.5)) / nz });
    }
  }
  const spotY = type === "peripheral" || type === "tray" ? height - drop : type === "wood-panel" ? height - drop : height;

  return (
    <group>
      {type === "wood-panel" ? (
        <mesh position={[cx, height - drop, cz]} rotation={[Math.PI / 2, 0, 0]} material={veneer} castShadow receiveShadow>
          <planeGeometry args={[W + 0.02, D + 0.02]} />
        </mesh>
      ) : (
        slab
      )}
      {(type === "peripheral" || type === "tray") && (
        <>
          {/* The gypsum band around the room, with its inner lip. */}
          {[
            [cx, min.z + band / 2, W, band],
            [cx, max.z - band / 2, W, band],
            [min.x + band / 2, cz, band, D - band * 2],
            [max.x - band / 2, cz, band, D - band * 2],
          ].map(([x, z, w, d], i) => (
            <mesh key={i} geometry={boxGeometryM(w, drop, d)} material={fittings.gypsum} position={[x, height - drop / 2, z]} castShadow receiveShadow />
          ))}
          {type === "tray" && (
            <>
              {[
                [cx, min.z + band + 0.2, W - band * 2, 0.4],
                [cx, max.z - band - 0.2, W - band * 2, 0.4],
                [min.x + band + 0.2, cz, 0.4, D - band * 2 - 0.8],
                [max.x - band - 0.2, cz, 0.4, D - band * 2 - 0.8],
              ].map(([x, z, w, d], i) => (
                <mesh key={`t${i}`} geometry={boxGeometryM(w, drop / 2, d)} material={fittings.gypsum} position={[x, height - drop / 4, z]} castShadow receiveShadow />
              ))}
            </>
          )}
          {/* Cove: an LED strip hidden on the band's inner edge, washing the recessed ceiling. */}
          {c.cove &&
            [
              [cx, min.z + band - 0.02, W - band * 2, 0.012],
              [cx, max.z - band + 0.02, W - band * 2, 0.012],
              [min.x + band - 0.02, cz, 0.012, D - band * 2],
              [max.x - band + 0.02, cz, 0.012, D - band * 2],
            ].map(([x, z, w, d], i) => <mesh key={`c${i}`} geometry={boxGeometryM(w, 0.012, d)} material={led} position={[x, height - drop + 0.06, z]} />)}
          {c.cove && (night || photo) && rich && <CoveLights dim={!night} min={min} max={max} band={band} y={height - drop + 0.08} colour={colour} />}
        </>
      )}
      {type === "rafters" &&
        Array.from({ length: rafters }, (_, i) => (
          <mesh key={i} geometry={boxGeometryM(0.1, 0.15, D)} material={finishMaterial(design.veneer, "veneer-teak")} position={[min.x + (W * (i + 0.5)) / rafters, height - 0.075, cz]} castShadow />
        ))}
      {spots.map((p, i) => (
        <group key={i} position={[p.x, spotY - 0.002, p.z]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={disc}>
            <circleGeometry args={[0.04, 20]} />
          </mesh>
          {/* A photo has every light on (as a styled shoot would), dimmer by day; the live view keeps it light. */}
          {(night || photo) && rich && (photo || i < 10) && <SpotDown colour={colour} intensity={night ? 6 : 1.2} />}
        </group>
      ))}
      {c.fan && <Fan x={cx} z={cz} y={height - drop} m={finishMaterial(design.veneer, "veneer-walnut")} />}
      {/* Day photo: soft daylight bounced around the room (as interior photographers light a space), from a broad panel facing down. */}
      {photo && !night && rich && <rectAreaLight position={[cx, height - drop - 0.02, cz]} rotation={[-Math.PI / 2, 0, 0]} width={W * 0.7} height={D * 0.7} intensity={2.2} color="#fffaf2" />}
    </group>
  );
}

/** A downlight's beam, aimed straight down (its target must be in the scene to be honoured). */
function SpotDown({ colour, intensity = 6 }: { colour: string; intensity?: number }) {
  const [target, setTarget] = useState<THREE.Object3D | null>(null);
  return (
    <>
      <object3D ref={setTarget} position={[0, -1, 0]} />
      {target && <spotLight position={[0, -0.02, 0]} target={target} angle={0.75} penumbra={0.85} intensity={intensity} distance={6} decay={2} color={colour} />}
    </>
  );
}

/** Rect area lights along the cove, facing up and inward, for the soft glow on the recessed ceiling. */
function CoveLights({ min, max, band, y, colour, dim = false }: { min: V2; max: V2; band: number; y: number; colour: string; dim?: boolean }) {
  const W = max.x - min.x - band * 2;
  const D = max.z - min.z - band * 2;
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  const lights: { p: [number, number, number]; w: number; ry: number }[] = [
    { p: [cx, y, min.z + band], w: W, ry: 0 },
    { p: [cx, y, max.z - band], w: W, ry: Math.PI },
    { p: [min.x + band, y, cz], w: D, ry: Math.PI / 2 },
    { p: [max.x - band, y, cz], w: D, ry: -Math.PI / 2 },
  ];
  return (
    <>
      {lights.map((l, i) => (
        // RectAreaLight shines along its local -z; tilt it to wash up and across the ceiling.
        <rectAreaLight key={i} position={l.p} rotation={[Math.PI / 2.6, l.ry, 0, "YXZ"]} width={l.w} height={0.08} intensity={dim ? 4 : 22} color={colour} />
      ))}
    </>
  );
}

function Fan({ x, y, z, m }: { x: number; y: number; z: number; m: THREE.Material }) {
  const black = finishMaterial("metal-black", "metal-black");
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, -0.15, 0]} material={black}>
        <cylinderGeometry args={[0.012, 0.012, 0.3, 8]} />
      </mesh>
      <mesh position={[0, -0.33, 0]} material={black} castShadow>
        <cylinderGeometry args={[0.09, 0.07, 0.08, 24]} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[Math.cos((i * 2 * Math.PI) / 3) * 0.42, -0.33, Math.sin((i * 2 * Math.PI) / 3) * 0.42]} rotation={[0.08, -(i * 2 * Math.PI) / 3, 0]} geometry={boxGeometryM(0.66, 0.008, 0.12)} material={m} castShadow />
      ))}
    </group>
  );
}

/** Walls' room-side faces, feature wall, skirting, floor and ceiling of one room. */
/* ---------------------------------------------------------------- curtains */

const drape = new THREE.MeshPhysicalMaterial({ color: "#c9b8a2", roughness: 1, sheen: 0.7, sheenRoughness: 0.8, sheenColor: new THREE.Color("#efe4d4"), side: THREE.DoubleSide });
const sheer = new THREE.MeshPhysicalMaterial({ color: "#faf7f1", roughness: 1, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
const rodMetal = new THREE.MeshStandardMaterial({ color: "#2a2725", roughness: 0.4, metalness: 0.8 });
const pleatCache = new Map<string, THREE.BufferGeometry>();

/** A gathered fabric panel: soft vertical folds about every 12 cm. */
function pleated(width: number, height: number, depth: number) {
  const key = `${width.toFixed(2)}:${height.toFixed(2)}:${depth}`;
  const hit = pleatCache.get(key);
  if (hit) return hit;
  const folds = Math.max(2, Math.round(width / 0.12));
  const g = new THREE.PlaneGeometry(width, height, folds * 8, 1);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(((pos.getX(i) + width / 2) / width) * folds * Math.PI * 2) * depth);
  g.computeVertexNormals();
  pleatCache.set(key, g);
  return g;
}

/** Curtains on a window: a rod, a drape gathered at each side and a sheer across the glass. */
function Curtains({ edge, s, e, top }: { edge: RoomEdge; s: number; e: number; top: number }) {
  const ry = -Math.atan2(edge.dir.z, edge.dir.x);
  const at = (c: number, off: number, y: number): [number, number, number] => [edge.a.x + edge.dir.x * c + edge.normal.x * (edge.face + off), y, edge.a.z + edge.dir.z * c + edge.normal.z * (edge.face + off)];
  const from = Math.max(0.02, s - 0.3);
  const to = Math.min(edge.len - 0.02, e + 0.3);
  const side = Math.min(0.5, Math.max(0.3, (e - s) * 0.22));
  const h = top - 0.02;
  return (
    <group>
      <mesh geometry={boxGeometryM(to - from + 0.08, 0.025, 0.025)} material={rodMetal} position={at((from + to) / 2, 0.14, top + 0.02)} rotation={[0, ry, 0]} castShadow />
      {[from + side / 2, to - side / 2].map((c, i) => (
        <mesh key={i} geometry={pleated(side, h, 0.035)} material={drape} position={at(c, 0.14, h / 2 + 0.01)} rotation={[0, ry, 0]} castShadow receiveShadow />
      ))}
      <mesh geometry={pleated(Math.max(0.2, to - from - side * 1.6), h, 0.02)} material={sheer} position={at((from + to) / 2, 0.09, h / 2 + 0.01)} rotation={[0, ry, 0]} />
    </group>
  );
}

/** Rooms that are dressed with curtains (not kitchens, baths or service spaces). */
const curtained = new Set(["living", "bedroom", "dining", "study", "pooja", "foyer", "other"]);

const wallHighlight = new THREE.MeshBasicMaterial({ color: "#ad7e36", transparent: true, opacity: 0.28, depthWrite: false });

export function RoomInterior({
  shell,
  height,
  showCeiling,
  night,
  rich,
  selectedEdge = -1,
  onWallClick,
  photo = false,
}: {
  shell: RoomShell;
  height: number;
  showCeiling: boolean;
  night: boolean;
  rich: boolean;
  /** The wall shown as selected (index of the room outline's edge), or -1. */
  selectedEdge?: number;
  onWallClick?: (edge: number) => void;
  /** Making a photo-quality still: all lights on. */
  photo?: boolean;
}) {
  const { design, edges } = shell;
  const wallMat = finishMaterial(design.wall, "paint-ivory");
  const skirt = finishMaterial(design.floor, "floor-beige-marble");
  const floorGeo = useMemo(() => {
    const shape = new THREE.Shape(shell.pts.map((p) => new THREE.Vector2(p.x, -p.z)));
    return new THREE.ShapeGeometry(shape);
  }, [shell.pts]);
  const accentEdge = design.accent.style !== "none" ? design.accent.edge % edges.length : -1;
  const wallTop = height;
  return (
    <group>
      <mesh geometry={floorGeo} material={finishMaterial(design.floor, "floor-beige-marble")} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} receiveShadow />
      {edges.map((edge, i) => {
        const pieces = facePieces(edge.len, edge.openings, wallTop);
        // A click (not the end of a drag) on a wall selects it.
        const click = (e: ThreeEvent<MouseEvent>) => {
          if (!onWallClick || e.delta > 4) return;
          e.stopPropagation();
          onWallClick(i);
        };
        return (
          <group key={i} onClick={click}>
            {i === selectedEdge && pieces.map((p, k) => <EdgePanel key={`h${k}`} edge={edge} s={p.s} e={p.e} y0={p.y0} y1={p.y1} inset={0.03} depth={0.002} m={wallHighlight} />)}
            {i === accentEdge ? (
              <FeatureWall edge={edge} design={design} height={wallTop} />
            ) : (
              pieces.map((p, k) => <EdgePanel key={k} edge={edge} s={p.s} e={p.e} y0={p.y0} y1={p.y1} inset={0.002} depth={0.003} m={wallMat} />)
            )}
            {pieces
              .filter((p) => p.y0 === 0)
              .map((p, k) => (
                <EdgePanel key={`s${k}`} edge={edge} s={p.s} e={p.e} y0={0} y1={SKIRTING} inset={0.005} depth={0.012} m={skirt} />
              ))}
          </group>
        );
      })}
      {curtained.has(shell.room.type) &&
        edges.flatMap((edge, i) =>
          edge.openings
            .filter((o) => o.kind === "window" && o.e - o.s > 0.4)
            .map((o, k) => <Curtains key={`cur${i}-${k}`} edge={edge} s={o.s} e={o.e} top={Math.min(height - (design.ceiling.type === "plain" ? 0.05 : Math.max(0.12, design.ceiling.dropMm / 1000) + 0.03), DOOR_HEAD + 0.45)} />),
        )}
      {showCeiling && <Ceiling shell={shell} height={height} kelvin={design.ceiling.kelvin} night={night} rich={rich} photo={photo} />}
      {/* A soft fill standing in for light bounced around the room. */}
      <pointLight position={[shell.centre.x, height * 0.75, shell.centre.z]} intensity={night ? 1.2 : 0.25} distance={Math.max(4, (shell.max.x - shell.min.x + shell.max.z - shell.min.z) * 0.8)} decay={1.5} color={night ? kelvinColour(design.ceiling.kelvin) : "#fff6ea"} />
    </group>
  );
}

/* ------------------------------------------------------- doors, windows */

/** Door leaves with frames, and window frames with glass and sills, in each opening. */
export function Openings({ plan, veneer }: { plan: PlanData; veneer: string }) {
  const mmPx = mmPerPx(plan)!;
  const leaf = finishMaterial(veneer, "veneer-walnut");
  const sill = finishMaterial("stone-crema", "stone-crema");
  const black = finishMaterial("metal-black", "metal-black");
  return (
    <>
      {plan.openings.map((o) => {
        const w = plan.walls.find((x) => x.id === o.wallId);
        if (!w) return null;
        const a = { x: (w.a.x * mmPx) / 1000, z: (w.a.y * mmPx) / 1000 };
        const b = { x: (w.b.x * mmPx) / 1000, z: (w.b.y * mmPx) / 1000 };
        const c = { x: a.x + (b.x - a.x) * o.t, z: a.z + (b.z - a.z) * o.t };
        const ry = -Math.atan2(b.z - a.z, b.x - a.x);
        const ow = o.widthMm / 1000;
        const t = w.thicknessMm / 1000;
        const { sill: S, head: Hd } = openingHeights(o);
        if (o.kind === "door") {
          // The leaf hinges at one jamb; standing open, it turns about 80° toward the side it swings to.
          const hingeX = o.hinge === "start" ? -ow / 2 + 0.05 : ow / 2 - 0.05;
          const dir = o.hinge === "start" ? 1 : -1;
          const angle = o.open ? (o.hinge === "start" ? -o.swing : o.swing) * 1.4 : 0;
          const lw = ow - 0.1;
          return (
            <group key={o.id} position={[c.x, 0, c.z]} rotation={[0, ry, 0]}>
              <mesh geometry={boxGeometryM(0.045, Hd, t + 0.02)} material={leaf} position={[-ow / 2 + 0.0225, Hd / 2, 0]} castShadow />
              <mesh geometry={boxGeometryM(0.045, Hd, t + 0.02)} material={leaf} position={[ow / 2 - 0.0225, Hd / 2, 0]} castShadow />
              <mesh geometry={boxGeometryM(ow, 0.045, t + 0.02)} material={leaf} position={[0, Hd - 0.0225, 0]} castShadow />
              <group position={[hingeX, 0, 0]} rotation={[0, angle, 0]}>
                <group position={[(dir * lw) / 2, 0, 0]}>
                  <mesh geometry={boxGeometryM(lw, Hd - 0.05, 0.035)} material={leaf} position={[0, (Hd - 0.05) / 2, 0]} castShadow receiveShadow />
                  {[0.26, 0.5, 0.74].map((f) => (
                    <mesh key={f} geometry={boxGeometryM(lw - 0.06, 0.006, 0.037)} material={black} position={[0, Hd * f, 0]} />
                  ))}
                  <mesh geometry={boxGeometryM(0.13, 0.018, 0.05)} material={black} position={[dir * (lw / 2 - 0.11), 1.02, 0]} />
                </group>
              </group>
            </group>
          );
        }
        if (o.kind === "window")
          return (
            <group key={o.id} position={[c.x, 0, c.z]} rotation={[0, ry, 0]}>
              <mesh geometry={boxGeometryM(ow + 0.06, 0.03, t + 0.08)} material={sill} position={[0, S - 0.015, 0]} receiveShadow />
              {[-1, 1].map((s) => (
                <mesh key={s} geometry={boxGeometryM(0.05, Hd - S, 0.07)} material={fittings.frameBlack} position={[s * (ow / 2 - 0.025), (S + Hd) / 2, 0]} />
              ))}
              <mesh geometry={boxGeometryM(ow, 0.05, 0.07)} material={fittings.frameBlack} position={[0, Hd - 0.025, 0]} />
              <mesh geometry={boxGeometryM(ow, 0.04, 0.07)} material={fittings.frameBlack} position={[0, S + 0.02, 0]} />
              <mesh geometry={boxGeometryM(0.035, Hd - S, 0.06)} material={fittings.frameBlack} position={[0, (S + Hd) / 2, 0]} />
              <mesh geometry={boxGeometryM(ow, 0.03, 0.06)} material={fittings.frameBlack} position={[0, S + (Hd - S) * 0.7, 0]} />
              <mesh geometry={boxGeometryM(ow - 0.05, Hd - S - 0.05, 0.008)} material={fittings.glass} position={[0, (S + Hd) / 2, 0]} />
            </group>
          );
        return null;
      })}
    </>
  );
}

/* ------------------------------------------------------------ lighting */

/** Day: sun through the windows and sky light. Night: dark sky; the rooms' own lights do the work. */
export function Lighting({ night, centre, span }: { night: boolean; centre: V2; span: number }) {
  const { scene, gl, invalidate } = useThree();
  useEffect(() => {
    RectAreaLightUniformsLib.init();
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    invalidate();
    return () => {
      env.dispose();
      pmrem.dispose();
    };
  }, [scene, gl, invalidate]);
  useEffect(() => {
    scene.environmentIntensity = night ? 0.05 : 0.4;
    scene.background = new THREE.Color(night ? "#15120e" : "#e8ecef");
    gl.toneMappingExposure = night ? 1.1 : 1;
    invalidate();
  }, [night, scene, gl, invalidate]);
  const s = Math.max(10, span);
  const [target, setTarget] = useState<THREE.Object3D | null>(null);
  return (
    <>
      {/* Sky above, warm floor bounce below: lights ceilings and false-ceiling bands as a real room would. */}
      <hemisphereLight args={[night ? "#2a3550" : "#fff7ea", night ? "#3a2a1a" : "#efe2cf", night ? 0.05 : 0.9]} />
      <object3D ref={setTarget} position={[centre.x, 0, centre.z]} />
      {!night && target && (
        <directionalLight
          position={[centre.x + s * 0.6, s * 1.1, centre.z + s * 0.4]}
          target={target}
          intensity={1.8}
          color="#fff1dc"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-s}
          shadow-camera-right={s}
          shadow-camera-top={s}
          shadow-camera-bottom={-s}
          shadow-bias={-0.0003}
          shadow-normalBias={0.02}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------- effects */

/** Ambient occlusion for contact shadows, bloom for LED strips, then tone mapping. */
export function Effects({ quality, night }: { quality: "high" | "fast"; night: boolean }) {
  const { gl, scene, camera, size } = useThree();
  const composer = useMemo(() => {
    const c = new EffectComposer(gl);
    c.addPass(new RenderPass(scene, camera));
    if (quality === "high") {
      const ao = new GTAOPass(scene, camera, size.width, size.height);
      ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1, scale: 1.1, samples: 12 });
      ao.blendIntensity = 0.85;
      c.addPass(ao);
    }
    // Bloom only by night, so LED strips and lamps glow; by day it would haze the whole picture.
    if (night) c.addPass(new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.45, 0.5, 0.85));
    c.addPass(new OutputPass());
    return c;
    // Rebuild only when the renderer, scene or camera change; size is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, quality, night]);
  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => {
    composer.setPixelRatio(gl.getPixelRatio());
    composer.setSize(size.width, size.height);
    invalidate();
  }, [composer, size, gl, invalidate]);
  useEffect(() => () => composer.dispose(), [composer]);
  useFrame((_, delta) => composer.render(delta), 1);
  return null;
}
