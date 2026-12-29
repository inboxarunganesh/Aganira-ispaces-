"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { alignAlongWall, checkFit, clearanceZone, itemFootprint, layerOf, quarterTurn, snapToWall, type FitIssue } from "@/lib/fit";
import { defaultElevationMm } from "./three/furnitureDefaults";
import { MaterialLibrary } from "./MaterialLibrary";
import { centroid, clampOpeningT, dist, mmPerPx, newId, openingSpan, pointInPolygon, projectOnSegment, type Opening, type PlacedItem, type PlanData, type Pt, type RoomType } from "@/lib/plan";
import { OpeningFields } from "./OpeningFields";
import { SaveStatus } from "./PlanEditor";
import { PlanLayers } from "./PlanLayers";
import { useAutosave } from "./useAutosave";

export type CatalogEntry = {
  sku: string;
  name: string;
  category: string;
  model: PlacedItem["model"];
  widthMm: number;
  depthMm: number;
  heightMm: number;
  clearanceMm: number;
};
export type ThemeOption = { slug: string; name: string; note: string; swatch: string[] };

const modelColour: Partial<Record<PlacedItem["model"], string>> = {
  rug: "#d9cdb8",
  bed: "#b9a07e",
  wardrobe: "#8a6440",
  "kitchen-base": "#9b8c76",
  "kitchen-tall": "#7f705d",
  fridge: "#a9b0b3",
  plant: "#6b7444",
  "kitchen-corner": "#9b8c76",
  "kitchen-sink": "#8f9aa0",
  "kitchen-hob": "#5e5a54",
  "kitchen-wall": "#c9bda8",
  chimney: "#b9bec2",
  "oven-tall": "#6f665a",
  dishwasher: "#b9bec2",
  "washing-machine": "#e6e6e2",
  microwave: "#3a3a3a",
  "kitchen-props": "#d8cbb2",
  "open-shelf": "#c9a77c",
};

/** Pieces whose shutters, shades and tops can take finishes from the material library. */
const SHUTTERED = new Set(["kitchen-base", "kitchen-tall", "kitchen-corner", "kitchen-sink", "kitchen-hob", "kitchen-wall", "oven-tall", "wardrobe", "tv-unit", "shoe-rack", "dresser", "bookshelf", "vanity", "pooja", "desk"]);
const TOPPED = new Set(["kitchen-base", "kitchen-corner", "kitchen-sink", "kitchen-hob", "dishwasher", "washing-machine", "vanity", "dining-table", "coffee-table", "side-table"]);

/** Catalogue categories that suit each kind of room; decor (rugs, planters) suits every room. */
const roomCategories: Record<RoomType, string[]> = {
  living: ["Living", "Dining"],
  dining: ["Dining", "Living"],
  bedroom: ["Bedroom", "Study"],
  kitchen: ["Kitchen"],
  bathroom: ["Bath & utility"],
  utility: ["Bath & utility"],
  store: ["Bath & utility"],
  pooja: ["Pooja & foyer"],
  foyer: ["Pooja & foyer"],
  study: ["Study", "Living"],
  balcony: ["Living"],
  parking: [],
  staircase: [],
  other: [],
};
const isDecor = (c: CatalogEntry) => c.model === "rug" || c.model === "plant";

type Drag = { kind: "pan"; sx: number; sy: number; tx: number; ty: number } | { kind: "move"; id: string; dx: number; dy: number } | null;

