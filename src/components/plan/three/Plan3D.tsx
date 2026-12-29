"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { Edges, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { ThemePalette } from "@/lib/catalog-seed";
import { defaultRoomDesign, type RoomDesign } from "@/lib/finishes";
import { checkFit, itemFootprint, quarterTurn, snapToWall } from "@/lib/fit";
import { dist, formatFeet, mmPerPx, openingHeights, pointInPolygon, type PlanData, type Pt } from "@/lib/plan";
import { addDesignView } from "@/app/studio/designs/actions";
import { SaveStatus } from "../PlanEditor";
import { useAutosave } from "../useAutosave";
import { DesignPanel } from "./DesignPanel";
import { Parking, Stairs } from "./Stairs3D";
import { PhotoRender, type PhotoProgress } from "./PhotoRender";
import { WalkControls } from "./WalkControls";
import { OutputPanel, type RenderJob } from "./OutputPanel";
import type { RenderStyle } from "./renderStyles";
import { Effects, Lighting, Openings, RoomInterior, roomShells, type RoomShell } from "./DesignScene";
import { FurnitureModel, roomMaterials } from "./Furniture3D";
import { boxGeometryM, fittings } from "./materials";

export type Theme3D = { slug: string; name: string; palette: ThemePalette };

/* -------------------------------------------------------------- walls */

type Piece = { s: number; e: number; y0: number; y1: number };

/** Splits a wall into solid pieces around its doors and windows. Distances in metres along the wall. */
function wallPieces(len: number, thick: number, openings: { s: number; e: number; kind: string; sill: number; head: number }[], height: number): Piece[] {
  const pieces: Piece[] = [];
  let cursor = -thick / 2; // extend into the corner so walls meet cleanly
  for (const o of [...openings].sort((a, b) => a.s - b.s)) {
    if (o.s > cursor) pieces.push({ s: cursor, e: o.s, y0: 0, y1: height });
    if (o.sill > 0) pieces.push({ s: o.s, e: o.e, y0: 0, y1: o.sill });
    pieces.push({ s: o.s, e: o.e, y0: Math.min(o.head, height), y1: height });
    cursor = Math.max(cursor, o.e);
  }
  if (len + thick / 2 > cursor) pieces.push({ s: cursor, e: len + thick / 2, y0: 0, y1: height });
  return pieces.filter((p) => p.e - p.s > 0.001 && p.y1 - p.y0 > 0.001);
}

/** Wall cores (plastered masonry); each room's own finish is laid over the room side. */
export function Walls({ plan, height }: { plan: PlanData; height: number }) {
  const mmPx = mmPerPx(plan)!;
  return (
    <>
      {plan.walls.map((w) => {
        const ax = (w.a.x * mmPx) / 1000;
        const az = (w.a.y * mmPx) / 1000;
        const bx = (w.b.x * mmPx) / 1000;
        const bz = (w.b.y * mmPx) / 1000;
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.01) return null;
        const thick = w.thicknessMm / 1000;
        const ops = plan.openings
          .filter((o) => o.wallId === w.id)
          .map((o) => {
            const half = Math.min(o.widthMm / 1000, len) / 2;
            return { s: o.t * len - half, e: o.t * len + half, kind: o.kind, ...openingHeights(o) };
          });
        return (
          <group key={w.id} position={[ax, 0, az]} rotation={[0, -Math.atan2(bz - az, bx - ax), 0]}>
            {wallPieces(len, thick, ops, height).map((p, i) => (
              <mesh key={i} geometry={boxGeometryM(p.e - p.s, p.y1 - p.y0, thick)} material={fittings.gypsum} position={[(p.s + p.e) / 2, (p.y0 + p.y1) / 2, 0]} castShadow receiveShadow />
            ))}
          </group>
        );
      })}
    </>
  );
}

/* -------------------------------------------------------------- camera */

/** Standard views, as in CAD: plan from above, the four elevations, and a 3D (isometric-style) view. */
export const standardViews = ["iso", "top", "front", "back", "left", "right"] as const;
export type StandardView = (typeof standardViews)[number];
const standardLabels: Record<StandardView, string> = { iso: "3D", top: "Top", front: "Front", back: "Back", left: "Left", right: "Right" };

export type ViewMode =
  | { kind: "overview"; std?: StandardView; roomId?: string }
  | { kind: "room"; roomId: string; facing: number }
  /** A saved camera (scene). */
  | { kind: "scene"; id: string; roomId?: string; pos: [number, number, number]; target: [number, number, number]; fov: number }
  /** First-person walkthrough from a starting spot. */
  | { kind: "walk"; roomId?: string; start: { x: number; z: number }; yaw: number };

