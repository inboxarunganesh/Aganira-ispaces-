"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { savePlanData, type SaveResult } from "@/app/studio/plans/actions";
import { OpeningFields } from "./OpeningFields";
import { joinGaps, wallIssues } from "@/lib/wallcheck";
import { PlanLayers, roomColours } from "./PlanLayers";
import { PlanReaderPanel, ReaderOverlay, usePlanReader } from "./PlanReader";
import {
  clampOpeningT,
  DEFAULT_DOOR_MM,
  DEFAULT_STAIR_MM,
  DEFAULT_WALL_MM,
  DEFAULT_WINDOW_MM,
  dist,
  flightCorners,
  formatArea,
  formatFeet,
  formatLength,
  mmPerPx,
  newId,
  openingSpan,
  parseLengthToMm,
  pointInPolygon,
  projectOnSegment,
  roomAreaM2,
  roomDimensions,
  roomTypes,
  STAIR_RISER_MM,
  type Opening,
  type PlanData,
  type Pt,
  type Room,
  type RoomType,
  type StairFlight,
  type Wall,
} from "@/lib/plan";

type Tool = "select" | "wall" | "door" | "window" | "room" | "stairs" | "calibrate" | "pan";
type Selection = { kind: "wall" | "opening" | "room" | "stair"; id: string } | null;
type PointRef = { wallId?: string; end?: "a" | "b"; roomId?: string; index?: number; stairId?: string };
type MovePoint = { ref: PointRef; orig: Pt };

type Drag =
  | { kind: "pan"; startX: number; startY: number; tx: number; ty: number }
  | { kind: "points"; refs: PointRef[] }
  | { kind: "opening"; id: string }
  | { kind: "wall"; id: string; start: Pt; moved: boolean; points: MovePoint[] }
  | { kind: "roomEdge"; roomId: string; index: number; start: Pt; moved: boolean; orig: Pt[] }
  | { kind: "stair"; id: string; start: Pt; moved: boolean; orig: StairFlight }
  | null;

const tools: { id: Tool; label: string; key: string; hint: string }[] = [
  { id: "select", label: "Select", key: "V", hint: "Click a wall, door, window or room to edit it. Drag a wall to move it, its ends to reshape, doors and windows along their wall. Delete removes." },
  { id: "calibrate", label: "Set scale by hand", key: "C", hint: "Click both ends of a dimension you know, then enter its real length." },
  { id: "wall", label: "Walls", key: "W", hint: "Click to place corners. Double-click or Enter to finish; Shift disables straight-line snapping." },
  { id: "door", label: "Door", key: "D", hint: "Click on a wall to add a door, then drag it into place." },
  { id: "window", label: "Window", key: "N", hint: "Click on a wall to add a window." },
  { id: "room", label: "Room", key: "R", hint: "Click the room's corners; click the first corner again (or Enter) to close it." },
  { id: "stairs", label: "Stairs", key: "S", hint: "Click the bottom step, then the top step, for each flight in turn (going up). Landings join the flights." },
  { id: "pan", label: "Pan", key: "H", hint: "Drag to move around. Scroll to zoom." },
];

const clone = (d: PlanData): PlanData => structuredClone(d);

