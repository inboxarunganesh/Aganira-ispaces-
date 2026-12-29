"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { apartmentPlan, stops, type Hotspot } from "@/lib/experience-apartment";
import { mmPerPx } from "@/lib/plan";
import { Effects, Lighting, Openings, RoomInterior, roomShells } from "@/components/plan/three/DesignScene";
import { FurnitureModel, roomMaterials } from "@/components/plan/three/Furniture3D";
import { Walls } from "@/components/plan/three/Plan3D";

const EYE = 1.55;

/** The way from one stop to the next: out through the doorways to the passage, then in through the next room's door. */
function routeBetween(from: number, to: number) {
  const a = stops[from];
  const b = stops[to];
  const pts: THREE.Vector3[] = [new THREE.Vector3(...a.eye)];
  // Same room (living and dining) or pooja and foyer, which face each other through an opening: glide straight across.
  const near = a.roomId === b.roomId || (a.id === "pooja" && b.id === "foyer") || (a.id === "foyer" && b.id === "pooja");
  if (!near) {
    for (const [x, z] of a.exit) pts.push(new THREE.Vector3(x, EYE, z));
    for (const [x, z] of [...b.exit].reverse()) pts.push(new THREE.Vector3(x, EYE, z));
  }
  pts.push(new THREE.Vector3(...b.eye));
  // Drop points that double back on themselves (both rooms leave through the same doorway).
  const clean: THREE.Vector3[] = [];
  for (const p of pts) if (!clean.length || clean[clean.length - 1].distanceTo(p) > 0.15) clean.push(p);
  return new THREE.CatmullRomCurve3(clean, false, "centripetal", 0.5);
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Glides the camera along the route to the current stop; between glides the visitor can drag to look around. */
function Walk({ stop, onArrive, look }: { stop: number; onArrive: () => void; look: React.MutableRefObject<{ yaw: number; pitch: number }> }) {
  const { camera, invalidate } = useThree();
  const cam = camera as THREE.PerspectiveCamera;
  const from = useRef(stop);
  const glide = useRef<{ curve: THREE.CatmullRomCurve3; t0: number; dur: number; lookFrom: THREE.Vector3 } | null>(null);
  const lookAt = useRef(new THREE.Vector3(...stops[stop].look));

  // First view: stand at the stop.
  useEffect(() => {
    cam.fov = 62;
    cam.near = 0.05;
    cam.position.set(...stops[stop].eye);
    cam.lookAt(lookAt.current);
    cam.updateProjectionMatrix();
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (stop === from.current) return;
    const curve = routeBetween(from.current, stop);
    const len = curve.getLength();
    glide.current = { curve, t0: performance.now(), dur: Math.min(6500, Math.max(1800, len * 650)), lookFrom: lookAt.current.clone() };
    look.current = { yaw: 0, pitch: 0 };
    from.current = stop;
    invalidate();
  }, [stop, invalidate, look]);

  useFrame(() => {
    const g = glide.current;
    const target = new THREE.Vector3(...stops[stop].look);
    if (g) {
      const raw = Math.min(1, (performance.now() - g.t0) / g.dur);
      const t = ease(raw);
      const p = g.curve.getPointAt(t);
      cam.position.copy(p);
      // Look where we're walking, turning to the room's view as we arrive.
      const ahead = g.curve.getPointAt(Math.min(1, t + 0.06));
      const dir = ahead.sub(p).setY(0);
      const walking = p.clone().add(dir.lengthSq() > 1e-6 ? dir.normalize().multiplyScalar(2) : new THREE.Vector3(0, 0, -2));
      walking.y = 1.35;
      const k = THREE.MathUtils.smoothstep(raw, 0.62, 1);
      const start = THREE.MathUtils.smoothstep(raw, 0, 0.18);
      lookAt.current.copy(g.lookFrom.clone().lerp(walking, start)).lerp(target, k);
      cam.lookAt(lookAt.current);
      if (raw >= 1) {
        glide.current = null;
        onArrive();
      }
      invalidate();
      return;
    }
    // At rest: the base view, turned by the visitor's drag.
    cam.position.set(...stops[stop].eye);
    const base = target.clone().sub(cam.position);
    const yaw = Math.atan2(base.x, base.z) + look.current.yaw;
    const pitch = Math.atan2(base.y, Math.hypot(base.x, base.z)) + look.current.pitch;
    lookAt.current.set(cam.position.x + Math.sin(yaw) * Math.cos(pitch), cam.position.y + Math.sin(pitch), cam.position.z + Math.cos(yaw) * Math.cos(pitch));
    cam.lookAt(lookAt.current);
  });
  return null;
}

/** A touch less exposure than the studio's design view: white walls keep their detail on screen. */
function Exposure({ night }: { night: boolean }) {
  const { gl, invalidate } = useThree();
  useEffect(() => {
    gl.toneMappingExposure = night ? 1.0 : 0.78;
    invalidate();
  }, [night, gl, invalidate]);
  return null;
}

function HotspotDot({ h, active, onOpen }: { h: Hotspot; active: boolean; onOpen: () => void }) {
  return (
    <Html position={h.at} center zIndexRange={[20, 0]}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={h.title}
        title={h.title}
        className={`group relative flex h-7 w-7 items-center justify-center rounded-full transition ${active ? "scale-110" : ""}`}
        data-testid="exp-hotspot"
      >
        <span className="absolute inset-0 animate-ping rounded-full bg-ivory/50" />
        <span className={`relative h-3.5 w-3.5 rounded-full ring-2 ring-white/90 ${active ? "bg-bronze" : "bg-white/85"} shadow-[0_0_10px_rgba(0,0,0,0.45)]`} />
      </button>
    </Html>
  );
}

function Scene({ stop, night, arrived, hotspot, onHotspot, onArrive, look, quality }: { stop: number; night: boolean; arrived: boolean; hotspot: number | null; onHotspot: (i: number) => void; onArrive: () => void; look: React.MutableRefObject<{ yaw: number; pitch: number }>; quality: "high" | "fast" }) {
  const plan = apartmentPlan;
  const mmPx = mmPerPx(plan)!;
  const shells = useMemo(() => roomShells(plan), [plan]);
  const ceiling = plan.design.ceilingMm / 1000;
  const roomId = stops[stop].roomId;
  const mats = useMemo(() => new Map(shells.map((s) => [s.room.id, roomMaterials(s.design)])), [shells]);
  const roomAt = (x: number, z: number) => shells.find((s) => x >= s.min.x && x <= s.max.x && z >= s.min.z && z <= s.max.z);
  return (
    <>
      <Lighting night={night} centre={{ x: 6, z: 5.1 }} span={14} />
      <Exposure night={night} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[6, -0.01, 5]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color={night ? "#1d1a15" : "#cfc6b6"} roughness={1} />
      </mesh>
      {shells.map((s) => (
        <RoomInterior key={s.room.id} shell={s} height={ceiling} showCeiling night={night} rich={s.room.id === roomId || (s.room.id === "foyer" && roomId === "pooja") || (s.room.id === "pooja" && roomId === "foyer")} />
      ))}
      <Walls plan={plan} height={ceiling} />
      <Openings plan={plan} veneer="veneer-walnut" />
      {plan.items.map((item) => {
        const x = (item.x * mmPx) / 1000;
        const z = (item.y * mmPx) / 1000;
        const m = mats.get(roomAt(x, z)?.room.id ?? "") ?? mats.get("living")!;
        return (
          <group key={item.id} position={[x, 0, z]} rotation={[0, -(item.rotation * Math.PI) / 180, 0]}>
            <FurnitureModel item={item} mats={m} ceiling={ceiling} />
          </group>
        );
      })}
      {arrived && stops[stop].hotspots.map((h, i) => <HotspotDot key={`${stop}-${i}`} h={h} active={hotspot === i} onOpen={() => onHotspot(i)} />)}
      <Walk stop={stop} onArrive={onArrive} look={look} />
      <Effects quality={quality} night={night} />
    </>
  );
}

export default function Experience3D({ stop, night, hotspot, onHotspot, onArrive, arrived }: { stop: number; night: boolean; hotspot: number | null; onHotspot: (i: number) => void; onArrive: () => void; arrived: boolean }) {
  const look = useRef({ yaw: 0, pitch: 0 });
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const [quality, setQuality] = useState<"high" | "fast">("high");
  useEffect(() => {
    // Phones and small tablets: skip ambient occlusion to keep the walk smooth.
    if (window.matchMedia("(max-width: 768px)").matches) setQuality("fast");
  }, []);
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      frameloop="always"
      camera={{ fov: 62, near: 0.05, far: 200 }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
      }}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, y: e.clientY, ...look.current };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        look.current = {
          yaw: Math.max(-1.4, Math.min(1.4, d.yaw - (e.clientX - d.x) * 0.004)),
          pitch: Math.max(-0.5, Math.min(0.45, d.pitch + (e.clientY - d.y) * 0.003)),
        };
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerLeave={() => (drag.current = null)}
      style={{ touchAction: "none", cursor: "grab" }}
      data-testid="exp-canvas"
    >
      <Scene stop={stop} night={night} arrived={arrived} hotspot={hotspot} onHotspot={onHotspot} onArrive={onArrive} look={look} quality={quality} />
    </Canvas>
  );
}