/** Places the camera: high over the floor for the overview, or at eye level across the room facing one wall. */
function CameraRig({
  mode,
  shells,
  bounds,
  controls,
  obstacles,
}: {
  mode: ViewMode;
  shells: RoomShell[];
  bounds: { centre: { x: number; z: number }; span: number; w?: number; d?: number };
  controls: React.RefObject<OrbitControlsImpl | null>;
  /** Furniture footprints in metres (x, z); the eye-level camera never stands inside one. */
  obstacles: { x: number; y: number }[][];
}) {
  const { camera, invalidate } = useThree();
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const shell = mode.kind === "room" ? shells.find((s) => s.room.id === mode.roomId) : undefined;
    let target: THREE.Vector3;
    if (mode.kind === "walk") return; // the walk controls place the camera
    if (mode.kind === "scene") {
      cam.fov = mode.fov;
      cam.position.set(...mode.pos);
      target = new THREE.Vector3(...mode.target);
    } else if (mode.kind === "room" && shell) {
      const edge = shell.edges[mode.facing % shell.edges.length];
      const mid = { x: (edge.a.x + edge.b.x) / 2, z: (edge.a.z + edge.b.z) / 2 };
      // How deep the room is, measured away from the wall we face.
      const depth = Math.max(...shell.pts.map((p) => (p.x - edge.a.x) * edge.normal.x + (p.z - edge.a.z) * edge.normal.z));
      // Stand in front of whatever lines the back wall (a wardrobe is about 0.65 m deep).
      let back = Math.max(1.2, Math.min(depth - 0.75, depth * 0.85));
      const blocked = (d: number) => {
        const p = { x: mid.x + edge.normal.x * d, y: mid.z + edge.normal.z * d };
        return obstacles.some((poly) => pointInPolygon(p, poly));
      };
      // Step towards the wall until the camera is clear of furniture (a wardrobe turned sideways, a bed).
      while (back > 0.8 && blocked(back)) back -= 0.1;
      target = new THREE.Vector3(mid.x, 1.3, mid.z);
      cam.fov = 64;
      cam.position.set(mid.x + edge.normal.x * back, 1.45, mid.z + edge.normal.z * back);
    } else {
      // Frame the whole floor, or one room when a standard view is asked for with a room chosen.
      const ov = mode.kind === "overview" ? mode : { kind: "overview" as const, std: undefined, roomId: undefined };
      const framed = ov.roomId ? shells.find((s) => s.room.id === ov.roomId) : undefined;
      const c = framed ? framed.centre : bounds.centre;
      const span = framed ? Math.max(framed.max.x - framed.min.x, framed.max.z - framed.min.z, 2.5) : bounds.span;
      const std: StandardView = ov.std ?? "iso";
      target = new THREE.Vector3(c.x, std === "top" || std === "iso" ? 0 : 1.2, c.z);
      if (std === "iso") {
        const d = span * 1.15;
        cam.fov = 45;
        cam.position.set(c.x + d * 0.55, d * 0.85, c.z + d * 0.75);
      } else {
        // A narrow lens from further away reads almost like a flat drawing.
        // Fit the face the camera looks at (plus some depth), so a narrow front still fills the view.
        const ext = (k: "x" | "z") => (framed ? framed.max[k] - framed.min[k] : ((k === "x" ? bounds.w : bounds.d) ?? span));
        const face = std === "top" ? span : Math.max(std === "front" || std === "back" ? ext("x") : ext("z"), 3.2, span * 0.45);
        // Distance from the centre: half the depth behind the facing wall, plus room to fit that wall.
        const half = std === "top" ? 0 : (std === "front" || std === "back" ? ext("z") : ext("x")) / 2;
        const d = half + face * 2.3;
        cam.fov = 28;
        const at: Record<Exclude<StandardView, "iso">, [number, number, number]> = {
          top: [c.x, d * 1.1, c.z + 0.001],
          front: [c.x, 1.6, c.z + d],
          back: [c.x, 1.6, c.z - d],
          left: [c.x - d, 1.6, c.z],
          right: [c.x + d, 1.6, c.z],
        };
        const [px, py, pz] = at[std];
        cam.position.set(px, py, pz);
      }
    }
    cam.updateProjectionMatrix();
    cam.lookAt(target);
    if (controls.current) {
      controls.current.target.copy(target);
      controls.current.update();
    }
    invalidate();
    // Re-place only when the view changes, not every time a piece moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, mode, shells, bounds, controls, invalidate]);
  return null;
}

/** Hands the shell a reader for the current camera, so a view can be saved as a scene. */
function CameraHandle({ controls, onCamera }: { controls: React.RefObject<OrbitControlsImpl | null>; onCamera: (read: () => { pos: [number, number, number]; target: [number, number, number]; fov: number }) => void }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useEffect(() => {
    onCamera(() => {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      const t = controls.current?.enabled ? controls.current.target.clone() : camera.position.clone().add(dir.multiplyScalar(2));
      const r = (v: number) => Math.round(v * 1000) / 1000;
      return { pos: [r(camera.position.x), r(camera.position.y), r(camera.position.z)], target: [r(t.x), r(t.y), r(t.z)], fov: Math.round(camera.fov) };
    });
  }, [camera, controls, onCamera]);
  return null;
}

/* -------------------------------------------------------------- scene */

export type WallRef = { roomId: string; edge: number };