export function PlanEditor({
  planId,
  imageUrl,
  imageWidth,
  imageHeight,
  initialData,
  initialRevision,
  pdfUrl = null,
}: {
  planId: string;
  /** The original PDF, when the plan was uploaded as one: its text gives exact room labels. */
  pdfUrl?: string | null;
  /** Null for a plan drawn from scratch on a blank, scaled grid. */
  imageUrl: string | null;
  imageWidth: number;
  imageHeight: number;
  initialData: PlanData;
  initialRevision: number;
}) {
  const blank = !imageUrl;
  /* ------------------------------------------------------------ state */
  const [plan, setPlan] = useState<PlanData>(initialData);
  const past = useRef<PlanData[]>([]);
  const future = useRef<PlanData[]>([]);
  const [, forceHistory] = useState(0);

  const [tool, setTool] = useState<Tool>(initialData.calibration ? "select" : "pan");
  const [selection, setSelection] = useState<Selection>(null);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [chain, setChain] = useState<Pt[]>([]); // wall or room being drawn
  /** Walls laid by the current wall chain, so "Undo point" can take back just the last one. */
  const chainWalls = useRef<string[]>([]);
  const [showDims, setShowDims] = useState(true);
  const [calib, setCalib] = useState<{ a: Pt; b?: Pt } | null>(null);
  const [calibInput, setCalibInput] = useState("");
  const [calibError, setCalibError] = useState<string | null>(null);
  const [view, setView] = useState({ z: 0.2, tx: 0, ty: 0 });
  const [imageOpacity, setImageOpacity] = useState(0.85);
  const [wallMm, setWallMm] = useState(DEFAULT_WALL_MM);
  const drag = useRef<Drag>(null);
  const shift = useRef(false);
  const space = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const reader = usePlanReader({ imageUrl: imageUrl ?? "", imageWidth, imageHeight, pdfUrl });
  const reviewing = reader.state.phase === "review";
  const [readerSel, setReaderSel] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [toolMsg, setToolMsg] = useState<string | null>(null);
  const [keepSide, setKeepSide] = useState<"start" | "centre" | "end">("start");
  const [moveMm, setMoveMm] = useState("100");
  const [strayIndex, setStrayIndex] = useState(0);
  useEffect(() => setToolMsg(null), [selection]);

  const [save, setSave] = useState<{ state: "saved" | "dirty" | "saving" | "error" | "conflict"; at?: string; message?: string }>({ state: "saved" });
  const revision = useRef(initialRevision);
  const lastSaved = useRef(JSON.stringify(initialData));

  const mmPx = mmPerPx(plan);
  /** Until calibrated, assume the drawing is about 15 m wide so sizes look sensible. */
  const effMmPx = mmPx ?? 15000 / imageWidth;
  const tol = 9 / view.z; // hit/snap tolerance in image px

  /* ---------------------------------------------------------- history */
  const commit = useCallback((next: PlanData, record = true) => {
    setPlan((prev) => {
      if (record) {
        past.current.push(prev);
        if (past.current.length > 200) past.current.shift();
        future.current = [];
        forceHistory((n) => n + 1);
      }
      return next;
    });
  }, []);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    setPlan((cur) => {
      future.current.push(cur);
      return prev;
    });
    setSelection(null);
    forceHistory((n) => n + 1);
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    setPlan((cur) => {
      past.current.push(cur);
      return next;
    });
    forceHistory((n) => n + 1);
  }, []);

  /* --------------------------------------------------------- autosave */
  const doSave = useCallback(
    async (data: PlanData) => {
      const json = JSON.stringify(data);
      if (json === lastSaved.current) return setSave((s) => (s.state === "conflict" ? s : { state: "saved", at: s.at }));
      setSave((s) => ({ state: "saving", at: s.at }));
      let res: SaveResult;
      try {
        res = await savePlanData(planId, revision.current, data);
      } catch {
        return setSave({ state: "error", message: "Couldn't reach the server. Your changes are kept here; we'll retry." });
      }
      if (res.ok) {
        revision.current = res.revision;
        lastSaved.current = json;
        setSave({ state: "saved", at: res.savedAt });
      } else {
        setSave({ state: res.reason === "conflict" ? "conflict" : "error", message: res.message });
      }
    },
    [planId],
  );

  useEffect(() => {
    if (save.state === "conflict") return;
    if (JSON.stringify(plan) === lastSaved.current) return;
    setSave((s) => (s.state === "saving" ? s : { state: "dirty", at: s.at }));
    if (drag.current) return; // save once the drag ends
    const t = setTimeout(() => doSave(plan), 1200);
    return () => clearTimeout(t);
  }, [plan, doSave, save.state]);

  // Retry after a network error.
  useEffect(() => {
    if (save.state !== "error") return;
    const t = setTimeout(() => doSave(plan), 5000);
    return () => clearTimeout(t);
  }, [save.state, plan, doSave]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (JSON.stringify(plan) !== lastSaved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [plan]);

  const saveNow = useCallback(() => doSave(plan), [doSave, plan]);

  /* ------------------------------------------------------------- view */
  const fit = useCallback(() => {
    const el = container.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const z = Math.min(width / imageWidth, height / imageHeight) * 0.94;
    setView({ z, tx: (width - imageWidth * z) / 2, ty: (height - imageHeight * z) / 2 });
  }, [imageWidth, imageHeight]);

  useEffect(() => {
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [fit]);

  const toImage = useCallback(
    (e: { clientX: number; clientY: number }): Pt => {
      const r = container.current!.getBoundingClientRect();
      return { x: (e.clientX - r.left - view.tx) / view.z, y: (e.clientY - r.top - view.ty) / view.z };
    },
    [view],
  );

  // Non-passive wheel listener so zooming doesn't scroll the page.
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      setView((v) => {
        const z = Math.min(8, Math.max(0.03, v.z * Math.exp(-e.deltaY * 0.0015)));
        return { z, tx: sx - ((sx - v.tx) * z) / v.z, ty: sy - ((sy - v.ty) * z) / v.z };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /* ---------------------------------------------------------- snapping */
  const vertices = useMemo(() => {
    const v: Pt[] = [];
    for (const w of plan.walls) v.push(w.a, w.b);
    for (const r of plan.rooms) v.push(...r.points);
    return v;
  }, [plan]);

  /** On a blank plan, points land on a 50 mm grid so drawn sizes come out round. */
  const grid = useCallback((p: Pt): Pt => {
    if (!blank) return p;
    const g = 50 / effMmPx;
    return { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g };
  }, [blank, effMmPx]);

  const snap = useCallback(
    (p: Pt, anchor?: Pt, { toWalls = false } = {}): Pt => {
      let best: Pt | null = null;
      let bestD = tol * 1.4;
      for (const v of vertices) {
        const d = dist(p, v);
        if (d < bestD) {
          best = v;
          bestD = d;
        }
      }
      if (best) return { ...best };
      if (anchor && !shift.current) {
        const dx = p.x - anchor.x;
        const dy = p.y - anchor.y;
        const angle = Math.abs(Math.atan2(dy, dx) * (180 / Math.PI)) % 90;
        if (angle < 6 || angle > 84) {
          // Align to the nearer axis, then pick up any vertex lying on that line.
          const horizontal = Math.abs(dx) > Math.abs(dy);
          const g = grid(p);
          const q = horizontal ? { x: g.x, y: anchor.y } : { x: anchor.x, y: g.y };
          for (const v of vertices) {
            if (horizontal && Math.abs(v.x - q.x) < tol) q.x = v.x;
            if (!horizontal && Math.abs(v.y - q.y) < tol) q.y = v.y;
          }
          return q;
        }
      }
      // Line up with existing corners across or down the drawing (a guide shows which).
      if (!shift.current) {
        const g = grid(p);
        let ax: number | null = null;
        let ay: number | null = null;
        for (const v of vertices) {
          if (Math.abs(v.x - p.x) < tol && (ax === null || Math.abs(v.x - p.x) < Math.abs(ax - p.x))) ax = v.x;
          if (Math.abs(v.y - p.y) < tol && (ay === null || Math.abs(v.y - p.y) < Math.abs(ay - p.y))) ay = v.y;
        }
        if ((ax !== null || ay !== null) && !toWalls) return { x: ax ?? g.x, y: ay ?? g.y };
      }
      if (toWalls) {
        let nearest: Pt | null = null;
        let nd = tol;
        for (const w of plan.walls) {
          const pr = projectOnSegment(p, w.a, w.b);
          if (pr.distance < nd) {
            nearest = pr.point;
            nd = pr.distance;
          }
        }
        if (nearest) return nearest;
      }
      return grid(p);
    },
    [vertices, tol, plan.walls, grid],
  );

  /* ---------------------------------------------------------- hit tests */
  const wallById = useMemo(() => new Map(plan.walls.map((w) => [w.id, w])), [plan.walls]);
  const halfThick = (w: Wall) => w.thicknessMm / effMmPx / 2;

  const hit = useCallback(
    (p: Pt): Selection => {
      for (const o of plan.openings) {
        const w = wallById.get(o.wallId);
        if (!w) continue;
        const s = openingSpan(w, o, effMmPx);
        if (projectOnSegment(p, s.start, s.end).distance < halfThick(w) + tol) return { kind: "opening", id: o.id };
      }
      for (const w of plan.walls) if (projectOnSegment(p, w.a, w.b).distance < halfThick(w) + tol / 2) return { kind: "wall", id: w.id };
      for (let i = plan.stairs.length - 1; i >= 0; i--) if (pointInPolygon(p, flightCorners(plan.stairs[i], effMmPx))) return { kind: "stair", id: plan.stairs[i].id };
      for (let i = plan.rooms.length - 1; i >= 0; i--) if (pointInPolygon(p, plan.rooms[i].points)) return { kind: "room", id: plan.rooms[i].id };
      return null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, wallById, effMmPx, tol],
  );

  /** Every wall end and room corner sitting at `p`, so connected geometry moves together. */
  const pointRefsAt = (p: Pt, d: PlanData = plan) => {
    const refs: PointRef[] = [];
    for (const w of d.walls) {
      if (dist(w.a, p) < 0.5) refs.push({ wallId: w.id, end: "a" });
      if (dist(w.b, p) < 0.5) refs.push({ wallId: w.id, end: "b" });
    }
    for (const r of d.rooms) r.points.forEach((q, index) => dist(q, p) < 0.5 && refs.push({ roomId: r.id, index }));
    return refs;
  };

  /**
   * Everything that moves with a wall: its two ends, the ends of walls joined to it,
   * and room corners lying on its faces (so the room keeps hugging the wall).
   */
  const wallMovePoints = (wallId: string, d: PlanData = plan): MovePoint[] => {
    const w = d.walls.find((x) => x.id === wallId);
    if (!w) return [];
    const refs: PointRef[] = [...pointRefsAt(w.a, d), ...pointRefsAt(w.b, d)];
    const len = dist(w.a, w.b) || 1;
    const half = w.thicknessMm / effMmPx / 2;
    d.rooms.forEach((r) =>
      r.points.forEach((q, index) => {
        const pr = projectOnSegment(q, w.a, w.b);
        const along = pr.t * len;
        // Corners on the wall's faces, or on its centre line (rooms drawn snapped to walls).
        if (along > 1 && along < len - 1 && (Math.abs(pr.distance - half) < Math.max(3, half * 0.6) || pr.distance < 1)) refs.push({ roomId: r.id, index });
      }),
    );
    return toMovePoints(refs, d);
  };
  const refKey = (r: PointRef) => (r.wallId ? `${r.wallId}:${r.end}` : r.stairId ? `s${r.stairId}:${r.end}` : `${r.roomId}:${r.index}`);
  const refPoint = (ref: PointRef, d: PlanData): Pt =>
    ref.wallId ? d.walls.find((x) => x.id === ref.wallId)![ref.end!] : ref.stairId ? d.stairs.find((x) => x.id === ref.stairId)![ref.end!] : d.rooms.find((x) => x.id === ref.roomId)!.points[ref.index!];
  const toMovePoints = (refs: PointRef[], d: PlanData): MovePoint[] => {
    const seen = new Set<string>();
    return refs.filter((r) => (seen.has(refKey(r)) ? false : (seen.add(refKey(r)), true))).map((ref) => ({ ref, orig: { ...refPoint(ref, d) } }));
  };
  const movePoints = (d: PlanData, points: MovePoint[], dx: number, dy: number) => {
    for (const { ref, orig } of points) {
      const p = { x: orig.x + dx, y: orig.y + dy };
      if (ref.wallId) {
        const w = d.walls.find((x) => x.id === ref.wallId);
        if (w) w[ref.end!] = p;
      } else if (ref.stairId) {
        const f = d.stairs.find((x) => x.id === ref.stairId);
        if (f) f[ref.end!] = p;
      } else {
        const r = d.rooms.find((x) => x.id === ref.roomId);
        if (r) r.points[ref.index!] = p;
      }
    }
  };

  const handles = useMemo((): Pt[] => {
    if (!selection) return [];
    if (selection.kind === "wall") {
      const w = wallById.get(selection.id);
      return w ? [w.a, w.b] : [];
    }
    if (selection.kind === "room") return plan.rooms.find((r) => r.id === selection.id)?.points ?? [];
    if (selection.kind === "stair") {
      const f = plan.stairs.find((x) => x.id === selection.id);
      return f ? [f.a, f.b] : [];
    }
    return [];
  }, [selection, wallById, plan.rooms, plan.stairs]);

  /* ------------------------------------------------------------ actions */
  const finishChain = useCallback(() => {
    if (tool === "room" && chain.length >= 3) {
      const room: Room = { id: newId(), name: `Room ${plan.rooms.length + 1}`, type: "other", points: chain };
      commit({ ...plan, rooms: [...plan.rooms, room] });
      setSelection({ kind: "room", id: room.id });
      setTool("select");
    }
    setChain([]);
  }, [tool, chain, plan, commit]);

  useEffect(() => {
    if (!chain.length) chainWalls.current = [];
  }, [chain]);

  /** Takes back only the last fixed point of the wall or room being drawn (and the wall drawn to it). */
  const undoPoint = useCallback(() => {
    if (!chain.length) return;
    if (tool === "wall" && chainWalls.current.length) {
      const id = chainWalls.current.pop()!;
      commit({ ...plan, walls: plan.walls.filter((w) => w.id !== id), openings: plan.openings.filter((o) => o.wallId !== id) });
    }
    setChain(chain.slice(0, -1));
    if (chain.length <= 1) chainWalls.current = [];
  }, [chain, tool, plan, commit]);

  const deleteSelection = useCallback(() => {
    if (!selection) return;
    const next = clone(plan);
    if (selection.kind === "wall") {
      next.walls = next.walls.filter((w) => w.id !== selection.id);
      next.openings = next.openings.filter((o) => o.wallId !== selection.id);
    } else if (selection.kind === "opening") next.openings = next.openings.filter((o) => o.id !== selection.id);
    else if (selection.kind === "stair") next.stairs = next.stairs.filter((f) => f.id !== selection.id);
    else {
      next.rooms = next.rooms.filter((r) => r.id !== selection.id);
      delete next.design.rooms[selection.id];
      delete next.design.roomThemes[selection.id];
    }
    commit(next);
    setSelection(null);
  }, [selection, plan, commit]);

  const placeOpening = (p: Pt, kind: "door" | "window") => {
    let best: { w: Wall; t: number } | null = null;
    let bd = Infinity;
    for (const w of plan.walls) {
      const pr = projectOnSegment(p, w.a, w.b);
      if (pr.distance < halfThick(w) + tol * 1.5 && pr.distance < bd) {
        best = { w, t: pr.t };
        bd = pr.distance;
      }
    }
    if (!best) return;
    const widthMm = kind === "door" ? DEFAULT_DOOR_MM : DEFAULT_WINDOW_MM;
    const o: Opening = { id: newId(), wallId: best.w.id, kind, widthMm, t: clampOpeningT(best.w, widthMm, best.t, effMmPx), hinge: "start", swing: 1 };
    commit({ ...plan, openings: [...plan.openings, o] });
    setSelection({ kind: "opening", id: o.id });
  };

  const applyCalibration = () => {
    if (!calib?.b) return;
    const mm = parseLengthToMm(calibInput);
    if (!mm || mm < 100) return setCalibError("Enter a length such as 3.6 m, 3600 mm or 12' 6\".");
    commit({ ...plan, calibration: { a: calib.a, b: calib.b, lengthMm: Math.round(mm), source: "manual" } });
    setCalib(null);
    setCalibInput("");
    setCalibError(null);
    setTool(plan.walls.length ? "select" : "wall");
  };

  /* ----------------------------------------------------------- pointer */
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const raw = toImage(e);
    if (e.button === 1 || tool === "pan" || space.current) {
      drag.current = { kind: "pan", startX: e.clientX, startY: e.clientY, tx: view.tx, ty: view.ty };
      return;
    }
    // While reviewing what was read: click a proposed room to select it, or inside a missed room to add it.
    if (reviewing && reader.solved) {
      const hitRow = [...reader.solved.rows].reverse().find((r) => r.box && raw.x >= r.box.x0 && raw.x <= r.box.x1 && raw.y >= r.box.y0 && raw.y <= r.box.y1);
      setReaderSel(hitRow ? hitRow.id : reader.addAt(raw));
      return;
    }
    switch (tool) {
      case "select": {
        const h = handles.find((q) => dist(q, raw) < tol * 1.3);
        if (h) {
          past.current.push(clone(plan));
          future.current = [];
          const f = selection?.kind === "stair" ? plan.stairs.find((x) => x.id === selection.id) : undefined;
          drag.current = { kind: "points", refs: f ? [{ stairId: f.id, end: dist(h, f.a) <= dist(h, f.b) ? "a" : "b" }] : pointRefsAt(h) };
          return;
        }
        const s = hit(raw);
        // A side of the selected room with no wall on it (an open side): drag it in or out.
        if (selection?.kind === "room" && (!s || s.kind === "room")) {
          const r = plan.rooms.find((x) => x.id === selection.id);
          const i = r ? r.points.findIndex((q, j) => projectOnSegment(raw, q, r.points[(j + 1) % r.points.length]).distance < tol) : -1;
          if (r && i >= 0) {
            drag.current = { kind: "roomEdge", roomId: r.id, index: i, start: raw, moved: false, orig: r.points.map((q) => ({ ...q })) };
            return;
          }
        }
        setSelection(s);
        if (s?.kind === "stair") {
          const f = plan.stairs.find((x) => x.id === s.id)!;
          drag.current = { kind: "stair", id: s.id, start: raw, moved: false, orig: structuredClone(f) };
          return;
        }
        if (s?.kind === "opening") {
          past.current.push(clone(plan));
          future.current = [];
          drag.current = { kind: "opening", id: s.id };
        } else if (s?.kind === "wall") {
          // Dragging a wall moves it whole (connected walls and the room edge follow).
          drag.current = { kind: "wall", id: s.id, start: raw, moved: false, points: wallMovePoints(s.id) };
        } else if (!s) {
          drag.current = { kind: "pan", startX: e.clientX, startY: e.clientY, tx: view.tx, ty: view.ty };
        }
        return;
      }
      case "wall": {
        const p = snap(raw, chain[chain.length - 1]);
        if (chain.length === 0) return setChain([p]);
        const last = chain[chain.length - 1];
        if (dist(last, p) < 2) return;
        const w: Wall = { id: newId(), a: last, b: p, thicknessMm: wallMm };
        commit({ ...plan, walls: [...plan.walls, w] });
        chainWalls.current.push(w.id);
        // Closing back onto the start of the chain finishes it.
        if (chain.length > 1 && dist(p, chain[0]) < 0.5) {
          chainWalls.current = [];
          return setChain([]);
        }
        return setChain([...chain, p]);
      }
      case "door":
      case "window":
        return placeOpening(raw, tool);
      case "stairs": {
        const p = snap(raw, chain[chain.length - 1]);
        if (chain.length === 0) return setChain([p]);
        if (dist(chain[0], p) * effMmPx < 500) return;
        const steps = Math.max(2, Math.min(30, Math.round((dist(chain[0], p) * effMmPx) / 270)));
        const f: StairFlight = { id: newId(), a: chain[0], b: p, widthMm: DEFAULT_STAIR_MM, steps };
        commit({ ...plan, stairs: [...plan.stairs, f] });
        setSelection({ kind: "stair", id: f.id });
        return setChain([]);
      }
      case "room": {
        const p = snap(raw, chain[chain.length - 1], { toWalls: true });
        if (chain.length >= 3 && dist(p, chain[0]) < tol * 1.4) return finishChain();
        return setChain([...chain, p]);
      }
      case "calibrate": {
        const p = snap(raw, calib?.a);
        if (!calib || calib.b) return setCalib({ a: p });
        if (dist(calib.a, p) < 5) return;
        setCalib({ a: calib.a, b: p });
        setCalibError(null);
        return;
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const raw = toImage(e);
    const d = drag.current;
    if (d?.kind === "pan") {
      setView((v) => ({ ...v, tx: d.tx + (e.clientX - d.startX), ty: d.ty + (e.clientY - d.startY) }));
      return;
    }
    if (d?.kind === "points") {
      const p = shift.current ? raw : snapExcluding(raw, d.refs);
      const next = clone(plan);
      for (const r of d.refs) {
        if (r.wallId) {
          const w = next.walls.find((x) => x.id === r.wallId);
          if (w) w[r.end!] = { ...p };
        } else if (r.stairId) {
          const f = next.stairs.find((x) => x.id === r.stairId);
          if (f) f[r.end!] = { ...p };
        } else if (r.roomId) {
          const room = next.rooms.find((x) => x.id === r.roomId);
          if (room) room.points[r.index!] = { ...p };
        }
      }
      setPlan(next);
      return;
    }
    if (d?.kind === "wall") {
      const w = plan.walls.find((x) => x.id === d.id);
      if (!w) return;
      let dx = raw.x - d.start.x;
      let dy = raw.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) < tol / 2) return;
      if (!d.moved) {
        past.current.push(clone(plan));
        future.current = [];
        d.moved = true;
      }
      // Square to the wall unless Shift is held: the usual edit is pushing a wall in or out.
      if (!shift.current) {
        const len = dist(w.a, w.b) || 1;
        const nx = -(w.b.y - w.a.y) / len;
        const ny = (w.b.x - w.a.x) / len;
        const k = dx * nx + dy * ny;
        dx = nx * k;
        dy = ny * k;
      }
      const next = clone(plan);
      movePoints(next, d.points, dx, dy);
      setPlan(next);
      return;
    }
    if (d?.kind === "roomEdge" || d?.kind === "stair") {
      const dx0 = raw.x - d.start.x;
      const dy0 = raw.y - d.start.y;
      if (!d.moved && Math.hypot(dx0, dy0) < tol / 2) return;
      if (!d.moved) {
        past.current.push(clone(plan));
        future.current = [];
        d.moved = true;
      }
      const next = clone(plan);
      if (d.kind === "stair") {
        const f = next.stairs.find((x) => x.id === d.id);
        if (f) {
          f.a = { x: d.orig.a.x + dx0, y: d.orig.a.y + dy0 };
          f.b = { x: d.orig.b.x + dx0, y: d.orig.b.y + dy0 };
        }
      } else {
        const r = next.rooms.find((x) => x.id === d.roomId);
        if (r) {
          const p0 = d.orig[d.index];
          const p1 = d.orig[(d.index + 1) % d.orig.length];
          const len = dist(p0, p1) || 1;
          const nx = -(p1.y - p0.y) / len;
          const ny = (p1.x - p0.x) / len;
          const k = dx0 * nx + dy0 * ny;
          r.points[d.index] = { x: p0.x + nx * k, y: p0.y + ny * k };
          r.points[(d.index + 1) % d.orig.length] = { x: p1.x + nx * k, y: p1.y + ny * k };
        }
      }
      setPlan(next);
      return;
    }
    if (d?.kind === "opening") {
      const next = clone(plan);
      const o = next.openings.find((x) => x.id === d.id);
      const w = o && next.walls.find((x) => x.id === o.wallId);
      if (o && w) {
        o.t = clampOpeningT(w, o.widthMm, projectOnSegment(raw, w.a, w.b).t, effMmPx);
        setPlan(next);
      }
      return;
    }
    if (tool === "wall" || tool === "stairs") setCursor(snap(raw, chain[chain.length - 1]));
    else if (tool === "room") setCursor(snap(raw, chain[chain.length - 1], { toWalls: true }));
    else if (tool === "calibrate") setCursor(snap(raw, calib && !calib.b ? calib.a : undefined));
    else setCursor(raw);
  };

  /** Like snap(), but ignores the points being dragged so they don't stick to themselves. */
  const snapExcluding = (p: Pt, refs: NonNullable<Extract<Drag, { kind: "points" }>>["refs"]) => {
    const moving = new Set(refs.map((r) => (r.wallId ? `${r.wallId}:${r.end}` : `${r.roomId}:${r.index}`)));
    let best: Pt | null = null;
    let bd = tol * 1.4;
    for (const w of plan.walls)
      for (const end of ["a", "b"] as const) {
        if (moving.has(`${w.id}:${end}`)) continue;
        const dd = dist(p, w[end]);
        if (dd < bd) {
          best = w[end];
          bd = dd;
        }
      }
    if (best) return { ...best };
    // A wall end dropped onto another wall joins it (extends a short wall to meet the next).
    if (refs.some((r) => r.wallId)) {
      const own = new Set(refs.map((r) => r.wallId));
      let near: Pt | null = null;
      let nd = tol;
      for (const w of plan.walls) {
        if (own.has(w.id)) continue;
        const pr = projectOnSegment(p, w.a, w.b);
        if (pr.distance < nd) {
          near = pr.point;
          nd = pr.distance;
        }
      }
      if (near) return near;
    }
    return grid(p);
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && d.kind !== "pan" && !((d.kind === "wall" || d.kind === "roomEdge" || d.kind === "stair") && !d.moved)) {
      forceHistory((n) => n + 1);
      setPlan((p) => ({ ...p })); // trigger autosave now that the drag has ended
    }
  };

  /* ---------------------------------------------------------- keyboard */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      shift.current = e.shiftKey;
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
      if (typing) return;
      if (e.key === " ") {
        space.current = true;
        e.preventDefault();
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        return e.shiftKey ? redo() : undo();
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        return redo();
      }
      if (mod) return;
      if (e.key === "Escape") {
        chainWalls.current = [];
        setChain([]);
        setCalib(null);
        setSelection(null);
        return;
      }
      if (e.key === "Enter") return finishChain();
      if (e.key === "Backspace" && chain.length) return undoPoint();
      if (e.key === "Delete" || e.key === "Backspace") return deleteSelection();
      if (selection && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = (e.shiftKey ? 100 : 10) / effMmPx;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        if (selection.kind === "wall") {
          const next = clone(plan);
          movePoints(next, wallMovePoints(selection.id), dx, dy);
          return commit(next);
        }
        if (selection.kind === "stair") {
          const next = clone(plan);
          const f = next.stairs.find((x) => x.id === selection.id);
          if (!f) return;
          f.a = { x: f.a.x + dx, y: f.a.y + dy };
          f.b = { x: f.b.x + dx, y: f.b.y + dy };
          return commit(next);
        }
        if (selection.kind === "opening") {
          const next = clone(plan);
          const o = next.openings.find((x) => x.id === selection.id);
          const w = o && next.walls.find((x) => x.id === o.wallId);
          if (!o || !w) return;
          const len = dist(w.a, w.b) || 1;
          // Along the wall: right/down = towards its end.
          const along = ((dx * (w.b.x - w.a.x) + dy * (w.b.y - w.a.y)) / len) || (dx + dy);
          o.t = clampOpeningT(w, o.widthMm, o.t + along / len, effMmPx);
          return commit(next);
        }
      }
      const t = tools.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (t) {
        setTool(t.id);
        setChain([]);
        setCalib(null);
      }
    };
    const up = (e: KeyboardEvent) => {
      shift.current = e.shiftKey;
      if (e.key === " ") space.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
    // Re-bound every render: arrow nudges read the current plan and selection.
  });

  /* ---------------------------------------------------------- derived */
  const lengthLabel = (px: number) => (mmPx ? formatLength(px * mmPx) : `${Math.round(px)} px`);
  const selectedWall = selection?.kind === "wall" ? wallById.get(selection.id) : undefined;
  const selectedOpening = selection?.kind === "opening" ? plan.openings.find((o) => o.id === selection.id) : undefined;
  const selectedRoom = selection?.kind === "room" ? plan.rooms.find((r) => r.id === selection.id) : undefined;
  const totalArea = mmPx ? plan.rooms.reduce((s, r) => s + (roomAreaM2(r, mmPx) ?? 0), 0) : null;
  const k = 1 / view.z; // one screen pixel in image px

  const update = (fn: (d: PlanData) => void) => {
    const next = clone(plan);
    fn(next);
    commit(next);
  };

  /** The room's extent when it is an axis-aligned rectangle (what the reader and most drawings give). */
  const rectOf = (r: Room) => {
    if (r.points.length !== 4) return null;
    const xs = r.points.map((p) => p.x);
    const ys = r.points.map((p) => p.y);
    const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    return r.points.every((p) => (Math.abs(p.x - box.x0) < 0.5 || Math.abs(p.x - box.x1) < 0.5) && (Math.abs(p.y - box.y0) < 0.5 || Math.abs(p.y - box.y1) < 0.5)) ? box : null;
  };

  /** Moves one side of a rectangular room, with the wall standing on it (and whatever that wall carries). */
  const moveRoomSide = (d: PlanData, roomId: string, axis: "x" | "y", side: "lo" | "hi", amount: number) => {
    const r = d.rooms.find((x) => x.id === roomId);
    const box = r && rectOf(r);
    if (!r || !box || !amount) return;
    const e = axis === "x" ? (side === "hi" ? box.x1 : box.x0) : side === "hi" ? box.y1 : box.y0;
    const [s0, s1] = axis === "x" ? [box.y0, box.y1] : [box.x0, box.x1];
    const refs: PointRef[] = [];
    for (const w of d.walls) {
      const parallel = axis === "x" ? Math.abs(w.a.x - w.b.x) < 1 : Math.abs(w.a.y - w.b.y) < 1;
      if (!parallel) continue;
      const pos = axis === "x" ? (w.a.x + w.b.x) / 2 : (w.a.y + w.b.y) / 2;
      const lo = axis === "x" ? Math.min(w.a.y, w.b.y) : Math.min(w.a.x, w.b.x);
      const hi = axis === "x" ? Math.max(w.a.y, w.b.y) : Math.max(w.a.x, w.b.x);
      const overlap = Math.min(hi, s1) - Math.max(lo, s0);
      if (Math.abs(pos - e) <= w.thicknessMm / effMmPx / 2 + 3 && overlap > (s1 - s0) * 0.3) refs.push(...wallMovePoints(w.id, d).map((m) => m.ref));
    }
    r.points.forEach((p, index) => Math.abs((axis === "x" ? p.x : p.y) - e) < 0.5 && refs.push({ roomId: r.id, index }));
    movePoints(d, toMovePoints(refs, d), axis === "x" ? amount : 0, axis === "y" ? amount : 0);
  };

  const resizeRoom = (room: Room, axis: "x" | "y", mm: number, keep: "start" | "centre" | "end") => {
    const box = rectOf(room);
    if (!box || !mmPx) return;
    const delta = mm / mmPx - (axis === "x" ? box.x1 - box.x0 : box.y1 - box.y0);
    const next = clone(plan);
    if (keep === "start") moveRoomSide(next, room.id, axis, "hi", delta);
    else if (keep === "end") moveRoomSide(next, room.id, axis, "lo", -delta);
    else {
      moveRoomSide(next, room.id, axis, "hi", delta / 2);
      moveRoomSide(next, room.id, axis, "lo", -delta / 2);
    }
    commit(next);
  };

  /** Stretches a wall's loose ends along its line until they meet the nearest wall (up to 3 m away). */
  const extendWall = (wallId: string) => {
    const w = plan.walls.find((x) => x.id === wallId);
    if (!w) return;
    const next = clone(plan);
    const nw = next.walls.find((x) => x.id === wallId)!;
    const len = dist(w.a, w.b) || 1;
    let changed = 0;
    for (const end of ["a", "b"] as const) {
      const p = w[end];
      if (pointRefsAt(p).length > 1) continue; // already joined to something
      const other = end === "a" ? w.b : w.a;
      const u = { x: (p.x - other.x) / len, y: (p.y - other.y) / len };
      let best = 3000 / effMmPx;
      let hitPt: Pt | null = null;
      for (const o of plan.walls) {
        if (o.id === w.id) continue;
        // Ray p + t·u against segment o.a–o.b.
        const ex = o.b.x - o.a.x;
        const ey = o.b.y - o.a.y;
        const den = u.x * ey - u.y * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((o.a.x - p.x) * ey - (o.a.y - p.y) * ex) / den;
        const sgm = ((o.a.x - p.x) * u.y - (o.a.y - p.y) * u.x) / den;
        if (t > 0.5 && t < best && sgm >= -0.02 && sgm <= 1.02) {
          best = t;
          hitPt = { x: p.x + u.x * t, y: p.y + u.y * t };
        }
      }
      if (hitPt) {
        nw[end] = hitPt;
        changed++;
      }
    }
    if (changed) commit(next);
    setToolMsg(changed ? `Extended ${changed === 2 ? "both ends" : "one end"} to meet the next wall.` : "No loose wall end has another wall in line with it (within 3 m).");
  };

  /** Moves a wall square to itself by `mm` (positive = right or down), carrying joined walls and rooms. */
  const offsetWall = (wallId: string, mm: number) => {
    const w = plan.walls.find((x) => x.id === wallId);
    if (!w || !mm) return;
    const len = dist(w.a, w.b) || 1;
    let nx = -(w.b.y - w.a.y) / len;
    let ny = (w.b.x - w.a.x) / len;
    if (nx + ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const next = clone(plan);
    movePoints(next, wallMovePoints(wallId), (nx * mm) / effMmPx, (ny * mm) / effMmPx);
    commit(next);
  };

  /* -------------------------------------------------------- wall check */
  const issuesW = useMemo(() => (mmPx ? wallIssues(plan, mmPx) : []), [plan, mmPx]);
  const [issueIndex, setIssueIndex] = useState(0);
  // Before leaving for Furnish or 3D with walls that don't close up, ask first.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href*="view=furnish"], a[href*="view=3d"]');
      if (!a || !issuesW.length) return;
      const gaps = issuesW.filter((i) => i.kind === "gap").length;
      const open = issuesW.length - gaps;
      const msg = `Walls aren't fully closed: ${gaps ? `${gaps} gap${gaps === 1 ? "" : "s"} between walls` : ""}${gaps && open ? " and " : ""}${open ? `${open} room side${open === 1 ? "" : "s"} without a wall` : ""}. Furniture and the 3D rooms may not sit right.\n\nContinue anyway? (Cancel to fix them with the Wall check panel.)`;
      if (!window.confirm(msg)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [issuesW]);

  /** Walls standing well inside a room (often a misread line, furniture or a counter). */
  const strayWalls = plan.walls.filter((w) => {
    const mid = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
    const clear = w.thicknessMm / effMmPx / 2 + 300 / effMmPx;
    return plan.rooms.some((r) => pointInPolygon(mid, r.points) && r.points.every((p, i) => projectOnSegment(mid, p, r.points[(i + 1) % r.points.length]).distance > clear));
  });

  /* ------------------------------------------------------------ render */
  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      {/* Canvas */}
      <div className="relative min-h-[60svh] flex-1 overflow-hidden rounded-sm bg-[#e9e5dc] ring-1 ring-ink/10 lg:min-h-0">
        <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-1 rounded-sm bg-white/95 p-1 shadow-sm ring-1 ring-ink/10" role="toolbar" aria-label="Tracing tools">
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              title={`${t.label} (${t.key})`}
              aria-pressed={tool === t.id}
              onClick={() => {
                setTool(t.id);
                setChain([]);
                setCalib(null);
              }}
              className={`rounded-sm px-3 py-1.5 text-sm font-semibold transition ${tool === t.id ? "bg-olive text-ivory" : "text-ink-soft hover:bg-linen"}`}
            >
              {t.label}
              <span className="ml-1 text-xs opacity-50">{t.key}</span>
            </button>
          ))}
        </div>
        <div className="absolute top-3 right-3 z-10 flex gap-1 rounded-sm bg-white/95 p-1 shadow-sm ring-1 ring-ink/10">
          {chain.length > 0 && (
            <button type="button" onClick={undoPoint} className="rounded-sm bg-bronze px-2.5 py-1.5 text-xs font-semibold text-ivory hover:bg-bronze-deep" title="Take back the last point only (Backspace)" data-testid="undo-point">
              ↶ Undo point
            </button>
          )}
          <button type="button" onClick={() => setShowDims((v) => !v)} aria-pressed={showDims} className={`rounded-sm px-2.5 py-1.5 text-xs font-semibold hover:bg-linen ${showDims ? "text-olive" : "text-ink-soft"}`} data-testid="toggle-dims">
            Dimensions
          </button>
          <button type="button" onClick={undo} disabled={!past.current.length} className="rounded-sm px-2.5 py-1.5 text-xs font-semibold text-ink-soft hover:bg-linen disabled:opacity-40">
            Undo
          </button>
          <button type="button" onClick={redo} disabled={!future.current.length} className="rounded-sm px-2.5 py-1.5 text-xs font-semibold text-ink-soft hover:bg-linen disabled:opacity-40">
            Redo
          </button>
          <button type="button" onClick={fit} className="rounded-sm px-2.5 py-1.5 text-xs font-semibold text-ink-soft hover:bg-linen">
            Fit
          </button>
        </div>
        <p className="pointer-events-none absolute bottom-3 left-3 z-10 max-w-md rounded-sm bg-ink/80 px-3 py-2 text-sm text-ivory">
          {reviewing ? "Click a room to check it, or click inside a room the reader missed to add it." : tools.find((t) => t.id === tool)?.hint}
        </p>

        <div
          ref={container}
          className={`absolute inset-0 touch-none ${tool === "pan" ? "cursor-grab" : tool === "select" ? "cursor-default" : "cursor-crosshair"}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => setCursor(null)}
          onDoubleClick={() => (tool === "wall" || tool === "room") && finishChain()}
          onContextMenu={(e) => e.preventDefault()}
          data-testid="plan-canvas"
        >
          <svg className="h-full w-full select-none" aria-label="Floor plan tracing canvas">
            <g transform={`translate(${view.tx} ${view.ty}) scale(${view.z})`}>
              <rect width={imageWidth} height={imageHeight} fill="#fff" />
              {imageUrl ? (
                <image href={imageUrl} width={imageWidth} height={imageHeight} opacity={imageOpacity} preserveAspectRatio="none" />
              ) : (
                <>
                  {/* Drawing grid: fine lines every 0.5 m, stronger every metre */}
                  <defs>
                    <pattern id="grid-fine" width={500 / effMmPx} height={500 / effMmPx} patternUnits="userSpaceOnUse">
                      <path d={`M ${500 / effMmPx} 0 L 0 0 0 ${500 / effMmPx}`} fill="none" stroke="#e4ded2" strokeWidth={k} />
                    </pattern>
                    <pattern id="grid-metre" width={1000 / effMmPx} height={1000 / effMmPx} patternUnits="userSpaceOnUse">
                      <rect width={1000 / effMmPx} height={1000 / effMmPx} fill="url(#grid-fine)" />
                      <path d={`M ${1000 / effMmPx} 0 L 0 0 0 ${1000 / effMmPx}`} fill="none" stroke="#cfc6b6" strokeWidth={1.3 * k} />
                    </pattern>
                  </defs>
                  <rect width={imageWidth} height={imageHeight} fill="url(#grid-metre)" data-testid="draw-grid" />
                </>
              )}

              <g opacity={reviewing ? 0.35 : 1}>
                <PlanLayers plan={plan} mmPx={mmPx} effMmPx={effMmPx} k={k} selection={selection} />
              </g>
              {reviewing && reader.solved && <ReaderOverlay rows={reader.solved.rows} selectedId={readerSel} k={k} />}

              {/* Calibration line (not shown when the scale was read from room sizes) */}
              {((plan.calibration && plan.calibration.source !== "auto") || calib) && (
                <CalibrationMark
                  a={calib ? calib.a : plan.calibration!.a}
                  b={calib ? (calib.b ?? cursor ?? calib.a) : plan.calibration!.b}
                  label={calib ? (calib.b ? "?" : "") : formatLength(plan.calibration!.lengthMm)}
                  k={k}
                  dim={!calib && tool !== "calibrate"}
                />
              )}

              {/* Drafts */}
              {chain.length > 0 && cursor && (tool === "wall" || tool === "room") && (
                <>
                  <polyline
                    points={(tool === "wall" ? [chain[chain.length - 1], cursor] : [...chain, cursor]).map((p) => `${p.x},${p.y}`).join(" ")}
                    fill={tool === "room" ? "#ad7e36" : "none"}
                    fillOpacity={0.12}
                    stroke="#ad7e36"
                    strokeWidth={tool === "wall" ? Math.max(wallMm / effMmPx, 2 * k) : 2 * k}
                    strokeOpacity={tool === "wall" ? 0.55 : 1}
                    strokeDasharray={tool === "room" ? `${6 * k} ${4 * k}` : undefined}
                  />
                  <LengthTag a={chain[chain.length - 1]} b={cursor} text={lengthLabel(dist(chain[chain.length - 1], cursor))} k={k} />
                </>
              )}
              {tool === "stairs" && chain.length === 1 && cursor && dist(chain[0], cursor) > 2 && (
                <polygon
                  points={flightCorners({ id: "draft", a: chain[0], b: cursor, widthMm: DEFAULT_STAIR_MM, steps: 2 }, effMmPx).map((p) => `${p.x},${p.y}`).join(" ")}
                  fill="#ad7e36"
                  fillOpacity={0.15}
                  stroke="#ad7e36"
                  strokeWidth={2 * k}
                  strokeDasharray={`${6 * k} ${4 * k}`}
                />
              )}
              {tool === "stairs" && chain.length === 1 && cursor && <LengthTag a={chain[0]} b={cursor} text={lengthLabel(dist(chain[0], cursor))} k={k} />}
              {tool === "room" && chain.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={(i === 0 ? 6 : 4) * k} fill={i === 0 ? "#ad7e36" : "#fff"} stroke="#ad7e36" strokeWidth={1.5 * k} />)}

              {/* Wall lengths: click one to select the wall and type its length */}
              {showDims && mmPx && !reviewing &&
                plan.walls.map((w) => {
                  const len = dist(w.a, w.b);
                  if (len * view.z < 40) return null; // too short on screen to label
                  const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
                  const nx = -(w.b.y - w.a.y) / (len || 1);
                  const ny = (w.b.x - w.a.x) / (len || 1);
                  const off = w.thicknessMm / effMmPx / 2 + 9 * k;
                  return (
                    <text
                      key={`d${w.id}`}
                      x={m.x + nx * off}
                      y={m.y + ny * off}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={10 * k}
                      fontWeight={600}
                      fill="#5c4a36"
                      style={{ paintOrder: "stroke", stroke: "#fff", strokeWidth: 3 * k, cursor: "pointer" }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setTool("select");
                        setSelection({ kind: "wall", id: w.id });
                      }}
                      data-testid="wall-dim"
                    >
                      {formatFeet(len * mmPx)}
                    </text>
                  );
                })}

              {/* Drawing guides: what the pointer has lined up with or locked onto */}
              {cursor && (tool === "wall" || tool === "room" || tool === "stairs") && (
                <g pointerEvents="none" data-testid="draw-guides">
                  {(() => {
                    const onX = vertices.find((v) => Math.abs(v.x - cursor.x) < 0.5 && dist(v, cursor) > 1);
                    const onY = vertices.find((v) => Math.abs(v.y - cursor.y) < 0.5 && dist(v, cursor) > 1);
                    const at = vertices.find((v) => dist(v, cursor) < 0.5);
                    const start = chain.length > 1 && dist(chain[0], cursor) < 0.5;
                    return (
                      <>
                        {onX && <line x1={onX.x} y1={onX.y} x2={cursor.x} y2={cursor.y} stroke="#2f7d6d" strokeWidth={1.2 * k} strokeDasharray={`${6 * k} ${4 * k}`} />}
                        {onY && <line x1={onY.x} y1={onY.y} x2={cursor.x} y2={cursor.y} stroke="#2f7d6d" strokeWidth={1.2 * k} strokeDasharray={`${6 * k} ${4 * k}`} />}
                        {(at || start) && <circle cx={cursor.x} cy={cursor.y} r={9 * k} fill="none" stroke={start ? "#ad7e36" : "#2f7d6d"} strokeWidth={2 * k} />}
                        {start && (
                          <text x={cursor.x} y={cursor.y - 14 * k} textAnchor="middle" fontSize={11 * k} fontWeight={700} fill="#8a6226" style={{ paintOrder: "stroke", stroke: "#fff", strokeWidth: 3 * k }}>
                            Click to close
                          </text>
                        )}
                      </>
                    );
                  })()}
                </g>
              )}

              {/* Wall check: gaps and open room sides, marked on the plan */}
              {!reviewing &&
                issuesW.map((i) =>
                  i.kind === "gap" ? (
                    <g key={i.id} pointerEvents="none">
                      <line x1={i.at.x} y1={i.at.y} x2={i.to.x} y2={i.to.y} stroke="#b3261e" strokeWidth={3 * k} strokeDasharray={`${4 * k} ${3 * k}`} />
                      <circle cx={i.at.x} cy={i.at.y} r={6 * k} fill="none" stroke="#b3261e" strokeWidth={2 * k} />
                    </g>
                  ) : (
                    <line key={i.id} x1={i.a.x} y1={i.a.y} x2={i.b.x} y2={i.b.y} stroke="#b3261e" strokeOpacity={0.55} strokeWidth={4 * k} strokeDasharray={`${8 * k} ${5 * k}`} pointerEvents="none" />
                  ),
                )}

              {/* Selection handles */}
              {handles.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={6 * k} fill="#fff" stroke="#ad7e36" strokeWidth={2 * k} />
              ))}

              {/* Cursor */}
              {cursor && (tool === "wall" || tool === "room" || tool === "stairs" || tool === "calibrate") && (
                <g stroke="#ad7e36" strokeWidth={1.2 * k}>
                  <line x1={cursor.x - 10 * k} y1={cursor.y} x2={cursor.x + 10 * k} y2={cursor.y} />
                  <line x1={cursor.x} y1={cursor.y - 10 * k} x2={cursor.x} y2={cursor.y + 10 * k} />
                </g>
              )}
            </g>
          </svg>
        </div>
      </div>

      {/* Side panel */}
      <aside className="w-full shrink-0 space-y-5 overflow-y-auto pt-5 text-sm lg:w-80 lg:pt-0 lg:pl-5">
        <SaveStatus save={save} onSave={saveNow} />

        {notice && (
          <div role="status" className="rounded-sm bg-olive/10 p-3 text-sm text-olive-deep" data-testid="reader-notice">
            {notice}
            <a href="?view=furnish" className="mt-2 block font-semibold text-olive underline-offset-2 hover:underline">
              Next: furnish the rooms →
            </a>
          </div>
        )}

        {blank ? (
          <section className="rounded-sm bg-white p-4 ring-1 ring-olive/25" data-testid="draw-help">
            <h2 className="text-base font-semibold text-ink">Drawing a plan</h2>
            <p className="mt-1 text-sm text-ink-soft">
              The grid is to scale: fine lines every 0.5 m, bold lines every metre, and points snap to 50 mm. Draw the <strong>Walls</strong> (W), add <strong>Doors</strong> and <strong>Windows</strong>, then trace each <strong>Room</strong> (R) inside them. Lengths show as you draw; type exact sizes in the panel once a wall or room is selected.
            </p>
          </section>
        ) : reader.state.phase === "idle" || reader.state.phase === "error" ? (
          <section className="rounded-sm bg-white p-4 ring-1 ring-olive/25">
            <h2 className="text-base font-semibold text-ink">Read sizes from the plan</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Finds the room names and sizes written on the drawing (such as 12&apos;0&quot; × 11&apos;0&quot;), sets the scale and creates the rooms, walls and doors for you to check.
            </p>
            {reader.state.phase === "error" && <p className="mt-2 text-sm text-[#8a2a1c]">{reader.state.message}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={reader.run} className="rounded-sm bg-olive px-4 py-2 text-sm font-semibold text-ivory" data-testid="reader-run">
                Read sizes from plan
              </button>
              <button type="button" onClick={reader.manual} className="rounded-sm px-3 py-2 text-sm font-semibold text-ink-soft ring-1 ring-ink/15">
                Click rooms and type sizes
              </button>
            </div>
          </section>
        ) : (
          <PlanReaderPanel
            reader={reader}
            selectedId={readerSel}
            onSelect={setReaderSel}
            hasTracing={plan.walls.length > 0 || plan.rooms.length > 0}
            onApply={() => {
              const next = reader.apply(plan);
              if (!next) return;
              commit(next);
              setSelection(null);
              setReaderSel(null);
              setTool("select");
              setNotice(`Created ${next.rooms.length} rooms, ${next.walls.length} walls, ${next.openings.length} doors and windows${next.stairs.length ? ` and a staircase of ${next.stairs.length} flight${next.stairs.length === 1 ? "" : "s"}` : ""}. Check them on the plan: drag a wall or corner, or select a room to type its exact size.`);
            }}
          />
        )}

        {mmPx && (plan.walls.length > 0 || plan.rooms.length > 0) && (
          <section className={`rounded-sm p-4 ring-1 ${issuesW.length ? "bg-[#b3261e]/5 ring-[#b3261e]/30" : "bg-white ring-ink/8"}`} data-testid="wall-check">
            <h2 className="font-semibold text-ink">Wall check</h2>
            {issuesW.length === 0 ? (
              <p className="mt-1 text-xs text-olive">All walls meet cleanly and every room side has a wall.</p>
            ) : (
              <>
                <p className="mt-1 text-xs text-ink">
                  {issuesW.filter((i) => i.kind === "gap").length} gap{issuesW.filter((i) => i.kind === "gap").length === 1 ? "" : "s"} between walls ·{" "}
                  {issuesW.filter((i) => i.kind === "open-side").length} room side{issuesW.filter((i) => i.kind === "open-side").length === 1 ? "" : "s"} without a wall (red dashes on the plan)
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {issuesW.some((i) => i.kind === "gap") && (
                    <button type="button" onClick={() => commit(joinGaps(plan, mmPx))} className="rounded-sm bg-olive px-2.5 py-1 text-xs font-semibold text-ivory hover:bg-olive-deep" data-testid="join-gaps">
                      Join all gaps
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const it = issuesW[issueIndex % issuesW.length];
                      setIssueIndex((n) => n + 1);
                      if (it.kind === "gap") {
                        setTool("select");
                        setSelection({ kind: "wall", id: it.wallId });
                      } else {
                        setTool("select");
                        setSelection({ kind: "room", id: it.roomId });
                      }
                    }}
                    className="rounded-sm bg-white px-2.5 py-1 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen"
                  >
                    Show next
                  </button>
                </div>
                <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-xs">
                  {issuesW.slice(0, 20).map((i) =>
                    i.kind === "gap" ? (
                      <li key={i.id} className="text-ink">● A wall stops {formatFeet(i.mm)} short of the next wall</li>
                    ) : (
                      <li key={i.id} className="flex items-center justify-between gap-2 text-ink">
                        <span>● {i.roomName}: a side with no wall</span>
                        <button
                          type="button"
                          onClick={() => commit({ ...plan, walls: [...plan.walls, { id: newId(), a: { ...i.a }, b: { ...i.b }, thicknessMm: 115 }] })}
                          className="shrink-0 font-semibold text-olive hover:underline"
                          data-testid="add-wall-side"
                        >
                          Add wall
                        </button>
                      </li>
                    ),
                  )}
                </ul>
                <p className="mt-2 text-[11px] text-ink-soft">A side left open on purpose (a living room opening into the dining) can stay as it is.</p>
              </>
            )}
          </section>
        )}

        <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
          <h2 className="font-semibold text-ink">Scale</h2>
          {calib?.b ? (
            <form
              className="mt-3 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                applyCalibration();
              }}
            >
              <label className="block text-xs font-semibold text-ink-soft">
                Real length of the line you drew
                <input
                  autoFocus
                  value={calibInput}
                  onChange={(e) => setCalibInput(e.target.value)}
                  placeholder={`e.g. 3.6 m, 3600 mm or 12' 6"`}
                  className="mt-1 w-full rounded-sm border border-ink/15 px-2.5 py-2 text-sm focus:border-olive focus:outline-none"
                  data-testid="calibration-input"
                />
              </label>
              {calibError && <p className="text-xs text-[#8a2a1c]">{calibError}</p>}
              <div className="flex gap-2">
                <button type="submit" className="rounded-sm bg-olive px-3 py-1.5 text-xs font-semibold text-ivory">
                  Set scale
                </button>
                <button type="button" onClick={() => setCalib(null)} className="rounded-sm px-3 py-1.5 text-xs font-semibold text-ink-soft ring-1 ring-ink/15">
                  Cancel
                </button>
              </div>
            </form>
          ) : blank && mmPx ? (
            <p className="mt-2 text-ink-soft">Drawn to scale on the grid (1 square = 1 m).</p>
          ) : mmPx ? (
            <p className="mt-2 text-ink-soft">
              {plan.calibration?.source === "auto" ? "Read from the room sizes on the plan" : "Set by hand"}: 1 px = {mmPx.toFixed(1)} mm.{" "}
              <button type="button" className="font-semibold text-olive hover:underline" onClick={() => setTool("calibrate")}>
                Re-measure
              </button>
            </p>
          ) : (
            <p className="mt-2 text-bronze-deep">
              Not set yet. Use <strong>Read sizes from plan</strong> above, or <strong>Set scale by hand</strong> on a dimension you know.
            </p>
          )}
        </section>

        {selectedWall && (
          <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
            <h2 className="font-semibold text-ink">Wall</h2>
            <p className="mt-1 text-ink-soft">Length {lengthLabel(dist(selectedWall.a, selectedWall.b))}</p>
            {mmPx && (
              <NumberField
                label="Length (mm), from its first end"
                value={Math.round(dist(selectedWall.a, selectedWall.b) * mmPx)}
                min={100}
                max={50000}
                onChange={(v) => {
                  // Stretch or shorten from end A; whatever is joined to end B moves with it.
                  const len = dist(selectedWall.a, selectedWall.b) || 1;
                  const k = v / mmPx / len - 1;
                  const dx = (selectedWall.b.x - selectedWall.a.x) * k;
                  const dy = (selectedWall.b.y - selectedWall.a.y) * k;
                  const next = clone(plan);
                  movePoints(next, pointRefsAt(selectedWall.b).map((ref) => ({ ref, orig: ref.wallId ? { ...plan.walls.find((x) => x.id === ref.wallId)![ref.end!] } : { ...plan.rooms.find((x) => x.id === ref.roomId)!.points[ref.index!] } })), dx, dy);
                  commit(next);
                }}
              />
            )}
            <NumberField
              label="Thickness (mm)"
              value={selectedWall.thicknessMm}
              min={50}
              max={1000}
              onChange={(v) => update((d) => void (d.walls.find((w) => w.id === selectedWall.id)!.thicknessMm = v))}
            />
            {(() => {
              const vertical = Math.abs(selectedWall.a.x - selectedWall.b.x) < Math.abs(selectedWall.a.y - selectedWall.b.y);
              const [neg, pos] = vertical ? ["← Left", "Right →"] : ["↑ Up", "Down ↓"];
              const mm = Math.round(parseLengthToMm(moveMm) ?? 0);
              return (
                <div className="mt-3" data-testid="wall-move">
                  <label className="block text-xs font-semibold text-ink-soft">
                    Move the wall by
                    <input value={moveMm} onChange={(e) => setMoveMm(e.target.value)} placeholder={`100 mm, 6", 1'`} className="mt-1 w-full rounded-sm border border-ink/15 px-2.5 py-1.5 text-sm" data-testid="wall-move-mm" />
                  </label>
                  <div className="mt-1.5 flex gap-1.5">
                    {[neg, pos].map((label, i) => (
                      <button key={label} type="button" disabled={!mm} onClick={() => offsetWall(selectedWall.id, i ? mm : -mm)} className="flex-1 rounded-sm px-2 py-1.5 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen disabled:opacity-40" data-testid={i ? "wall-move-pos" : "wall-move-neg"}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}
            <button type="button" onClick={() => extendWall(selectedWall.id)} className="mt-3 w-full rounded-sm px-2 py-1.5 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen" data-testid="wall-extend">
              Extend loose ends to meet the next wall
            </button>
            {toolMsg && <p className="mt-2 text-xs text-olive-deep" role="status">{toolMsg}</p>}
            <p className="mt-3 text-xs text-ink-soft">Drag the wall to move it (Shift: move freely). Drag an end to lengthen or shorten it; drop it on another wall to join them. Arrow keys nudge 10 mm (Shift: 100 mm). Rooms and walls joined to it follow.</p>
            <DeleteButton onClick={deleteSelection} label="Delete wall" />
          </section>
        )}

        {selectedOpening && (
          <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
            <h2 className="font-semibold text-ink capitalize">{selectedOpening.kind === "opening" ? "Open passage" : selectedOpening.kind}</h2>
            <OpeningFields
              opening={selectedOpening}
              wall={wallById.get(selectedOpening.wallId)}
              mmPx={mmPx}
              onChange={(patch) => update((d) => Object.assign(d.openings.find((o) => o.id === selectedOpening.id)!, patch))}
            />
            <p className="mt-3 text-xs text-ink-soft">Drag it along the wall, or use the arrow keys.</p>
            <DeleteButton onClick={deleteSelection} label={`Delete ${selectedOpening.kind}`} />
          </section>
        )}

        {selectedRoom && (
          <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold text-ink">Room</h2>
              <button type="button" onClick={() => setSelection(null)} className="text-xs font-semibold text-ink-soft hover:text-olive hover:underline" data-testid="room-unselect">
                ✕ Unselect
              </button>
            </div>
            <label className="mt-3 block text-xs font-semibold text-ink-soft">
              Name
              <input
                value={selectedRoom.name}
                maxLength={60}
                onChange={(e) => {
                  const name = e.target.value;
                  setPlan((p) => ({ ...p, rooms: p.rooms.map((r) => (r.id === selectedRoom.id ? { ...r, name: name || " " } : r)) }));
                }}
                onFocus={() => past.current.push(clone(plan))}
                className="mt-1 w-full rounded-sm border border-ink/15 px-2.5 py-1.5 text-sm"
                data-testid="room-name"
              />
            </label>
            <label className="mt-3 block text-xs font-semibold text-ink-soft">
              Type
              <select
                value={selectedRoom.type}
                onChange={(e) => update((d) => void (d.rooms.find((r) => r.id === selectedRoom.id)!.type = e.target.value as RoomType))}
                className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1.5 text-sm capitalize"
              >
                {roomTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              {roomDimensions(selectedRoom, mmPx) && (
                <>
                  <dt className="text-ink-soft">Size</dt>
                  <dd className="font-semibold text-ink">{roomDimensions(selectedRoom, mmPx)}</dd>
                </>
              )}
              {selectedRoom.written && (
                <>
                  <dt className="text-ink-soft">On plan</dt>
                  <dd className="text-ink">{selectedRoom.written}</dd>
                </>
              )}
              <dt className="text-ink-soft">Area</dt>
              <dd className="text-ink">{mmPx ? formatArea(roomAreaM2(selectedRoom, mmPx)!) : "Set the scale to see the area."}</dd>
            </dl>
            {mmPx && rectOf(selectedRoom) && (
              <div className="mt-3 rounded-sm bg-linen/60 p-2.5" data-testid="room-size">
                <p className="text-xs font-semibold text-ink">Correct the size</p>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <SizeField label="Width (across)" mm={(rectOf(selectedRoom)!.x1 - rectOf(selectedRoom)!.x0) * mmPx} onChange={(v) => resizeRoom(selectedRoom, "x", v, keepSide)} testId="room-width" />
                  <SizeField label="Depth (down)" mm={(rectOf(selectedRoom)!.y1 - rectOf(selectedRoom)!.y0) * mmPx} onChange={(v) => resizeRoom(selectedRoom, "y", v, keepSide)} testId="room-depth" />
                </div>
                <label className="mt-2 block text-xs font-semibold text-ink-soft">
                  Keep in place
                  <select value={keepSide} onChange={(e) => setKeepSide(e.target.value as typeof keepSide)} className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1 text-xs" data-testid="room-keep">
                    <option value="start">Top-left corner (grow right and down)</option>
                    <option value="centre">Centre (grow both ways)</option>
                    <option value="end">Bottom-right corner (grow left and up)</option>
                  </select>
                </label>
                <p className="mt-2 text-xs text-ink-soft">Type feet and inches (12&apos; 6&quot;), metres or mm. The walls on the moving sides move too, with any room sharing them. Drag a side with no wall to move it.</p>
              </div>
            )}
            <DeleteButton onClick={deleteSelection} label="Delete room" />
          </section>
        )}

        {selection?.kind === "stair" && plan.stairs.find((f) => f.id === selection.id) && (() => {
          const i = plan.stairs.findIndex((f) => f.id === selection.id);
          const f = plan.stairs[i];
          const totalSteps = plan.stairs.reduce((n, x) => n + x.steps, 0);
          const riser = Math.round(plan.design.ceilingMm / Math.max(1, totalSteps));
          const setF = (patch: Partial<StairFlight>) => update((d) => Object.assign(d.stairs.find((x) => x.id === f.id)!, patch));
          return (
            <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8" data-testid="stair-panel">
              <h2 className="font-semibold text-ink">
                Stair flight {i + 1} of {plan.stairs.length}
              </h2>
              <p className="mt-1 text-ink-soft">
                Length {lengthLabel(dist(f.a, f.b))} · riser about {riser} mm{riser > 190 ? " (steep: add steps)" : ""}
              </p>
              <NumberField label="Steps" value={f.steps} min={2} max={30} onChange={(v) => setF({ steps: v })} />
              <NumberField label="Width (mm)" value={f.widthMm} min={500} max={4000} onChange={(v) => setF({ widthMm: v })} />
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setF({ a: f.b, b: f.a })} className="rounded-sm px-2.5 py-1.5 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen" data-testid="stair-flip">
                  Flip up / down
                </button>
                <button type="button" onClick={() => setF({ steps: Math.max(2, Math.min(30, Math.round((plan.design.ceilingMm / STAIR_RISER_MM) * (f.steps / Math.max(1, totalSteps))))) })} className="rounded-sm px-2.5 py-1.5 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen">
                  Comfortable steps
                </button>
                {i > 0 && (
                  <button type="button" onClick={() => update((d) => void ([d.stairs[i - 1], d.stairs[i]] = [d.stairs[i], d.stairs[i - 1]]))} className="rounded-sm px-2.5 py-1.5 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen">
                    Climb earlier
                  </button>
                )}
              </div>
              <p className="mt-3 text-xs text-ink-soft">Drag the flight to move it, drag its ends to change its length or direction. The arrow points up. Flights are climbed in order; the space between one and the next becomes a landing.</p>
              <DeleteButton onClick={deleteSelection} label="Delete flight" />
            </section>
          );
        })()}

        {!selection && tool === "wall" && (
          <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
            <h2 className="font-semibold text-ink">New walls</h2>
            <NumberField label="Thickness (mm)" value={wallMm} min={50} max={1000} onChange={setWallMm} />
            <p className="mt-2 text-xs text-ink-soft">230 mm is a standard 9″ brick wall; use 115 mm for 4½″ partitions.</p>
          </section>
        )}

        <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
          <h2 className="font-semibold text-ink">Rooms</h2>
          {plan.rooms.length === 0 ? (
            <p className="mt-2 text-ink-soft">Trace rooms with the Room tool to list them here with their areas.</p>
          ) : (
            <ul className="mt-2 divide-y divide-ink/6" data-testid="room-list">
              {plan.rooms.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setSelection({ kind: "room", id: r.id })} className="flex w-full items-center justify-between gap-2 py-1.5 text-left hover:text-olive">
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: roomColours[r.type] }} aria-hidden />
                      {r.name}
                    </span>
                    <span className="text-xs text-ink-soft">{mmPx ? formatArea(roomAreaM2(r, mmPx)!) : "—"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {totalArea !== null && plan.rooms.length > 0 && (
            <p className="mt-2 border-t border-ink/10 pt-2 font-semibold text-ink" data-testid="total-area">
              Total {formatArea(totalArea)}
            </p>
          )}
          {strayWalls.length > 0 && (
            <div className="mt-3 rounded-sm bg-bronze/10 p-2.5 text-xs text-ink" data-testid="stray-walls">
              <p>
                <strong>{strayWalls.length}</strong> wall{strayWalls.length === 1 ? " stands" : "s stand"} inside a room (often a misread line or furniture edge).
              </p>
              <div className="mt-1.5 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const w = strayWalls[strayIndex % strayWalls.length];
                    setStrayIndex((n) => n + 1);
                    setTool("select");
                    setSelection({ kind: "wall", id: w.id });
                  }}
                  className="rounded-sm bg-white px-2 py-1 font-semibold ring-1 ring-ink/15 hover:bg-linen"
                  data-testid="stray-show"
                >
                  Show next
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!window.confirm(`Remove ${strayWalls.length} wall${strayWalls.length === 1 ? "" : "s"} standing inside rooms?`)) return;
                    const ids = new Set(strayWalls.map((w) => w.id));
                    update((d) => {
                      d.walls = d.walls.filter((w) => !ids.has(w.id));
                      d.openings = d.openings.filter((o) => !ids.has(o.wallId));
                    });
                    setSelection(null);
                  }}
                  className="rounded-sm bg-white px-2 py-1 font-semibold text-[#8a2a1c] ring-1 ring-ink/15 hover:bg-linen"
                  data-testid="stray-remove"
                >
                  Remove them
                </button>
              </div>
            </div>
          )}
          <p className="mt-3 text-xs text-ink-soft">
            {plan.walls.length} walls · {plan.openings.filter((o) => o.kind === "door").length} doors · {plan.openings.filter((o) => o.kind === "window").length} windows{plan.stairs.length ? ` · ${plan.stairs.length} stair flight${plan.stairs.length === 1 ? "" : "s"}` : ""}
          </p>
        </section>

        <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
          <label className={`block text-xs font-semibold text-ink-soft ${blank ? "hidden" : ""}`}>
            Plan image visibility
            <input type="range" min={0} max={1} step={0.05} value={imageOpacity} onChange={(e) => setImageOpacity(Number(e.target.value))} className="mt-2 w-full accent-[#434b1e]" />
          </label>
          <p className="mt-3 text-xs text-ink-soft">
            Shortcuts: V W D N R S C H for tools · Space+drag to pan · scroll to zoom · Ctrl+Z / Ctrl+Shift+Z · Delete · Esc
          </p>
        </section>
      </aside>
    </div>
  );
}

