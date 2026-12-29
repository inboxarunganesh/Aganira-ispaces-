"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { mmPerPx, stairLandings, type PlanData } from "@/lib/plan";
import { boxGeometryM, finishMaterial } from "./materials";
import type { RoomShell } from "./DesignScene";

type V2 = { x: number; z: number };

const railMetal = new THREE.MeshStandardMaterial({ color: "#2b2b2c", roughness: 0.35, metalness: 0.75 });
const TREAD = 0.025; // granite tread slab
const WAIST = 0.15; // RCC waist under the steps

/**
 * Stairs rising through the floor-to-floor height: RCC steps with granite treads, landings
 * between flights, and a steel handrail on any side that has no wall beside it.
 */
export function Stairs({ plan, height }: { plan: PlanData; height: number }) {
  const mmPx = mmPerPx(plan);
  const body = finishMaterial("paint-white", "paint-white");
  const tread = finishMaterial("floor-tan-granite", "floor-grey-stone");
  const parts = useMemo(() => {
    if (!mmPx || !plan.stairs.length) return null;
    const m = (p: { x: number; y: number }): V2 => ({ x: (p.x * mmPx) / 1000, z: (p.y * mmPx) / 1000 });
    const total = plan.stairs.reduce((n, f) => n + f.steps, 0);
    const riser = height / total;
    const walls = plan.walls.map((w) => ({ a: m(w.a), b: m(w.b), t: w.thicknessMm / 1000 }));
    /** Whether a wall runs along this line (so it needs no railing). */
    const walled = (p: V2, q: V2) => {
      const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      let near = 0;
      for (let k = 0; k <= 8; k++) {
        const s = { x: p.x + ((q.x - p.x) * k) / 8, z: p.z + ((q.z - p.z) * k) / 8 };
        if (
          walls.some((w) => {
            const ex = w.b.x - w.a.x;
            const ez = w.b.z - w.a.z;
            const l2 = ex * ex + ez * ez || 1;
            const t = Math.max(0, Math.min(1, ((s.x - w.a.x) * ex + (s.z - w.a.z) * ez) / l2));
            return Math.hypot(s.x - (w.a.x + ex * t), s.z - (w.a.z + ez * t)) < w.t / 2 + 0.12;
          })
        )
          near++;
      }
      return near >= 5 && len > 0;
    };
    let climbed = 0;
    const flights = plan.stairs.map((f) => {
      const a = m(f.a);
      const b = m(f.b);
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const u = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
      const n = { x: -u.z, z: u.x };
      const width = f.widthMm / 1000;
      const ry = -Math.atan2(u.z, u.x);
      const h0 = climbed * riser;
      climbed += f.steps;
      const going = len / f.steps;
      const steps = Array.from({ length: f.steps }, (_, k) => {
        const top = h0 + (k + 1) * riser;
        const bottom = Math.max(0, top - riser - WAIST);
        const c = (k + 0.5) * going;
        return { x: a.x + u.x * c, z: a.z + u.z * c, top, bottom, going };
      });
      // Railings on open sides: a sloped rail 0.9 m above the nosings, with a post on every other step.
      const sides = [-1, 1]
        .map((sgn) => {
          const off = (width / 2 - 0.05) * sgn;
          const p = { x: a.x + n.x * off, z: a.z + n.z * off };
          const q = { x: b.x + n.x * off, z: b.z + n.z * off };
          return walled({ x: a.x + n.x * (width / 2) * sgn, z: a.z + n.z * (width / 2) * sgn }, { x: b.x + n.x * (width / 2) * sgn, z: b.z + n.z * (width / 2) * sgn }) ? null : { p, q };
        })
        .filter((s): s is { p: V2; q: V2 } => !!s);
      return { a, u, n, len, width, ry, h0, h1: h0 + f.steps * riser, steps, sides, riser };
    });
    const landings = stairLandings(plan.stairs, mmPx).map((l) => {
      const pts = l.points.map(m);
      const x0 = Math.min(...pts.map((p) => p.x));
      const x1 = Math.max(...pts.map((p) => p.x));
      const z0 = Math.min(...pts.map((p) => p.z));
      const z1 = Math.max(...pts.map((p) => p.z));
      return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, top: flights[l.after].h1 };
    });
    return { flights, landings };
  }, [plan.stairs, plan.walls, mmPx, height]);

  if (!parts) return null;
  return (
    <group>
      {parts.flights.map((f, i) => (
        <group key={i}>
          {f.steps.map((s, k) => (
            <group key={k} position={[s.x, 0, s.z]} rotation={[0, f.ry, 0]}>
              <mesh geometry={boxGeometryM(s.going, s.top - TREAD - s.bottom, f.width)} material={body} position={[0, (s.top - TREAD + s.bottom) / 2, 0]} castShadow receiveShadow />
              {/* Granite tread with a small nosing over the riser below */}
              <mesh geometry={boxGeometryM(s.going + 0.025, TREAD, f.width)} material={tread} position={[-0.0125, s.top - TREAD / 2, 0]} castShadow receiveShadow />
            </group>
          ))}
          {f.sides.map((side, k) => {
            const run = f.len;
            const rise = f.h1 - f.h0;
            const slope = Math.hypot(run, rise);
            const mid = { x: (side.p.x + side.q.x) / 2, z: (side.p.z + side.q.z) / 2 };
            return (
              <group key={`r${k}`}>
                <group position={[mid.x, f.h0 + rise / 2 + 0.9, mid.z]} rotation={[0, f.ry, Math.atan2(rise, run)]}>
                  <mesh geometry={boxGeometryM(slope, 0.045, 0.045)} material={railMetal} castShadow />
                </group>
                {f.steps
                  .filter((_, j) => j % 2 === 0 || j === f.steps.length - 1)
                  .map((s, j) => {
                    const along = (s.x - f.a.x) * f.u.x + (s.z - f.a.z) * f.u.z;
                    const x = side.p.x + f.u.x * along;
                    const z = side.p.z + f.u.z * along;
                    return <mesh key={j} geometry={boxGeometryM(0.03, 0.9, 0.03)} material={railMetal} position={[x, s.top + 0.45, z]} castShadow />;
                  })}
              </group>
            );
          })}
        </group>
      ))}
      {parts.landings.map((l, i) => (
        <group key={`l${i}`}>
          <mesh geometry={boxGeometryM(l.w, Math.max(0.01, l.top - TREAD - Math.max(0, l.top - TREAD - WAIST - 0.1)), l.d)} material={body} position={[l.x, (l.top - TREAD + Math.max(0, l.top - TREAD - WAIST - 0.1)) / 2, l.z]} castShadow receiveShadow />
          <mesh geometry={boxGeometryM(l.w, TREAD, l.d)} material={tread} position={[l.x, l.top - TREAD / 2, l.z]} castShadow receiveShadow />
        </group>
      ))}
    </group>
  );
}