function Scene({
  plan,
  shells,
  mode,
  night,
  quality,
  cutaway,
  selected,
  onSelect,
  selectedWall,
  onWallClick,
  onMoveItem,
  photo = null,
  onCamera,
}: {
  /** Receives a function that reads the current camera (for saving a scene). */
  onCamera?: (read: () => { pos: [number, number, number]; target: [number, number, number]; fov: number }) => void;
  /** Set while a photo-quality still is being made. */
  photo?: { style: RenderStyle; total: number; onProgress: (p: PhotoProgress) => void; onDone: () => void; finishRef: React.MutableRefObject<(() => void) | null> } | null;
  plan: PlanData;
  shells: RoomShell[];
  mode: ViewMode;
  night: boolean;
  quality: "high" | "fast";
  cutaway: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  selectedWall: WallRef | null;
  onWallClick: (w: WallRef) => void;
  /** Moves a piece to plan pixels (x, y); `done` when the drag ends. */
  onMoveItem: (id: string, x: number, y: number, done: boolean) => void;
}) {
  // A photo in progress uses its style's light; the live view's day/night switch otherwise.
  const output = photo;
  night = output ? output.style.night : night;
  const mmPx = mmPerPx(plan)!;
  const ceiling = plan.design.ceilingMm / 1000;
  const issues = useMemo(() => checkFit(plan, mmPx), [plan, mmPx]);
  const state = (id: string) => (issues.some((i) => i.itemId === id && i.severity === "error") ? "error" : issues.some((i) => i.itemId === id) ? "warning" : null);
  const controls = useRef<OrbitControlsImpl>(null);
  const inRoom = mode.kind === "room" || mode.kind === "walk" || (mode.kind === "scene" && !!mode.roomId);

  // Holding Ctrl hands the mouse to furniture: the camera stays put while a piece is dragged.
  const [ctrl, setCtrl] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === "Control" && setCtrl(true);
    const up = (e: KeyboardEvent) => e.key === "Control" && setCtrl(false);
    const blur = () => setCtrl(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
  const drag = useRef<{ id: string; dx: number; dz: number } | null>(null);
  const floor = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const onFloor = (e: ThreeEvent<PointerEvent>) => {
    const hit = new THREE.Vector3();
    return e.ray.intersectPlane(floor, hit) ? hit : null;
  };
  const wallHeight = cutaway && !inRoom ? 1.2 : ceiling;

  const bounds = useMemo(() => {
    // Rooms, walls and stairs: a drawn plan may have its outer walls before any rooms.
    const k = (mmPerPx(plan) ?? 0) / 1000;
    const pts = [
      ...shells.flatMap((s) => s.pts),
      ...plan.walls.flatMap((w) => [w.a, w.b]).map((p) => ({ x: p.x * k, z: p.y * k })),
      ...plan.stairs.flatMap((f) => [f.a, f.b]).map((p) => ({ x: p.x * k, z: p.y * k })),
    ];
    if (!pts.length) return { centre: { x: 0, z: 0 }, span: 10, w: 10, d: 10 };
    const xs = pts.map((p) => p.x);
    const zs = pts.map((p) => p.z);
    const w = Math.max(...xs) - Math.min(...xs);
    const d = Math.max(...zs) - Math.min(...zs);
    return { centre: { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 }, span: Math.max(w, d, 4), w, d };
  }, [shells, plan]);

  // Furniture takes the finishes of the room it stands in.
  const matsByRoom = useMemo(() => new Map(shells.map((s) => [s.room.id, roomMaterials(s.design)])), [shells]);
  const fallbackMats = useMemo(() => roomMaterials(defaultRoomDesign("living", plan.design.theme)), [plan.design.theme]);
  const obstacles = useMemo(
    // Only pieces taller than eye level block the camera; it can stand over a bed, sofa or table.
    () => plan.items.filter((i) => !i.hidden && i.model !== "rug" && i.heightMm > 1300 && !i.elevationMm).map((i) => itemFootprint(i, mmPx).map((p) => ({ x: (p.x * mmPx) / 1000, y: (p.y * mmPx) / 1000 }))),
    // Only needed when the camera is re-placed (on changing view), so the item list as it is then is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, mmPx],
  );
  const roomOf = (x: number, z: number) => shells.find((s) => pointInPolygon({ x, y: z }, s.pts.map((p) => ({ x: p.x, y: p.z }))));
  const veneer = (inRoom && shells.find((s) => s.room.id === mode.roomId)?.design.veneer) || shells[0]?.design.veneer || "veneer-walnut";

  return (
    <>
      <Lighting night={night} centre={bounds.centre} span={bounds.span} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[bounds.centre.x, -0.01, bounds.centre.z]} receiveShadow onClick={(e) => e.delta <= 4 && onSelect(null)} userData={{ noExport: true }}>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color={night ? "#2a2620" : "#d9d3c8"} roughness={1} />
      </mesh>

      {shells.map((s) => (
        <RoomInterior
          key={s.room.id}
          shell={s}
          height={wallHeight}
          showCeiling={inRoom}
          night={night}
          rich={inRoom ? s.room.id === mode.roomId : !!output}
          photo={!!output}
          selectedEdge={!output && selectedWall?.roomId === s.room.id ? selectedWall.edge : -1}
          onWallClick={(edge) => onWallClick({ roomId: s.room.id, edge })}
        />
      ))}
      <Walls plan={plan} height={wallHeight} />
      <Openings plan={plan} veneer={veneer} />
      <Stairs plan={plan} height={ceiling} />
      <Parking shells={shells} />

      {plan.items.filter((i) => !i.hidden).map((item) => {
        const x = (item.x * mmPx) / 1000;
        const z = (item.y * mmPx) / 1000;
        const s = state(item.id);
        const isSel = item.id === selected;
        const mats = matsByRoom.get(roomOf(x, z)?.room.id ?? "") ?? fallbackMats;
        return (
          <group
            key={item.id}
            position={[x, 0, z]}
            rotation={[0, -(item.rotation * Math.PI) / 180, 0]}
            onClick={(e) => {
              if (e.delta > 4) return;
              e.stopPropagation();
              onSelect(item.id);
            }}
            onPointerDown={(e) => {
              // Ctrl + drag moves a piece across the floor.
              if (!e.ctrlKey || e.button !== 0) return;
              const hit = onFloor(e);
              if (!hit) return;
              e.stopPropagation();
              (e.target as Element).setPointerCapture?.(e.pointerId);
              onSelect(item.id);
              drag.current = { id: item.id, dx: hit.x - x, dz: hit.z - z };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== item.id) return;
              const hit = onFloor(e);
              if (!hit) return;
              e.stopPropagation();
              onMoveItem(item.id, ((hit.x - d.dx) * 1000) / mmPx, ((hit.z - d.dz) * 1000) / mmPx, false);
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              if (!d || d.id !== item.id) return;
              drag.current = null;
              (e.target as Element).releasePointerCapture?.(e.pointerId);
              onMoveItem(item.id, item.x, item.y, true);
            }}
          >
            <FurnitureModel item={item} mats={mats} ceiling={ceiling} />
            {/* Fit-check outlines belong to the overview; eye-level views stay clean for the client. */}
            {!output && (isSel || (s && !inRoom)) && (
              <mesh position={[0, item.heightMm / 2000 + 0.01, 0]}>
                <boxGeometry args={[item.widthMm / 1000 + 0.04, item.heightMm / 1000 + 0.02, item.depthMm / 1000 + 0.04]} />
                <meshBasicMaterial visible={false} />
                <Edges color={s === "error" ? "#d0342c" : s === "warning" ? "#e0a020" : "#ad7e36"} lineWidth={2} />
              </mesh>
            )}
          </group>
        );
      })}

      {/* No coasting: the view stops the moment the mouse stops. Paused while Ctrl moves furniture. */}
      {mode.kind === "walk" && <WalkControls key={`${mode.start.x}:${mode.start.z}`} plan={plan} start={mode.start} yaw={mode.yaw} obstacles={obstacles} />}
      {onCamera && <CameraHandle controls={controls} onCamera={onCamera} />}
      <OrbitControls ref={controls} makeDefault enabled={!ctrl && !output && mode.kind !== "walk"} enableDamping={false} rotateSpeed={0.6} zoomSpeed={0.8} panSpeed={0.8} maxPolarAngle={inRoom ? Math.PI * 0.62 : Math.PI / 2.05} minDistance={inRoom ? 0.3 : 1.5} maxDistance={inRoom ? 8 : 80} />
      <CameraRig mode={mode} shells={shells} bounds={bounds} controls={controls} obstacles={obstacles} />
      {photo ? <PhotoRender style={photo.style} total={photo.total} onProgress={photo.onProgress} onDone={photo.onDone} finishRef={photo.finishRef} /> : <Effects quality={quality} night={night} />}
    </>
  );
}

