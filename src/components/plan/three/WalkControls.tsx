"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mmPerPx, openingSpan, pointInPolygon, projectOnSegment, type PlanData } from "@/lib/plan";

const EYE = 1.6;
const SPEED = 1.5; // m/s, an easy walk
const TURN = 1.6; // rad/s with Q/E or ←/→ when turning

/**
 * First-person walkthrough: W A S D (or the arrow keys) walk at eye height, Q/E turn, and dragging
 * looks around. Walls stop you except where there is a door or an open passage; tall furniture
 * stops you too.
 */
export function WalkControls({ plan, start, yaw: yaw0, obstacles }: { plan: PlanData; start: { x: number; z: number }; yaw: number; obstacles: { x: number; y: number }[][] }) {
  const { camera, gl, invalidate } = useThree();
  const keys = useRef(new Set<string>());
  const look = useRef({ yaw: yaw0, pitch: 0 });
  const pos = useRef(new THREE.Vector3(start.x, EYE, start.z));
  const mmPx = mmPerPx(plan)!;

  // Walls in metres, with the spans a person can walk through (doors and open passages).
  const walls = useRef(
    plan.walls.map((w) => {
      const k = mmPx / 1000;
      const gaps = plan.openings
        .filter((o) => o.wallId === w.id && o.kind !== "window")
        .map((o) => {
          const s = openingSpan(w, o, mmPx);
          return { a: { x: s.start.x * k, y: s.start.y * k }, b: { x: s.end.x * k, y: s.end.y * k } };
        });
      return { a: { x: w.a.x * k, y: w.a.y * k }, b: { x: w.b.x * k, y: w.b.y * k }, half: w.thicknessMm / 2000, gaps };
    }),
  );

  const free = (x: number, z: number) => {
    const p = { x, y: z };
    for (const w of walls.current) {
      if (projectOnSegment(p, w.a, w.b).distance > w.half + 0.35) continue;
      // Close to the wall: allowed only through a doorway.
      if (!w.gaps.some((g) => projectOnSegment(p, g.a, g.b).distance < w.half + 0.4)) return false;
    }
    return !obstacles.some((poly) => pointInPolygon(p, poly));
  };

  useEffect(() => {
    camera.position.copy(pos.current);
    (camera as THREE.PerspectiveCamera).fov = 70;
    (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k)) {
        keys.current.add(k);
        if (k.startsWith("arrow")) e.preventDefault();
        invalidate();
      }
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    let drag: { x: number; y: number; yaw: number; pitch: number } | null = null;
    const pd = (e: PointerEvent) => (drag = { x: e.clientX, y: e.clientY, ...look.current });
    const pm = (e: PointerEvent) => {
      if (!drag) return;
      look.current = { yaw: drag.yaw - (e.clientX - drag.x) * 0.004, pitch: Math.max(-1.1, Math.min(1.1, drag.pitch - (e.clientY - drag.y) * 0.004)) };
      invalidate();
    };
    const pu = () => (drag = null);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    gl.domElement.addEventListener("pointerdown", pd);
    window.addEventListener("pointermove", pm);
    window.addEventListener("pointerup", pu);
    invalidate();
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      gl.domElement.removeEventListener("pointerdown", pd);
      window.removeEventListener("pointermove", pm);
      window.removeEventListener("pointerup", pu);
    };
  }, [camera, gl, invalidate]);

  useFrame((_, dtRaw) => {
    // Long frames (slow devices) are walked in short steps, so speed stays true and walls still stop you.
    const total = Math.min(0.5, dtRaw);
    const steps = Math.max(1, Math.ceil(total / 0.05));
    const dt = total / steps;
    const k = keys.current;
    const fwd = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
    const side = (k.has("d") ? 1 : 0) - (k.has("a") ? 1 : 0);
    const turn = (k.has("q") || k.has("arrowleft") ? 1 : 0) - (k.has("e") || k.has("arrowright") ? 1 : 0);
    if (turn) look.current.yaw += turn * TURN * total;
    for (let i = 0; i < steps && (fwd || side); i++) {
      const v = SPEED * (k.has("shift") ? 1.8 : 1) * dt;
      const { yaw } = look.current;
      const dx = (-Math.sin(yaw) * fwd + Math.cos(yaw) * side) * v;
      const dz = (-Math.cos(yaw) * fwd - Math.sin(yaw) * side) * v;
      const p = pos.current;
      // Slide along walls: try the full step, then each direction on its own.
      if (free(p.x + dx, p.z + dz)) p.set(p.x + dx, EYE, p.z + dz);
      else if (free(p.x + dx, p.z)) p.x += dx;
      else if (free(p.x, p.z + dz)) p.z += dz;
    }
    camera.position.copy(pos.current);
    const { yaw, pitch } = look.current;
    camera.lookAt(pos.current.x - Math.sin(yaw) * Math.cos(pitch), EYE + Math.sin(pitch), pos.current.z - Math.cos(yaw) * Math.cos(pitch));
    if (fwd || side || turn) invalidate();
  });
  return null;
}