/**
 * Save state with a Save button (and Ctrl+S / Cmd+S). Work is also saved automatically a moment
 * after each change; the button saves at once, e.g. before closing the tab.
 */
export function SaveStatus({ save, onSave }: { save: { state: string; at?: string; message?: string }; onSave?: () => void | Promise<void> }) {
  useEffect(() => {
    if (!onSave) return;
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void onSave();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onSave]);
  const button = onSave && save.state !== "conflict" && (
    <button
      type="button"
      onClick={() => void onSave()}
      disabled={save.state === "saving"}
      title="Save now (Ctrl+S). Changes are also saved automatically."
      className={`rounded-sm px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${save.state === "saved" ? "text-ink-soft ring-1 ring-ink/15 hover:bg-linen" : "bg-olive text-ivory hover:bg-olive-deep"}`}
      data-testid="save-now"
    >
      {save.state === "saving" ? "Saving…" : save.state === "saved" ? "Saved ✓" : "Save"}
    </button>
  );
  const time = save.at ? new Date(save.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : null;
  if (save.state === "conflict" || save.state === "error")
    return (
      <div role="alert" className="rounded-sm bg-[#8a2a1c]/10 p-3 text-sm text-[#8a2a1c]">
        {save.message}
        {button && <div className="mt-2">{button}</div>}
        {save.state === "conflict" && (
          <button type="button" onClick={() => window.location.reload()} className="mt-2 block font-semibold underline">
            Reload plan
          </button>
        )}
      </div>
    );
  const text = save.state === "saving" ? "Saving…" : save.state === "dirty" ? "Unsaved changes" : time ? `All changes saved · ${time}` : "All changes saved";
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs font-semibold text-ink-soft" data-testid="save-status" data-state={save.state}>
        <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${save.state === "saved" ? "bg-olive" : "bg-bronze"}`} aria-hidden />
        {text}
      </p>
      {button}
    </div>
  );
}

function NumberField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const apply = () => {
    const v = Math.round(Number(draft));
    if (Number.isFinite(v) && v >= min && v <= max && v !== value) onChange(v);
    else setDraft(String(value));
  };
  return (
    <label className="mt-3 block text-xs font-semibold text-ink-soft">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => e.key === "Enter" && apply()}
        className="mt-1 w-full rounded-sm border border-ink/15 px-2.5 py-1.5 text-sm"
      />
    </label>
  );
}

/** A length typed as feet-inches, metres or mm; shows feet-inches. */
function SizeField({ label, mm, onChange, testId }: { label: string; mm: number; onChange: (mm: number) => void; testId?: string }) {
  const shown = formatFeet(mm);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const apply = () => {
    const v = parseLengthToMm(draft.replace(/′/g, "'").replace(/″/g, '"').replace(/'\s+/, "'"));
    if (v && v >= 300 && v <= 50000 && Math.abs(v - mm) > 5) onChange(v);
    else setDraft(shown);
  };
  return (
    <label className="block text-xs font-semibold text-ink-soft">
      {label}
      <input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={apply} onKeyDown={(e) => e.key === "Enter" && apply()} className="mt-1 w-full rounded-sm border border-ink/15 bg-white px-2 py-1 text-sm text-ink" data-testid={testId} />
    </label>
  );
}

function DeleteButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className="mt-4 text-xs font-semibold text-[#8a2a1c] hover:underline">
      {label}
    </button>
  );
}

function LengthTag({ a, b, text, k }: { a: Pt; b: Pt; text: string; k: number }) {
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return (
    <text x={m.x} y={m.y - 10 * k} textAnchor="middle" fontSize={12 * k} fontWeight={600} fill="#8a6226" style={{ paintOrder: "stroke", stroke: "#fff", strokeWidth: 4 * k }}>
      {text}
    </text>
  );
}

function CalibrationMark({ a, b, label, k, dim }: { a: Pt; b: Pt; label: string; k: number; dim: boolean }) {
  return (
    <g opacity={dim ? 0.45 : 1}>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#ad7e36" strokeWidth={2 * k} strokeDasharray={`${8 * k} ${4 * k}`} />
      {[a, b].map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={5 * k} fill="#ad7e36" />
      ))}
      {label && <LengthTag a={a} b={b} text={label} k={k} />}
    </g>
  );
}