export function FurnishEditor({
  planId,
  imageUrl,
  imageWidth,
  imageHeight,
  initialData,
  initialRevision,
  catalog,
  themes,
}: {
  planId: string;
  imageUrl: string | null;
  imageWidth: number;
  imageHeight: number;
  initialData: PlanData;
  initialRevision: number;
  catalog: CatalogEntry[];
  themes: ThemeOption[];
}) {
  const [plan, setPlan] = useState(initialData);
  const past = useRef<PlanData[]>([]);
  const future = useRef<PlanData[]>([]);
  const [, bump] = useState(0);
  const [selected, setSelectedItem] = useState<string | null>(null);
  /** A door, window or wall picked for editing (walls stay editable after furnishing). */
  const [structure, setStructure] = useState<{ kind: "opening" | "wall"; id: string; t?: number } | null>(null);
  const setSelected = useCallback((id: string | null) => {
    setSelectedItem(id);
    if (id) setStructure(null);
  }, []);
  const [placing, setPlacing] = useState<{ entry: CatalogEntry; rotation: number } | null>(null);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [view, setView] = useState({ z: 0.2, tx: 0, ty: 0 });
  const [imageOpacity, setImageOpacity] = useState(0.35);
  const [snap, setSnap] = useState(true);
  const [query, setQuery] = useState("");
  const [roomId, setRoomId] = useState("");
  /** Catalogue entry being dragged onto the plan. */
  const dragEntry = useRef<CatalogEntry | null>(null);
  const drag = useRef<Drag>(null);
  const [dragging, setDragging] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  const mmPx = mmPerPx(plan);
  const effMmPx = mmPx ?? 15000 / imageWidth;
  const k = 1 / view.z;
  const save = useAutosave(planId, initialRevision, initialData, plan, dragging);

  const room = plan.rooms.find((r) => r.id === roomId) ?? null;
  const inRoom = useCallback((p: Pt) => !room || pointInPolygon(p, room.points), [room]);
  const allIssues = useMemo(() => checkFit(plan, mmPx), [plan, mmPx]);
  // With a room chosen, the fit check speaks only about that room's pieces.
  const issues = useMemo(() => (room ? allIssues.filter((i) => inRoom(plan.items.find((x) => x.id === i.itemId) ?? { x: -1e9, y: -1e9 })) : allIssues), [allIssues, room, inRoom, plan.items]);
  const issuesByItem = useMemo(() => {
    const m = new Map<string, FitIssue[]>();
    for (const i of issues) m.set(i.itemId, [...(m.get(i.itemId) ?? []), i]);
    return m;
  }, [issues]);
  const selectedItem = plan.items.find((i) => i.id === selected);

  /* ---------------------------------------------------------- history */
  const commit = useCallback((next: PlanData) => {
    setPlan((prev) => {
      past.current.push(prev);
      if (past.current.length > 200) past.current.shift();
      future.current = [];
      return next;
    });
    bump((n) => n + 1);
  }, []);
  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    setPlan((cur) => (future.current.push(cur), prev));
    bump((n) => n + 1);
  }, []);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    setPlan((cur) => (past.current.push(cur), next));
    bump((n) => n + 1);
  }, []);
  const updateItem = useCallback(
    (id: string, patch: Partial<PlacedItem>) => commit({ ...plan, items: plan.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
    [plan, commit],
  );

  /* ------------------------------------------------------------- view */
  const fit = useCallback(() => {
    const el = container.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const z = Math.min(width / imageWidth, height / imageHeight) * 0.94;
    setView({ z, tx: (width - imageWidth * z) / 2, ty: (height - imageHeight * z) / 2 });
  }, [imageWidth, imageHeight]);
  /** Zooms to a room with a little margin around it. */
  const zoomTo = useCallback(
    (pts: Pt[]) => {
      const el = container.current;
      if (!el || !pts.length) return;
      const { width, height } = el.getBoundingClientRect();
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const z = Math.min(8, Math.min(width / (x1 - x0), height / (y1 - y0)) * 0.78);
      setView({ z, tx: width / 2 - ((x0 + x1) / 2) * z, ty: height / 2 - ((y0 + y1) / 2) * z });
    },
    [],
  );
  const reframe = useCallback(() => (room ? zoomTo(room.points) : fit()), [room, zoomTo, fit]);
  useEffect(() => {
    reframe();
    window.addEventListener("resize", reframe);
    return () => window.removeEventListener("resize", reframe);
  }, [reframe]);
  const chooseRoom = (id: string) => {
    setRoomId(id);
    setPlacing(null);
  };
  const roomIndex = plan.rooms.findIndex((r) => r.id === roomId);
  const nextRoom = plan.rooms[roomIndex + 1];
  const saveAndNext = async () => {
    await save.saveNow();
    chooseRoom(nextRoom?.id ?? "");
  };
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
  const toImage = (e: { clientX: number; clientY: number }): Pt => {
    const r = container.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.tx) / view.z, y: (e.clientY - r.top - view.ty) / view.z };
  };

  /* --------------------------------------------------------- placement */
  /**
   * Fits a piece to its place: flush against the nearest wall (within `reachMm`), then slid along it
   * to meet the next unit or the corner exactly.
   */
  const withSnap = (item: PlacedItem, reachMm = 250): PlacedItem => {
    if (!snap || !mmPx || item.model === "rug" || item.model === "chair") return item;
    const s = snapToWall(item, plan, mmPx, reachMm);
    if (!s) return item;
    const placed = { ...item, ...s };
    const a = alignAlongWall(placed, { ...plan, items: plan.items.filter((i) => i.id !== item.id) }, mmPx);
    return a ? { ...placed, ...a } : placed;
  };

  // Brought near a wall, a new piece reaches for it from further away (600 mm) and lands flush.
  const dragging_ = dragEntry.current;
  const ghostEntry = placing?.entry ?? dragging_;
  const ghost: PlacedItem | null =
    ghostEntry && cursor && (placing || dragging_) ? withSnap({ id: "ghost", ...ghostEntry, x: cursor.x, y: cursor.y, rotation: placing?.rotation ?? 0 }, 600) : null;

  const hitItem = (p: Pt) => {
    // Topmost first; rugs last so pieces on them are easy to grab. Only the chosen room's pieces can be picked.
    const order = [...plan.items].filter((i) => inRoom(i) && !i.hidden).reverse().sort((a, b) => Number(a.model === "rug") - Number(b.model === "rug"));
    return order.find((i) => pointInRect(p, itemFootprint(i, effMmPx)));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = toImage(e);
    if (ghost) {
      if (!inRoom(ghost)) return; // pieces go in the room being furnished
      const item = { ...ghost, id: newId() };
      commit({ ...plan, items: [...plan.items, item] });
      setSelected(item.id);
      if (!e.shiftKey) setPlacing(null); // Shift-click keeps placing copies
      return;
    }
    const hit = e.button === 0 ? hitItem(p) : undefined;
    if (hit) {
      setSelected(hit.id);
      past.current.push(plan);
      future.current = [];
      drag.current = { kind: "move", id: hit.id, dx: p.x - hit.x, dy: p.y - hit.y };
      setDragging(true);
      return;
    }
    // A door, window or wall under the pointer is picked for editing.
    if (e.button === 0) {
      const tolPx = 8 * k;
      const op = plan.openings.find((o) => {
        const w = plan.walls.find((x) => x.id === o.wallId);
        if (!w) return false;
        const s = openingSpan(w, o, effMmPx);
        return projectOnSegment(p, s.start, s.end).distance < w.thicknessMm / effMmPx / 2 + tolPx;
      });
      const wall = op ? undefined : plan.walls.find((w) => projectOnSegment(p, w.a, w.b).distance < w.thicknessMm / effMmPx / 2 + tolPx / 2);
      if (op || wall) {
        setSelectedItem(null);
        // A wall remembers where it was clicked: a door or window added from it goes there.
        setStructure(op ? { kind: "opening", id: op.id } : { kind: "wall", id: wall!.id, t: projectOnSegment(p, wall!.a, wall!.b).t });
        return;
      }
    }
    // An empty click pans; the selected piece stays selected until another is picked (or Esc).
    drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, tx: view.tx, ty: view.ty };
  };

  /* -------------------------------------------- drag from the catalogue */
  const onDragOver = (e: React.DragEvent) => {
    if (!dragEntry.current) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setCursor(toImage(e));
  };
  const onDrop = (e: React.DragEvent) => {
    const entry = dragEntry.current;
    dragEntry.current = null;
    if (!entry) return;
    e.preventDefault();
    const p = toImage(e);
    const item = withSnap({ id: newId(), ...entry, x: p.x, y: p.y, rotation: placing?.entry.sku === entry.sku ? placing.rotation : 0 }, 600);
    commit({ ...plan, items: [...plan.items, item] });
    setSelected(item.id);
    setPlacing(null);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = toImage(e);
    setCursor(p);
    const d = drag.current;
    if (d?.kind === "pan") setView((v) => ({ ...v, tx: d.tx + e.clientX - d.sx, ty: d.ty + e.clientY - d.sy }));
    if (d?.kind === "move") {
      setPlan((cur) => ({
        ...cur,
        items: cur.items.map((i) => (i.id === d.id ? (e.altKey ? { ...i, x: p.x - d.dx, y: p.y - d.dy } : withSnap({ ...i, x: p.x - d.dx, y: p.y - d.dy }, 400)) : i)),
      }));
    }
  };

  const onPointerUp = () => {
    if (drag.current?.kind === "move") {
      bump((n) => n + 1);
      setDragging(false);
    }
    drag.current = null;
  };

  const rotateSelected = (deg: number) => {
    if (placing) return setPlacing({ ...placing, rotation: (placing.rotation + deg + 360) % 360 });
    if (!selectedItem) return;
    // R: a clockwise quarter turn that keeps the piece flush to a wall it backs onto.
    if (deg === 90) return updateItem(selectedItem.id, quarterTurn(selectedItem, plan, mmPx, snap));
    updateItem(selectedItem.id, { rotation: (((selectedItem.rotation + deg) % 360) + 360) % 360 });
  };
  const duplicate = () => {
    if (!selectedItem) return;
    const copy = { ...selectedItem, id: newId(), x: selectedItem.x + 300 / effMmPx, y: selectedItem.y + 300 / effMmPx };
    commit({ ...plan, items: [...plan.items, copy] });
    setSelected(copy.id);
  };
  const remove = useCallback(() => {
    if (!selected) return;
    commit({ ...plan, items: plan.items.filter((i) => i.id !== selected) });
    setSelected(null);
  }, [selected, plan, commit]);

  /* ---------------------------------------------------------- keyboard */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") return e.preventDefault(), e.shiftKey ? redo() : undo();
      if (mod && e.key.toLowerCase() === "y") return e.preventDefault(), redo();
      if (mod && e.key.toLowerCase() === "d") return e.preventDefault(), duplicate();
      if (e.key === "Escape") return setPlacing(null), setSelected(null), setStructure(null);
      if (e.key === "Delete" || e.key === "Backspace") return remove();
      if (e.key.toLowerCase() === "r") return rotateSelected(e.shiftKey ? -90 : 90);
      if (e.key === "[") return rotateSelected(-15);
      if (e.key === "]") return rotateSelected(15);
      if (selectedItem && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = (e.shiftKey ? 100 : 10) / effMmPx;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        updateItem(selectedItem.id, { x: selectedItem.x + dx, y: selectedItem.y + dy });
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  });

  /* ----------------------------------------------------------- render */
  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");
  // Every unit is available in every room; the room's usual categories come first.
  const suits = room ? [...roomCategories[room.type], ...(room.type === "kitchen" ? ["Kitchen wall units", "Kitchen appliances", "Kitchen props"] : []), ...(/dining/i.test(room.name) ? ["Dining"] : []), ...(/study/i.test(room.name) ? ["Study"] : [])] : null;
  const filtered = catalog.filter((c) => `${c.name} ${c.category} ${c.sku}`.toLowerCase().includes(query.trim().toLowerCase()));
  const roomItems = room ? plan.items.filter((i) => inRoom(i)) : plan.items;
  // In a room, rugs and planters are listed together as decor rather than under Living.
  const categoryOf = (c: CatalogEntry) => (suits && isDecor(c) && !suits.includes(c.category) ? "Decor" : c.category);
  const suggested = (cat: string) => !!suits?.includes(cat);
  const categories = [...new Set(filtered.map(categoryOf))].sort((a, b) => {
    const rank = (c: string) => (suits?.includes(c) ? suits.indexOf(c) : c === "Decor" ? 50 : 100);
    return rank(a) - rank(b);
  });
  const themeFor = (slug: string) => themes.find((t) => t.slug === slug);

  if (!mmPx)
    return (
      <div className="rounded-sm bg-white p-8 text-center ring-1 ring-ink/8">
        <p className="font-display text-2xl text-ink">Set the scale first</p>
        <p className="mt-2 text-sm text-ink-soft">Furniture is placed at real size, so this plan needs a scale. Open the Trace tab and use Set scale on a known dimension.</p>
      </div>
    );

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 lg:flex-row">
      {/* Catalogue */}
      <aside className="flex w-full shrink-0 flex-col rounded-sm bg-white ring-1 ring-ink/8 lg:min-h-0 lg:w-64">
        <div className="border-b border-ink/8 p-3">
          <label className="block text-xs font-semibold text-ink-soft">
            Room to furnish
            <select value={roomId} onChange={(e) => chooseRoom(e.target.value)} className="mt-1 mb-2 w-full rounded-sm border border-ink/15 px-2 py-1.5 text-sm font-semibold text-ink" data-testid="furnish-room">
              <option value="">Whole floor</option>
              {plan.rooms.map((r, i) => (
                <option key={r.id} value={r.id}>
                  {i + 1}. {r.name}
                </option>
              ))}
            </select>
          </label>
          {plan.rooms.length > 0 && (
            <div className="mb-2 flex gap-1" data-testid="room-nav">
              <button type="button" onClick={() => chooseRoom(plan.rooms[(roomIndex - 1 + plan.rooms.length) % plan.rooms.length].id)} className="flex-1 rounded-sm px-2 py-1 text-xs font-semibold text-ink-soft ring-1 ring-ink/15 hover:bg-linen" aria-label="Previous room">
                ← Room
              </button>
              <button type="button" onClick={() => chooseRoom(plan.rooms[(roomIndex + 1) % plan.rooms.length].id)} className="flex-1 rounded-sm px-2 py-1 text-xs font-semibold text-ink-soft ring-1 ring-ink/15 hover:bg-linen" aria-label="Next room" data-testid="room-next">
                Room →
              </button>
            </div>
          )}
          {room && (
            <button type="button" onClick={() => chooseRoom("")} className="mb-2 w-full rounded-sm px-2 py-1 text-xs font-semibold text-ink-soft ring-1 ring-ink/15 hover:bg-linen" data-testid="furnish-unselect">
              ✕ Unselect room (whole floor)
            </button>
          )}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search furniture"
            aria-label="Search furniture"
            className="w-full rounded-sm border border-ink/15 px-2.5 py-1.5 text-sm focus:border-olive focus:outline-none"
          />
        </div>
        <div className="max-h-64 overflow-y-auto p-2 lg:max-h-none lg:min-h-0 lg:flex-1" data-testid="catalog">
          {categories.map((cat) => (
            <div key={cat} className="mb-3">
              <p className="eyebrow px-2 pb-1 text-[0.62rem] text-bronze">
                {cat}
                {suggested(cat) && <span className="ml-1 normal-case tracking-normal text-olive">· suits {room?.name}</span>}
              </p>
              {filtered
                .filter((c) => categoryOf(c) === cat)
                .map((c) => (
                  <button
                    key={c.sku}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      dragEntry.current = c;
                      e.dataTransfer.effectAllowed = "copy";
                      e.dataTransfer.setData("text/plain", c.sku);
                    }}
                    onDragEnd={() => {
                      dragEntry.current = null;
                    }}
                    onClick={() => {
                      setPlacing({ entry: c, rotation: 0 });
                    }}
                    title="Click, then click on the plan, or drag it onto the plan"
                    data-testid="catalog-item"
                    aria-pressed={placing?.entry.sku === c.sku}
                    className={`block w-full rounded-sm px-2 py-1.5 text-left text-sm transition ${placing?.entry.sku === c.sku ? "bg-olive text-ivory" : "hover:bg-linen"}`}
                  >
                    {c.name}
                    <span className={`block text-xs ${placing?.entry.sku === c.sku ? "text-ivory/70" : "text-ink-soft"}`}>
                      {c.widthMm} × {c.depthMm} mm
                    </span>
                  </button>
                ))}
            </div>
          ))}
          {categories.length === 0 && <p className="p-3 text-sm text-ink-soft">Nothing matches that search.</p>}
        </div>
      </aside>

      {/* Canvas */}
      <div className="relative min-h-[60svh] flex-1 overflow-hidden rounded-sm bg-[#e9e5dc] ring-1 ring-ink/10 lg:min-h-0">
        <div className="absolute top-3 right-3 z-10 flex gap-1 rounded-sm bg-white/95 p-1 shadow-sm ring-1 ring-ink/10">
          <ToolbarButton onClick={undo} disabled={!past.current.length}>
            Undo
          </ToolbarButton>
          <ToolbarButton onClick={redo} disabled={!future.current.length}>
            Redo
          </ToolbarButton>
          <ToolbarButton onClick={reframe}>{room ? "Fit room" : "Fit"}</ToolbarButton>
        </div>
        <p className="pointer-events-none absolute bottom-3 left-3 z-10 max-w-lg rounded-sm bg-ink/75 px-3 py-2 text-xs text-ivory">
          {placing && ghost && !inRoom(ghost)
            ? `Move into ${room?.name} to place ${placing.entry.name}.`
            : placing
            ? `Click to place ${placing.entry.name}. R rotates 90° clockwise, [ ] rotate 15°, Shift-click places another, Esc cancels.`
            : "Drag a piece from the catalogue onto the plan, or click it then click the plan: near a wall it fits flush and lines up with its neighbours. Click and hold a piece to move it (Alt: freely). Arrows nudge, R rotates."}
        </p>
        <div
          ref={container}
          className={`absolute inset-0 touch-none ${placing ? "cursor-copy" : "cursor-default"}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => setCursor(null)}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDragLeave={() => setCursor(null)}
          data-testid="furnish-canvas"
        >
          <svg className="h-full w-full select-none" aria-label="Furniture layout">
            <g transform={`translate(${view.tx} ${view.ty}) scale(${view.z})`}>
              <rect width={imageWidth} height={imageHeight} fill="#fff" />
              {imageUrl && <image href={imageUrl} width={imageWidth} height={imageHeight} opacity={imageOpacity} preserveAspectRatio="none" />}
              <PlanLayers plan={plan} mmPx={mmPx} effMmPx={effMmPx} k={k} muted />

              {room && <polygon points={room.points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#ad7e36" strokeWidth={3 * k} />}
              {[...plan.items].sort((a, b) => Number(b.model === "rug") - Number(a.model === "rug")).map((item) => {
                const its = issuesByItem.get(item.id) ?? [];
                const bad = its.some((i) => i.severity === "error");
                const warn = !bad && its.length > 0;
                // Other rooms' pieces stay visible for context but faded.
                return (
                  <g key={item.id} opacity={item.hidden ? 0.18 : inRoom(item) ? 1 : 0.3}>
                    <ItemShape item={item} mmPx={mmPx} k={k} selected={item.id === selected} state={bad ? "error" : warn ? "warning" : "ok"} overhead={layerOf(item.model) === "wall"} />
                  </g>
                );
              })}
              {selectedItem && <ClearanceMark item={selectedItem} mmPx={mmPx} k={k} />}
              {structure?.kind === "wall" &&
                (() => {
                  const w = plan.walls.find((x) => x.id === structure.id);
                  return w ? <line x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke="#ad7e36" strokeOpacity={0.6} strokeWidth={Math.max(w.thicknessMm / effMmPx, 4 * k) + 4 * k} pointerEvents="none" /> : null;
                })()}
              {structure?.kind === "opening" &&
                (() => {
                  const o = plan.openings.find((x) => x.id === structure.id);
                  const w = o && plan.walls.find((x) => x.id === o.wallId);
                  if (!o || !w) return null;
                  const sp = openingSpan(w, o, effMmPx);
                  return <line x1={sp.start.x} y1={sp.start.y} x2={sp.end.x} y2={sp.end.y} stroke="#ad7e36" strokeWidth={Math.max(w.thicknessMm / effMmPx, 4 * k) + 6 * k} strokeOpacity={0.55} pointerEvents="none" />;
                })()}
              {ghost && (
                <>
                  <ItemShape item={ghost} mmPx={mmPx} k={k} ghost />
                  <ClearanceMark item={ghost} mmPx={mmPx} k={k} />
                </>
              )}
            </g>
          </svg>
        </div>
      </div>

      {/* Inspector */}
      <aside className="w-full shrink-0 space-y-4 overflow-y-auto text-sm lg:w-72">
        <SaveStatus save={save} onSave={save.saveNow} />

        {room && (
          <section className="rounded-sm bg-white p-4 ring-1 ring-olive/30" data-testid="room-panel">
            <p className="text-xs font-semibold tracking-wide text-bronze uppercase">
              Room {roomIndex + 1} of {plan.rooms.length}
            </p>
            <h2 className="mt-1 text-base font-semibold text-ink">{room.name}</h2>
            <p className="text-xs text-ink-soft">
              {roomItems.length} piece{roomItems.length === 1 ? "" : "s"} ·{" "}
              {issues.filter((i) => i.severity === "error").length ? `${issues.filter((i) => i.severity === "error").length} problems to fix` : "fits"}
            </p>
            {roomItems.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-xs">
                {roomItems.map((i) => (
                  <li key={i.id} className="flex items-center gap-1">
                    <button type="button" onClick={() => setSelected(i.id)} className={`min-w-0 flex-1 truncate text-left hover:text-olive ${i.id === selected ? "font-semibold text-olive" : i.hidden ? "text-ink-soft line-through" : "text-ink"}`}>
                      {i.name}
                    </button>
                    <button type="button" onClick={() => updateItem(i.id, { hidden: !i.hidden })} className="shrink-0 px-1 text-[11px] text-ink-soft hover:text-olive" title={i.hidden ? "Show" : "Hide"} data-testid="item-hide-toggle">
                      {i.hidden ? "Show" : "Hide"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={saveAndNext} disabled={save.state === "saving"} className="rounded-sm bg-olive px-3 py-2 text-xs font-semibold text-ivory hover:bg-olive-deep disabled:opacity-60" data-testid="save-next-room">
                {nextRoom ? `Save and next: ${nextRoom.name} →` : "Save and finish"}
              </button>
              <button type="button" onClick={() => chooseRoom("")} className="rounded-sm px-3 py-2 text-xs font-semibold text-ink-soft ring-1 ring-ink/15 hover:bg-linen">
                Whole floor
              </button>
            </div>
          </section>
        )}

        {structure?.kind === "opening" &&
          (() => {
            const o = plan.openings.find((x) => x.id === structure.id);
            if (!o) return null;
            return (
              <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8" data-testid="furnish-opening-panel">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-semibold text-ink capitalize">{o.kind === "opening" ? "Open passage" : o.kind}</h2>
                  <button type="button" onClick={() => setStructure(null)} className="text-xs font-semibold text-ink-soft hover:underline">
                    ✕ Close
                  </button>
                </div>
                <OpeningFields opening={o} wall={plan.walls.find((w) => w.id === o.wallId)} mmPx={mmPx} onChange={(patch: Partial<Opening>) => commit({ ...plan, openings: plan.openings.map((x) => (x.id === o.id ? { ...x, ...patch } : x)) })} />
                <button type="button" onClick={() => (commit({ ...plan, openings: plan.openings.filter((x) => x.id !== o.id) }), setStructure(null))} className="mt-3 text-xs font-semibold text-[#8a2a1c] hover:underline">
                  Delete {o.kind}
                </button>
              </section>
            );
          })()}
        {structure?.kind === "wall" &&
          (() => {
            const w = plan.walls.find((x) => x.id === structure.id);
            if (!w) return null;
            const len = dist(w.a, w.b);
            /** Lengthens or shortens the wall from its first end; whatever is joined to its far end moves with it. */
            const setLength = (mm: number) => {
              const k2 = mm / mmPx / (len || 1) - 1;
              const dx = (w.b.x - w.a.x) * k2;
              const dy = (w.b.y - w.a.y) * k2;
              const at = (q: Pt) => dist(q, w.b) < 0.5;
              commit({
                ...plan,
                walls: plan.walls.map((x) => ({ ...x, a: at(x.a) ? { x: x.a.x + dx, y: x.a.y + dy } : x.a, b: at(x.b) ? { x: x.b.x + dx, y: x.b.y + dy } : x.b })),
                rooms: plan.rooms.map((r) => ({ ...r, points: r.points.map((q) => (at(q) ? { x: q.x + dx, y: q.y + dy } : q)) })),
              });
            };
            return (
              <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8" data-testid="furnish-wall-panel">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-semibold text-ink">Wall</h2>
                  <button type="button" onClick={() => setStructure(null)} className="text-xs font-semibold text-ink-soft hover:underline">
                    ✕ Close
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <DimField label="Length" value={len * mmPx} min={100} max={50000} onChange={setLength} />
                  <DimField label="Thickness" value={w.thicknessMm} min={50} max={1000} onChange={(v) => commit({ ...plan, walls: plan.walls.map((x) => (x.id === w.id ? { ...x, thicknessMm: v } : x)) })} />
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(["door", "window"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        const widthMm = kind === "door" ? 900 : 1200;
                        const o: Opening = { id: newId(), wallId: w.id, kind, t: clampOpeningT(w, widthMm, structure.t ?? 0.5, effMmPx), widthMm, hinge: "start", swing: 1 };
                        commit({ ...plan, openings: [...plan.openings, o] });
                        setStructure({ kind: "opening", id: o.id });
                      }}
                      className="rounded-sm px-2.5 py-1 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen"
                    >
                      + Add {kind}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-ink-soft">To move or redraw walls, use the Trace tab: the furniture stays where it is.</p>
              </section>
            );
          })()}
        {selectedItem && (
          <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8" data-testid="item-panel">
            <h2 className="font-semibold text-ink">{selectedItem.name}</h2>
            <p className="text-xs text-ink-soft">
              {selectedItem.widthMm} × {selectedItem.depthMm} × {selectedItem.heightMm} mm · {selectedItem.sku}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[
                ["↺ 90°", -90],
                ["↻ 90°", 90],
                ["↺ 15°", -15],
                ["↻ 15°", 15],
              ].map(([label, deg]) => (
                <button key={label} type="button" onClick={() => rotateSelected(deg as number)} className="rounded-sm px-2 py-1 text-xs font-semibold ring-1 ring-ink/15 hover:bg-linen">
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-soft">Rotation {Math.round(selectedItem.rotation)}°</p>
            <div className="mt-3 grid grid-cols-3 gap-2" data-testid="item-dims">
              {(
                [
                  ["Width", "widthMm", 100, 8000],
                  ["Depth", "depthMm", 100, 8000],
                  ["Height", "heightMm", 5, 4000],
                ] as const
              ).map(([label, key, min, max]) => (
                <DimField key={key} label={label} value={selectedItem[key]} min={min} max={max} onChange={(v) => updateItem(selectedItem.id, withSnap({ ...selectedItem, [key]: v }))} />
              ))}
            </div>
            {(layerOf(selectedItem.model) !== "standing" || selectedItem.elevationMm !== undefined) && (
              <div className="mt-2 w-1/2">
                <DimField label="Height above floor" value={selectedItem.elevationMm ?? defaultElevationMm(selectedItem.model)} min={0} max={3500} onChange={(v) => updateItem(selectedItem.id, { elevationMm: v })} />
              </div>
            )}
            {SHUTTERED.has(selectedItem.model) || TOPPED.has(selectedItem.model) ? (
              <MaterialLibrary
                key={selectedItem.id}
                slots={[
                  ...(SHUTTERED.has(selectedItem.model)
                    ? [
                        { id: "finish", label: "Shutters", groups: ["laminate", "veneer", "paint"] },
                        { id: "finish2", label: "Carcass / second shade", groups: ["laminate", "veneer", "paint"] },
                      ]
                    : []),
                  ...(TOPPED.has(selectedItem.model) ? [{ id: "top", label: "Top", groups: ["stone", "laminate", "veneer"] }] : []),
                ]}
                values={{ finish: selectedItem.finish, finish2: selectedItem.finish2, top: selectedItem.top }}
                onPick={(slot, id) => updateItem(selectedItem.id, { [slot]: id })}
                onApplyToRoom={() => {
                  const kitchenish = (m: string) => m.startsWith("kitchen") || m === "oven-tall" || m === "chimney";
                  const same = (m: string) => m === selectedItem.model || (kitchenish(m) && kitchenish(selectedItem.model));
                  commit({
                    ...plan,
                    items: plan.items.map((i) =>
                      i.id !== selectedItem.id && inRoom(i) && same(i.model)
                        ? { ...i, finish: SHUTTERED.has(i.model) ? selectedItem.finish : i.finish, finish2: SHUTTERED.has(i.model) ? selectedItem.finish2 : i.finish2, top: TOPPED.has(i.model) ? selectedItem.top : i.top }
                        : i,
                    ),
                  });
                }}
              />
            ) : null}
            <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold">
              <button
                type="button"
                className="text-olive hover:underline"
                onClick={() => {
                  const s = snapToWall(selectedItem, plan, mmPx, 2000);
                  if (s) updateItem(selectedItem.id, s);
                }}
              >
                Snap to nearest wall
              </button>
              <button
                type="button"
                className="text-olive hover:underline"
                onClick={() => {
                  const a = alignAlongWall(selectedItem, plan, mmPx, 400);
                  if (a) updateItem(selectedItem.id, a);
                }}
                data-testid="item-align"
              >
                Line up with neighbours
              </button>
              <button type="button" className="text-olive hover:underline" onClick={duplicate}>
                Duplicate
              </button>
              <button type="button" className="text-olive hover:underline" onClick={() => updateItem(selectedItem.id, { hidden: !selectedItem.hidden })} data-testid="item-hide">
                {selectedItem.hidden ? "Show" : "Hide"}
              </button>
              <button type="button" className="text-[#8a2a1c] hover:underline" onClick={remove}>
                Remove
              </button>
            </div>
            {(issuesByItem.get(selectedItem.id) ?? []).map((i, n) => (
              <p key={n} className={`mt-2 rounded-sm px-2 py-1.5 text-xs ${i.severity === "error" ? "bg-[#8a2a1c]/10 text-[#8a2a1c]" : "bg-bronze/15 text-bronze-deep"}`}>
                {i.message}
              </p>
            ))}
          </section>
        )}

        <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8" data-testid="fit-summary">
          <h2 className="font-semibold text-ink">Fit check</h2>
          {roomItems.length === 0 ? (
            <p className="mt-2 text-ink-soft">Place furniture to check it fits.</p>
          ) : errors.length + warnings.length === 0 ? (
            <p className="mt-2 text-olive">All {roomItems.length} pieces fit, with clear space to use them.</p>
          ) : (
            <>
              <p className="mt-2 text-ink-soft">
                <span className="font-semibold text-[#8a2a1c]">{errors.length} problems</span> · <span className="font-semibold text-bronze-deep">{warnings.length} warnings</span>
              </p>
              <ul className="mt-2 space-y-1">
                {[...errors, ...warnings].slice(0, 12).map((i, n) => (
                  <li key={n}>
                    <button type="button" onClick={() => setSelected(i.itemId)} className="w-full text-left text-xs hover:text-olive">
                      <span className={i.severity === "error" ? "text-[#8a2a1c]" : "text-bronze-deep"}>●</span> {plan.items.find((x) => x.id === i.itemId)?.name}: {i.message}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
          <h2 className="font-semibold text-ink">Design</h2>
          <label className="mt-3 block text-xs font-semibold text-ink-soft">
            Theme for this floor
            <select
              value={plan.design.theme}
              onChange={(e) => commit({ ...plan, design: { ...plan.design, theme: e.target.value } })}
              className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1.5 text-sm"
              data-testid="theme-select"
            >
              {themes.map((t) => (
                <option key={t.slug} value={t.slug}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-2 flex h-3 overflow-hidden rounded-sm">
            {(themeFor(plan.design.theme)?.swatch ?? []).map((c) => (
              <span key={c} className="flex-1" style={{ background: c }} />
            ))}
          </div>
          <label className="mt-3 block text-xs font-semibold text-ink-soft">
            Ceiling height (mm)
            <input
              type="number"
              min={2400}
              max={6000}
              step={50}
              defaultValue={plan.design.ceilingMm}
              onBlur={(e) => {
                const v = Math.round(Number(e.target.value));
                if (v >= 2400 && v <= 6000 && v !== plan.design.ceilingMm) commit({ ...plan, design: { ...plan.design, ceilingMm: v } });
              }}
              className="mt-1 w-full rounded-sm border border-ink/15 px-2.5 py-1.5 text-sm"
            />
          </label>
          {plan.rooms.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-xs font-semibold text-olive">Different theme for a room</summary>
              <div className="mt-2 space-y-2">
                {plan.rooms.map((r) => (
                  <label key={r.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate">{r.name}</span>
                    <select
                      value={plan.design.roomThemes[r.id] ?? ""}
                      onChange={(e) => {
                        const roomThemes = { ...plan.design.roomThemes };
                        if (e.target.value) roomThemes[r.id] = e.target.value;
                        else delete roomThemes[r.id];
                        commit({ ...plan, design: { ...plan.design, roomThemes } });
                      }}
                      className="w-36 rounded-sm border border-ink/15 px-1.5 py-1"
                    >
                      <option value="">Same as floor</option>
                      {themes.map((t) => (
                        <option key={t.slug} value={t.slug}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </details>
          )}
        </section>

        <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8">
          <label className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
            <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} className="accent-[#434b1e]" />
            Snap pieces to walls
          </label>
          <label className="mt-3 block text-xs font-semibold text-ink-soft">
            Plan image visibility
            <input type="range" min={0} max={1} step={0.05} value={imageOpacity} onChange={(e) => setImageOpacity(Number(e.target.value))} className="mt-2 w-full accent-[#434b1e]" />
          </label>
          <p className="mt-3 text-xs text-ink-soft">{plan.items.length} pieces placed</p>
        </section>
      </aside>
    </div>
  );
}

function pointInRect(p: Pt, poly: Pt[]) {
  // Convex polygon: point is inside if it's on the same side of every edge.
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (c !== 0) {
      if (sign === 0) sign = Math.sign(c);
      else if (Math.sign(c) !== sign) return false;
    }
  }
  return true;
}

function DimField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState(String(Math.round(value)));
  useEffect(() => setDraft(String(Math.round(value))), [value]);
  const apply = () => {
    const v = Math.round(Number(draft));
    if (Number.isFinite(v) && v >= min && v <= max && v !== Math.round(value)) onChange(v);
    else setDraft(String(Math.round(value)));
  };
  return (
    <label className="block text-[11px] font-semibold text-ink-soft">
      {label} (mm)
      <input type="number" min={min} max={max} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={apply} onKeyDown={(e) => e.key === "Enter" && apply()} className="mt-0.5 w-full rounded-sm border border-ink/15 px-1.5 py-1 text-xs" />
    </label>
  );
}

function ToolbarButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...props} className="rounded-sm px-2.5 py-1.5 text-xs font-semibold text-ink-soft hover:bg-linen disabled:opacity-40">
      {children}
    </button>
  );
}

function ItemShape({ item, mmPx, k, selected, state = "ok", ghost, overhead }: { item: PlacedItem; mmPx: number; k: number; selected?: boolean; state?: "ok" | "warning" | "error"; ghost?: boolean; overhead?: boolean }) {
  const poly = itemFootprint(item, mmPx);
  const pts = poly.map((p) => `${p.x},${p.y}`).join(" ");
  // A short bar along the front edge shows which way the piece faces.
  const f1 = poly[3];
  const f2 = poly[2];
  const inset = 0.18;
  const front = [
    { x: f1.x + (f2.x - f1.x) * inset, y: f1.y + (f2.y - f1.y) * inset },
    { x: f2.x - (f2.x - f1.x) * inset, y: f2.y - (f2.y - f1.y) * inset },
  ];
  const stroke = ghost ? "#ad7e36" : state === "error" ? "#b3261e" : state === "warning" ? "#c8902e" : selected ? "#ad7e36" : "#4b4e3c";
  const c = centroid(poly);
  const sizePx = Math.min(item.widthMm, item.depthMm) / mmPx;
  return (
    <g opacity={ghost ? 0.75 : 1} data-item={item.id}>
      <polygon
        points={pts}
        fill={modelColour[item.model] ?? "#e6dccb"}
        fillOpacity={item.model === "rug" ? 0.55 : overhead ? 0.35 : 0.92}
        stroke={stroke}
        strokeWidth={(selected || state !== "ok" ? 2.5 : 1.2) * k}
        // Wall units are drawn dashed, as on a kitchen drawing: they hang above the base units.
        strokeDasharray={ghost || overhead ? `${5 * k} ${3 * k}` : undefined}
      />
      {item.model !== "rug" && <line x1={front[0].x} y1={front[0].y} x2={front[1].x} y2={front[1].y} stroke={stroke} strokeWidth={2.5 * k} strokeLinecap="round" />}
      {sizePx > 34 * k && (
        <text x={c.x} y={c.y} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(11 * k, sizePx / 5)} fill="#1f2210" style={{ pointerEvents: "none" }}>
          {item.name}
        </text>
      )}
    </g>
  );
}

function ClearanceMark({ item, mmPx, k }: { item: PlacedItem; mmPx: number; k: number }) {
  const zone = clearanceZone(item, mmPx);
  if (!zone) return null;
  return <polygon points={zone.map((p) => `${p.x},${p.y}`).join(" ")} fill="#ad7e36" fillOpacity={0.08} stroke="#ad7e36" strokeWidth={1.2 * k} strokeDasharray={`${4 * k} ${3 * k}`} />;
}