/* ----------------------------------------------------------------- parking */

const carPaint = new THREE.MeshPhysicalMaterial({ color: "#5d6a73", roughness: 0.3, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.08 });
const tyre = new THREE.MeshStandardMaterial({ color: "#1b1b1c", roughness: 0.85 });
const rim = new THREE.MeshStandardMaterial({ color: "#b9bcbf", roughness: 0.3, metalness: 0.9 });
const tinted = new THREE.MeshPhysicalMaterial({ color: "#1f272d", roughness: 0.08, metalness: 0.2, clearcoat: 1 });
const lamp = new THREE.MeshStandardMaterial({ color: "#f3efe4", emissive: "#f3efe4", emissiveIntensity: 0.4, roughness: 0.3 });
const markLine = new THREE.MeshStandardMaterial({ color: "#e9c53a", roughness: 0.8 });
const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 24);
const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.225, 16);

/** A parked car and bay lines in each parking room that is big enough for one (2.3 × 4.6 m or more). */
export function Parking({ shells }: { shells: RoomShell[] }) {
  return (
    <>
      {shells
        .filter((s) => s.room.type === "parking")
        .map((s) => {
          const w = s.max.x - s.min.x;
          const d = s.max.z - s.min.z;
          const along = w >= d; // the car lies along the longer side
          const long = Math.max(w, d);
          const short = Math.min(w, d);
          if (long < 4.4 || short < 2.2) return null;
          // Two cars side by side when the bay is wide enough.
          const cars = short >= 5.2 ? 2 : 1;
          const ry = along ? 0 : Math.PI / 2;
          return (
            <group key={s.room.id} position={[s.centre.x, 0, s.centre.z]} rotation={[0, ry, 0]}>
              {Array.from({ length: cars }, (_, i) => {
                const off = cars === 2 ? (i ? 1 : -1) * short * 0.25 : 0;
                return (
                  <group key={i} position={[0, 0, off]}>
                    <Car />
                    {/* Bay lines either side of the car */}
                    {[-1, 1].map((sgn) => (
                      <mesh key={sgn} geometry={boxGeometryM(Math.min(long - 0.4, 5), 0.004, 0.08)} material={markLine} position={[0, 0.006, sgn * Math.min(short / cars / 2 - 0.15, 1.35)]} receiveShadow />
                    ))}
                  </group>
                );
              })}
            </group>
          );
        })}
    </>
  );
}

/** A generic hatchback-sized car (4.2 × 1.75 m), facing +x. */
function Car() {
  return (
    <group>
      <mesh geometry={boxGeometryM(4.2, 0.62, 1.75)} material={carPaint} position={[0, 0.62, 0]} castShadow receiveShadow />
      <mesh geometry={boxGeometryM(2.3, 0.5, 1.6)} material={tinted} position={[-0.25, 1.17, 0]} castShadow />
      <mesh geometry={boxGeometryM(2.0, 0.06, 1.62)} material={carPaint} position={[-0.3, 1.44, 0]} castShadow />
      {[-1, 1].map((sgn) => (
        <mesh key={`h${sgn}`} geometry={boxGeometryM(0.04, 0.12, 0.35)} material={lamp} position={[2.1, 0.72, sgn * 0.6]} />
      ))}
      {[
        [1.35, 0.8],
        [1.35, -0.8],
        [-1.35, 0.8],
        [-1.35, -0.8],
      ].map(([x, z], i) => (
        <group key={i} position={[x, 0.33, z]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh geometry={wheelGeo} material={tyre} castShadow />
          <mesh geometry={rimGeo} material={rim} />
        </group>
      ))}
    </group>
  );
}