/* -------------------------------------------------------------- shell */

export default function Plan3D({ planId, initialData, initialRevision, themes }: { planId: string; initialData: PlanData; initialRevision: number; themes: Theme3D[] }) {
  const [plan, setPlan] = useState(initialData);
  const save = useAutosave(planId, initialRevision, initialData, plan, false);
  const [cutaway, setCutaway] = useState(false);
  const [night, setNight] = useState(false);
  const [quality, setQuality] = useState<"high" | "fast">("high");
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewMode>({ kind: "overview" });
  const [capturing, setCapturing] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ progress: PhotoProgress; image: string | null; total: number; style: RenderStyle } | null>(null);
  /** A batch of renders: one view after another, collected into a gallery. */
  const [job, setJob] = useState<{ style: RenderStyle; viewIds: string[]; index: number; images: { title: string; src: string }[] } | null>(null);
  const [results, setResults] = useState<{ title: string; src: string }[] | null>(null);
  const [selectedWall, setSelectedWall] = useState<WallRef | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const readCamera = useRef<(() => { pos: [number, number, number]; target: [number, number, number]; fov: number }) | null>(null);
  const onCamera = useCallback((read: () => { pos: [number, number, number]; target: [number, number, number]; fov: number }) => {
    readCamera.current = read;
  }, []);
  const [sceneName, setSceneName] = useState("");
  const finishPhoto = useRef<(() => void) | null>(null);
  const mmPx = mmPerPx(plan);

  const shells = useMemo(() => (mmPx ? roomShells(plan) : []), [plan, mmPx]);
  // The room being designed: the one the camera is in or framed on, whichever view is used.
  const room = mode.roomId ? shells.find((s) => s.room.id === mode.roomId) : undefined;

  const setRoomDesign = (roomId: string, d: RoomDesign | null) =>
    setPlan((p) => {
      const rooms = { ...p.design.rooms };
      if (d) rooms[roomId] = d;
      else delete rooms[roomId];
      return { ...p, design: { ...p.design, rooms } };
    });

  const selectedItem = plan.items.find((i) => i.id === selected);

  /** Ctrl-drag in 3D: follows the mouse, fitting flush to walls as in the Furnish tab; the fit check updates live. */
  const moveItem = (id: string, x: number, y: number) =>
    setPlan((p) => ({
      ...p,
      items: p.items.map((i) => {
        if (i.id !== id) return i;
        const moved = { ...i, x, y };
        if (!mmPx || i.model === "rug" || i.model === "chair") return moved;
        const s = snapToWall(moved, p, mmPx);
        return s ? { ...moved, ...s } : moved;
      }),
    }));

  // R: turn the selected piece a quarter clockwise (12 → 3 → 6 → 9 o'clock), keeping it flush to its wall.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.toLowerCase() !== "r" || e.ctrlKey || e.metaKey || !selected) return;
      e.preventDefault();
      setPlan((p) => ({ ...p, items: p.items.map((i) => (i.id === selected ? quarterTurn(i, p, mmPerPx(p)) : i)) }));
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [selected]);

  const wallShell = selectedWall ? shells.find((s) => s.room.id === selectedWall.roomId) : undefined;
  const wallEdge = wallShell?.edges[selectedWall!.edge];
  const issues = useMemo(() => (selectedItem && mmPx ? checkFit(plan, mmPx).filter((i) => i.itemId === selectedItem.id) : []), [plan, mmPx, selectedItem]);

  const viewTitle = () => (room ? `${room.room.name} — ${night ? "Night" : "Day"} view` : `Floor overview — ${night ? "Night" : "Day"}`);
  const grab = () => canvasRef.current?.toDataURL("image/jpeg", 0.92) ?? null;
  const download = (given?: string | null) => {
    const img = given ?? grab();
    if (!img) return;
    const a = document.createElement("a");
    a.href = img;
    a.download = `${viewTitle().replace(/[^A-Za-z0-9]+/g, "-")}.jpg`;
    a.click();
  };
  const capture = async (given?: string | null, title?: string) => {
    const img = given ?? grab();
    if (!img) return;
    setCapturing("Adding to the presentation…");
    try {
      await addDesignView(planId, (title ?? viewTitle()).slice(0, 120), img, room?.room.id ?? null);
      setCapturing("Added to the design presentation.");
    } catch {
      setCapturing("Couldn't add the view. Try again.");
    }
    setTimeout(() => setCapturing(null), 3000);
  };

  /* ------------------------------------------------------- photo renders */

  const styleLabel = (st: RenderStyle) => st.label;
  const views = useMemo(() => {
    const list: { id: string; title: string; mode: ViewMode | null }[] = [{ id: "current", title: "Current view (as on screen)", mode: null }];
    for (const sc of plan.design.scenes ?? []) list.push({ id: `scene:${sc.id}`, title: `Scene · ${sc.name}`, mode: { kind: "scene", id: sc.id, pos: sc.pos, target: sc.target, fov: sc.fov } });
    for (const v of standardViews) list.push({ id: `std:${v}`, title: `Whole floor · ${standardLabels[v]}`, mode: { kind: "overview", std: v } });
    for (const sh of shells)
      sh.edges.forEach((_, i) => {
        if (sh.edges.length <= 8) list.push({ id: `room:${sh.room.id}:${i}`, title: `${sh.room.name} · facing wall ${i + 1}`, mode: { kind: "room", roomId: sh.room.id, facing: i } });
      });
    return list;
  }, [shells, plan.design.scenes]);

  const busy = !!photo || !!job;
  const runRender = (o: RenderJob) => {
    setSelected(null);
    setSelectedWall(null);
    setJob({ style: o.style, viewIds: o.viewIds, index: 0, images: [] });
  };

  // Render queue: move to each chosen view in turn, let the camera settle, then render it.
  useEffect(() => {
    if (!job || photo) return;
    if (job.index >= job.viewIds.length) {
      setResults(job.images);
      setJob(null);
      return;
    }
    const v = views.find((x) => x.id === job.viewIds[job.index]);
    if (v?.mode) setMode(v.mode);
    const t = setTimeout(() => setPhoto({ progress: { samples: 0, total: 0, phase: "preparing" }, image: null, total: quality === "fast" ? 96 : 256, style: job.style }), v?.mode ? 1200 : 200);
    return () => clearTimeout(t);
    // Advance only when the job moves on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.index, job?.viewIds, photo]);

  const photoDone = (image: string | null) => {
    if (job && image) {
      const v = views.find((x) => x.id === job.viewIds[job.index]);
      const title = `${v?.id === "current" ? viewTitle().replace(/ — (Day|Night).*/, "") : (v?.title ?? "View")} · ${styleLabel(job.style)}`;
      setPhoto(null);
      setJob((j) => (j ? { ...j, index: j.index + 1, images: [...j.images, { title, src: image }] } : j));
    } else setPhoto((p) => (p ? { ...p, image } : p));
  };

  if (!mmPx)
    return (
      <div className="rounded-sm bg-white p-8 text-center ring-1 ring-ink/8">
        <p className="font-display text-2xl text-ink">Set the scale first</p>
        <p className="mt-2 text-sm text-ink-soft">The 3D view is built at real size. Open the Trace tab and use Read sizes from plan, or Set scale by hand.</p>
      </div>
    );

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 lg:flex-row">
      <div className="relative min-h-[60svh] flex-1 overflow-hidden rounded-sm ring-1 ring-ink/10 lg:min-h-0" data-testid="plan-3d">
        <Canvas
          shadows="soft"
          // Draw only when something changes (camera moves, finishes change): much lighter on laptops.
          frameloop="demand"
          // Photos render at twice the screen's pixels for print-sharp detail.
          dpr={photo && !photo.image ? 2 : [1, 2]}
          camera={{ fov: 45, near: 0.05, far: 400 }}
          gl={{ preserveDrawingBuffer: true, antialias: true }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            canvasRef.current = gl.domElement;
          }}
          onPointerMissed={() => setSelected(null)}
        >
          <Scene
            plan={plan}
            shells={shells}
            mode={mode}
            night={night}
            quality={quality}
            cutaway={cutaway}
            selected={selected}
            onSelect={(id) => {
              setSelected(id);
              if (id) setSelectedWall(null);
            }}
            selectedWall={selectedWall}
            onWallClick={(w) => {
              setSelectedWall(w);
              setSelected(null);
            }}
            onMoveItem={(id, x, y, done) => !done && moveItem(id, x, y)}
            onCamera={onCamera}
            photo={
              photo && !photo.image
                ? {
                    style: photo.style,
                    total: photo.total,
                    onProgress: (progress) => setPhoto((p) => (p ? { ...p, progress } : p)),
                    onDone: () => photoDone(grab()),
                    finishRef: finishPhoto,
                  }
                : null
            }
          />
        </Canvas>
        {plan.walls.length === 0 && <p className="absolute inset-x-0 top-1/2 text-center text-sm text-ink-soft">Trace walls in the Trace tab to see them here.</p>}
        {photo && !photo.image && (
          <div className="absolute inset-x-3 bottom-14 z-10 rounded-sm bg-ink/85 p-3 text-xs text-ivory" role="status" data-testid="photo-progress">
            <div className="flex items-center justify-between gap-3">
              <span>
                {job ? `Image ${job.index + 1} of ${job.viewIds.length} · ` : ""}
                {photo.progress.phase === "preparing" ? "Preparing the scene…" : `Rendering… ${photo.progress.samples} / ${photo.total} passes`}
              </span>
              <span className="flex gap-2">
                <button type="button" onClick={() => {
                    finishPhoto.current?.();
                    photoDone(grab());
                  }}
                  disabled={photo.progress.samples < 8} className="font-semibold underline disabled:opacity-50">
                  Finish now
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setJob(null);
                    setPhoto(null);
                  }}
                  className="font-semibold underline"
                >
                  Cancel
                </button>
              </span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-ivory/20">
              <div className="h-full bg-bronze transition-[width]" style={{ width: `${Math.round((photo.progress.samples / photo.total) * 100)}%` }} />
            </div>
          </div>
        )}
        {photo?.image && (
          <div className="absolute inset-0 z-20 flex flex-col bg-ink/90 p-3" data-testid="photo-result">
            {/* eslint-disable-next-line @next/next/no-img-element -- rendered still, a data URL */}
            <img src={photo.image} alt={viewTitle()} className="min-h-0 flex-1 object-contain" />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => capture(photo.image)} disabled={!!capturing} className="rounded-sm bg-olive px-3 py-2 text-xs font-semibold text-ivory hover:bg-olive-deep disabled:opacity-60" data-testid="photo-add">
                Add to the presentation
              </button>
              <button type="button" onClick={() => download(photo.image)} className="rounded-sm bg-white px-3 py-2 text-xs font-semibold text-olive">
                Download
              </button>
              <button type="button" onClick={() => setPhoto(null)} className="rounded-sm px-3 py-2 text-xs font-semibold text-ivory ring-1 ring-ivory/40" data-testid="photo-close">
                Back to the 3D view
              </button>
              {capturing && <span className="text-xs text-ivory">{capturing}</span>}
            </div>
          </div>
        )}
        {results && (
          <div className="absolute inset-0 z-30 flex flex-col bg-ink/92 p-3 text-ivory" data-testid="output-results">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">{`${results.length} rendered image${results.length === 1 ? "" : "s"}`}</p>
              <div className="flex gap-2">
                {results.length > 1 && (
                  <button type="button" onClick={() => results.forEach((it, i) => setTimeout(() => saveBlob(dataUrlBlob(it.src), `${it.title.replace(/[^A-Za-z0-9]+/g, "-")}.jpg`), i * 400))} className="rounded-sm bg-white px-3 py-1.5 text-xs font-semibold text-olive">
                    Download all
                  </button>
                )}
                <button type="button" onClick={() => setResults(null)} className="rounded-sm px-3 py-1.5 text-xs font-semibold ring-1 ring-ivory/40" data-testid="results-close">
                  Back to the 3D view
                </button>
              </div>
            </div>
            <div className={`mt-3 grid min-h-0 flex-1 gap-3 overflow-y-auto ${results.length > 1 ? "sm:grid-cols-2" : ""}`}>
              {results.map((it, i) => (
                <figure key={i} className="flex min-h-0 flex-col">
                  {/* eslint-disable-next-line @next/next/no-img-element -- rendered output, a data URL */}
                  <img src={it.src} alt={it.title} className="min-h-0 w-full flex-1 rounded-sm object-contain" data-testid="result-image" />
                  <figcaption className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="mr-auto font-semibold">{it.title}</span>
                    <button type="button" onClick={() => saveBlob(dataUrlBlob(it.src), `${it.title.replace(/[^A-Za-z0-9]+/g, "-")}.jpg`)} className="rounded-sm bg-white px-2.5 py-1 font-semibold text-olive">
                      Download
                    </button>
                    <button type="button" onClick={() => capture(it.src, it.title)} disabled={!!capturing} className="rounded-sm bg-olive px-2.5 py-1 font-semibold text-ivory disabled:opacity-60" data-testid="photo-add">
                      Add to presentation
                    </button>
                  </figcaption>
                </figure>
              ))}
            </div>
            {capturing && <p className="mt-2 text-xs">{capturing}</p>}
          </div>
        )}
        <div className="absolute top-3 left-3 flex gap-1 rounded-sm bg-white/95 p-1 shadow-sm ring-1 ring-ink/10">
          {[false, true].map((n) => (
            <button key={String(n)} type="button" aria-pressed={night === n} onClick={() => setNight(n)} className={`rounded-sm px-3 py-1.5 text-sm font-semibold ${night === n ? "bg-olive text-ivory" : "text-ink-soft hover:bg-linen"}`} data-testid={n ? "night" : "day"}>
              {n ? "Night" : "Day"}
            </button>
          ))}
        </div>
        <p className="pointer-events-none absolute bottom-3 left-3 rounded-sm bg-ink/75 px-3 py-2 text-xs text-ivory">
          {mode.kind === "room" ? "Drag to look around · scroll to step closer" : "Drag to orbit · right-drag to pan · scroll to zoom"} · click a wall or piece to select it · Ctrl + drag moves a piece · R turns it
        </p>
      </div>

      <aside className="w-full shrink-0 space-y-4 overflow-y-auto text-sm lg:w-80">
        <SaveStatus save={save} onSave={save.saveNow} />
        <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
          <h2 className="font-semibold text-ink">View</h2>
          <label className="mt-3 block text-xs font-semibold text-ink-soft">
            Room
            <select
              value={mode.roomId ?? ""}
              onChange={(e) => {
                setSelectedWall(null);
                setMode(e.target.value ? { kind: "room", roomId: e.target.value, facing: 0 } : { kind: "overview" });
              }}
              className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1.5 text-sm"
              data-testid="focus-select"
            >
              <option value="">Whole floor (overview)</option>
              {plan.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          {mode.kind === "room" && room && (
            <>
              <p className="mt-3 text-xs font-semibold text-ink-soft">Face wall</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {room.edges.map((_, i) => (
                  <button key={i} type="button" aria-pressed={mode.facing === i} onClick={() => {
                      setMode({ ...mode, facing: i });
                      setSelectedWall({ roomId: mode.roomId, edge: i });
                    }} className={`rounded-sm px-2.5 py-1 text-xs font-semibold ring-1 ${mode.facing === i ? "bg-olive text-ivory ring-olive" : "ring-ink/15 hover:bg-linen"}`} data-testid="face-wall">
                    Wall {i + 1}
                  </button>
                ))}
              </div>
            </>
          )}
          {(mode.kind === "room" || mode.roomId) && (
            <button
              type="button"
              onClick={() => {
                setMode({ kind: "overview", std: mode.kind === "overview" ? mode.std : undefined });
                setSelectedWall(null);
              }}
              className="mt-2 text-xs font-semibold text-ink-soft hover:text-olive hover:underline"
              data-testid="unselect-room"
            >
              ✕ Unselect room
            </button>
          )}
          <p className="mt-3 text-xs font-semibold text-ink-soft">Standard views{mode.kind === "room" || mode.roomId ? " of this room" : ""}</p>
          <div className="mt-1 grid grid-cols-3 gap-1" data-testid="standard-views">
            {standardViews.map((v) => {
              const active = mode.kind === "overview" && (mode.std ?? "iso") === v;
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode({ kind: "overview", std: v, roomId: mode.kind === "room" ? mode.roomId : mode.roomId })}
                  className={`rounded-sm px-2 py-1 text-xs font-semibold ring-1 ${active ? "bg-olive text-ivory ring-olive" : "ring-ink/15 hover:bg-linen"}`}
                >
                  {standardLabels[v]}
                </button>
              );
            })}
          </div>
          {mode.kind === "overview" && (
            <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-ink-soft">
              <input type="checkbox" checked={cutaway} onChange={(e) => setCutaway(e.target.checked)} className="accent-[#434b1e]" data-testid="cutaway" />
              Cut walls down to see inside
            </label>
          )}
          <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-ink-soft">
            <input type="checkbox" checked={quality === "fast"} onChange={(e) => setQuality(e.target.checked ? "fast" : "high")} className="accent-[#434b1e]" />
            Faster rendering (for slower laptops)
          </label>
        </section>

        {room ? (
          <DesignPanel
            key={room.room.id}
            roomName={room.room.name}
            design={room.design}
            edges={room.edges.length}
            onChange={(d) => setRoomDesign(room.room.id, d)}
            onReset={() => setRoomDesign(room.room.id, null)}
            onWallPick={(edge) => setSelectedWall({ roomId: room.room.id, edge })}
          />
        ) : (
          <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
            <h2 className="font-semibold text-ink">Style</h2>
            <p className="mt-1 text-xs text-ink-soft">Choose a room to set its wall colour, floor, false ceiling, laminates and lights:</p>
            <div className="mt-2 flex flex-wrap gap-1" data-testid="design-rooms">
              {plan.rooms.map((r) => (
                <button key={r.id} type="button" onClick={() => setMode({ kind: "room", roomId: r.id, facing: 0 })} className="rounded-sm px-2 py-1 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen">
                  {r.name}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink-soft">Or start every room from a style:</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {themes.map((t) => (
                <button
                  key={t.slug}
                  type="button"
                  aria-pressed={plan.design.theme === t.slug}
                  onClick={() => {
                    if (Object.keys(plan.design.rooms).length && !window.confirm(`Apply ${t.name} to every room? Finishes chosen room by room will be replaced.`)) return;
                    setPlan((p) => ({ ...p, design: { ...p.design, theme: t.slug, roomThemes: {}, rooms: {} } }));
                  }}
                  className={`rounded-sm p-2 text-left text-xs ring-1 transition ${plan.design.theme === t.slug ? "ring-2 ring-olive" : "ring-ink/10 hover:ring-olive/40"}`}
                >
                  <span className="mb-1.5 flex h-3 overflow-hidden rounded-sm">
                    {[t.palette.floor.base, t.palette.wall, t.palette.wood, t.palette.fabric, t.palette.accent].map((c, i) => (
                      <span key={i} className="flex-1" style={{ background: c }} />
                    ))}
                  </span>
                  {t.name}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8" data-testid="scenes-panel">
          <h2 className="font-semibold text-ink">Cameras and scenes</h2>
          <button
            type="button"
            onClick={() => {
              const sh = room ?? shells[0];
              if (!sh) return;
              setSelected(null);
              setSelectedWall(null);
              // Start in the room's centre, facing its first wall.
              const e = sh.edges[0];
              const yaw = Math.atan2(-((e.a.x + e.b.x) / 2 - sh.centre.x), -((e.a.z + e.b.z) / 2 - sh.centre.z));
              setMode({ kind: "walk", roomId: sh.room.id, start: { x: sh.centre.x, z: sh.centre.z }, yaw });
            }}
            disabled={!shells.length}
            className={`mt-2 w-full rounded-sm px-3 py-2 text-xs font-semibold ${mode.kind === "walk" ? "bg-olive text-ivory" : "text-olive ring-1 ring-olive/40 hover:bg-linen"}`}
            data-testid="walk-start"
          >
            {mode.kind === "walk" ? "Walking: W A S D or arrows, drag to look, Shift to hurry" : `Walk through${room ? ` from ${room.room.name}` : ""} (first person)`}
          </button>
          {mode.kind === "walk" && (
            <button type="button" onClick={() => setMode({ kind: "overview" })} className="mt-1 text-xs font-semibold text-ink-soft hover:underline" data-testid="walk-stop">
              ✕ Stop walking
            </button>
          )}
          <div className="mt-3 flex gap-1.5">
            <input value={sceneName} onChange={(e) => setSceneName(e.target.value)} placeholder="Name this view" maxLength={60} className="min-w-0 flex-1 rounded-sm border border-ink/15 px-2 py-1 text-xs" data-testid="scene-name" />
            <button
              type="button"
              onClick={() => {
                const cam = readCamera.current?.();
                if (!cam) return;
                const n = (plan.design.scenes?.length ?? 0) + 1;
                const sc = { id: Math.random().toString(36).slice(2, 10), name: sceneName.trim() || `${room ? room.room.name : "View"} ${n}`, ...cam };
                setPlan((p) => ({ ...p, design: { ...p.design, scenes: [...(p.design.scenes ?? []), sc] } }));
                setSceneName("");
              }}
              className="rounded-sm bg-olive px-2.5 py-1 text-xs font-semibold text-ivory hover:bg-olive-deep"
              data-testid="scene-save"
            >
              Save view
            </button>
          </div>
          {(plan.design.scenes ?? []).length > 0 && (
            <ul className="mt-2 space-y-1" data-testid="scene-list">
              {(plan.design.scenes ?? []).map((sc) => (
                <li key={sc.id} className="flex items-center gap-1 text-xs">
                  <button type="button" onClick={() => setMode({ kind: "scene", id: sc.id, roomId: room?.room.id, pos: sc.pos, target: sc.target, fov: sc.fov })} className={`min-w-0 flex-1 truncate rounded-sm px-2 py-1 text-left ring-1 ${mode.kind === "scene" && mode.id === sc.id ? "bg-olive text-ivory ring-olive" : "ring-ink/12 hover:bg-linen"}`}>
                    {sc.name}
                  </button>
                  <button type="button" onClick={() => setPlan((p) => ({ ...p, design: { ...p.design, scenes: (p.design.scenes ?? []).filter((x) => x.id !== sc.id) } }))} className="px-1.5 text-ink-soft hover:text-[#8a2a1c]" aria-label={`Delete ${sc.name}`}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-ink-soft">Saved views appear in Photo render, so they can be rendered again after changes.</p>
        </section>

        <OutputPanel views={views} busy={busy} status={capturing} onRun={runRender} onSnapshot={() => capture()} onDownloadView={() => download()} />

        {selectedWall && wallShell && wallEdge && (
          <section className="rounded-sm bg-white p-4 ring-1 ring-bronze/40" data-testid="wall-panel">
            <h2 className="font-semibold text-ink">
              {wallShell.room.name} · Wall {selectedWall.edge + 1}
            </h2>
            <p className="text-xs text-ink-soft">
              {formatFeet(wallEdge.len * 1000)} long · {wallEdge.openings.length ? `${wallEdge.openings.map((o) => o.kind).join(", ")}` : "no openings"}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setMode({ kind: "room", roomId: wallShell.room.id, facing: selectedWall.edge })} className="rounded-sm px-2.5 py-1.5 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen">
                Face this wall
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = wallShell.design;
                  setRoomDesign(wallShell.room.id, { ...d, accent: { ...d.accent, edge: selectedWall.edge, style: d.accent.style === "none" ? "paint" : d.accent.style } });
                }}
                className="rounded-sm px-2.5 py-1.5 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen"
                data-testid="make-feature"
              >
                {wallShell.design.accent.style !== "none" && wallShell.design.accent.edge === selectedWall.edge ? "Feature wall ✓" : "Make it the feature wall"}
              </button>
              <button type="button" onClick={() => setSelectedWall(null)} className="px-1 text-xs font-semibold text-ink-soft hover:underline">
                Clear
              </button>
            </div>
          </section>
        )}

        {selectedItem && (
          <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8" data-testid="item-3d-panel">
            <h2 className="font-semibold text-ink">{selectedItem.name}</h2>
            <p className="text-xs text-ink-soft">
              {selectedItem.widthMm} × {selectedItem.depthMm} × {selectedItem.heightMm} mm
            </p>
            {issues.length === 0 ? (
              <p className="mt-2 text-xs text-olive">Fits, with clear space to use it.</p>
            ) : (
              issues.map((i, n) => (
                <p key={n} className={`mt-2 rounded-sm px-2 py-1.5 text-xs ${i.severity === "error" ? "bg-[#8a2a1c]/10 text-[#8a2a1c]" : "bg-bronze/15 text-bronze-deep"}`}>
                  {i.message}
                </p>
              ))
            )}
            <p className="mt-2 text-xs text-ink-soft">Hold Ctrl and drag to move it; press R to turn it a quarter clockwise.</p>
          </section>
        )}

        <section className="rounded-sm bg-white p-4 text-xs text-ink-soft ring-1 ring-ink/8">
          {plan.rooms.length} rooms · {plan.items.length} pieces · ceiling {(plan.design.ceilingMm / 1000).toFixed(2)} m · {Math.round((plan.walls.reduce((s, w) => s + dist(w.a, w.b), 0) * mmPx) / 1000)} m of walls
        </section>
      </aside>
    </div>
  );
}

export type { Pt };

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** A data URL (rendered image) as a file to save. */
function dataUrlBlob(url: string) {
  const [head, data] = url.split(",");
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: head.slice(5).split(";")[0] || "image/jpeg" });
}
