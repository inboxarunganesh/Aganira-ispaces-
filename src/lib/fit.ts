/**
 * Furniture fit checks. Works in plan pixels, converting millimetre rules with
 * the plan's calibration. Pieces are oriented rectangles; walls, door swings,
 * doorways and windows become polygons; overlaps use the separating-axis test.
 */
import { dist, openingSpan, pointInPolygon, type PlacedItem, type PlanData, type Pt, type Wall } from "./plan";

export type FitIssue = {
  itemId: string;
  severity: "error" | "warning";
  code: "outside" | "wall" | "overlap" | "door-swing" | "doorway" | "clearance" | "window";
  message: string;
  relatedId?: string;
};

/** Pieces that sit on the floor under others and never collide. */
const FLOOR_LAYER = new Set(["rug"]);
/** Pieces hung on the wall or standing on a worktop: they share floor space with the units below. */
const WALL_LAYER = new Set(["kitchen-wall", "chimney", "open-shelf"]);
const COUNTER_LAYER = new Set(["microwave", "kitchen-props"]);
/** Which height band a piece occupies; only pieces in the same band can collide. */
export const layerOf = (model: string) => (FLOOR_LAYER.has(model) ? "floor" : WALL_LAYER.has(model) ? "wall" : COUNTER_LAYER.has(model) ? "counter" : "standing");
/** Pairs that are meant to overlap (a chair tucked under a table). */
const TUCK: Record<string, Set<string>> = { chair: new Set(["dining-table", "desk"]) };
/** Low or easily moved pieces that don't block someone's clear space. */
const NOT_OBSTACLES = new Set(["rug", "coffee-table", "side-table", "bedside", "chair", "plant"]);

const rad = (deg: number) => (deg * Math.PI) / 180;

/** World position of a point given in the item's local frame (x across the width, y toward the front). */
export function itemToWorld(item: Pick<PlacedItem, "x" | "y" | "rotation">, lx: number, ly: number): Pt {
  const c = Math.cos(rad(item.rotation));
  const s = Math.sin(rad(item.rotation));
  return { x: item.x + lx * c - ly * s, y: item.y + lx * s + ly * c };
}

/** Corners of a local rectangle [x0,x1]×[y0,y1] (px) around the item. */
const localRect = (item: PlacedItem, x0: number, x1: number, y0: number, y1: number): Pt[] => [
  itemToWorld(item, x0, y0),
  itemToWorld(item, x1, y0),
  itemToWorld(item, x1, y1),
  itemToWorld(item, x0, y1),
];

export function itemFootprint(item: PlacedItem, mmPx: number, insetMm = 0): Pt[] {
  const hw = Math.max(1, item.widthMm / 2 - insetMm) / mmPx;
  const hd = Math.max(1, item.depthMm / 2 - insetMm) / mmPx;
  return localRect(item, -hw, hw, -hd, hd);
}

/** Space needed to use the piece: in front, or behind for chairs (pulled back from a table). */
export function clearanceZone(item: PlacedItem, mmPx: number): Pt[] | null {
  if (!item.clearanceMm) return null;
  const hw = (item.widthMm / 2 - 10) / mmPx;
  const hd = item.depthMm / 2 / mmPx;
  const c = item.clearanceMm / mmPx;
  return item.model === "chair" ? localRect(item, -hw, hw, -hd - c, -hd - 1 / mmPx) : localRect(item, -hw, hw, hd + 1 / mmPx, hd + c);
}

export function wallPolygon(w: Wall, mmPx: number): Pt[] {
  const len = dist(w.a, w.b) || 1;
  const nx = (-(w.b.y - w.a.y) / len) * (w.thicknessMm / 2 / mmPx);
  const ny = ((w.b.x - w.a.x) / len) * (w.thicknessMm / 2 / mmPx);
  return [
    { x: w.a.x + nx, y: w.a.y + ny },
    { x: w.b.x + nx, y: w.b.y + ny },
    { x: w.b.x - nx, y: w.b.y - ny },
    { x: w.a.x - nx, y: w.a.y - ny },
  ];
}

/** Separating-axis overlap test for two convex polygons. */
export function polygonsOverlap(a: Pt[], b: Pt[]) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const ax = -(q.y - p.y);
      const ay = q.x - p.x;
      let minA = Infinity;
      let maxA = -Infinity;
      let minB = Infinity;
      let maxB = -Infinity;
      for (const v of a) {
        const d = v.x * ax + v.y * ay;
        minA = Math.min(minA, d);
        maxA = Math.max(maxA, d);
      }
      for (const v of b) {
        const d = v.x * ax + v.y * ay;
        minB = Math.min(minB, d);
        maxB = Math.max(maxB, d);
      }
      if (maxA <= minB || maxB <= minA) return false;
    }
  }
  return true;
}

type Zone = { poly: Pt[]; id: string };

function openingZones(plan: PlanData, mmPx: number) {
  const swings: Zone[] = [];
  const doorways: Zone[] = [];
  const windows: Zone[] = [];
  const walls = new Map(plan.walls.map((w) => [w.id, w]));
  for (const o of plan.openings) {
    const w = walls.get(o.wallId);
    if (!w) continue;
    const s = openingSpan(w, o, mmPx);
    const half = w.thicknessMm / 2 / mmPx;
    const out = (pts: Pt[], n: number) => pts.map((p) => ({ x: p.x + s.normal.x * n, y: p.y + s.normal.y * n }));
    if (o.kind === "window") {
      const reach = half + 250 / mmPx;
      windows.push({ id: o.id, poly: [...out([s.start, s.end], reach), ...out([s.end, s.start], -reach)] });
      continue;
    }
    // The doorway itself plus a 600 mm landing on each side must stay clear.
    const landing = half + 600 / mmPx;
    doorways.push({ id: o.id, poly: [...out([s.start, s.end], landing), ...out([s.end, s.start], -landing)] });
    if (o.kind === "door") {
      const reach = half + s.widthPx;
      const side = o.swing;
      swings.push({ id: o.id, poly: [...out([s.start, s.end], side * half), ...out([s.end, s.start], side * reach)] });
    }
  }
  return { swings, doorways, windows };
}

const mm = (v: number) => `${Math.round(v)} mm`;

/** Checks every placed piece against rooms, walls, other pieces, doors and windows. */
export function checkFit(plan: PlanData, mmPx: number | null): FitIssue[] {
  if (!mmPx) return [];
  const issues: FitIssue[] = [];
  const { swings, doorways, windows } = openingZones(plan, mmPx);
  const wallPolys = plan.walls.map((w) => ({ id: w.id, poly: wallPolygon(w, mmPx) }));
  // Hidden pieces are set aside: they are neither checked nor in the way.
  const items = plan.items.filter((i) => !i.hidden);
  const foot = new Map(items.map((i) => [i.id, itemFootprint(i, mmPx, 10)]));

  for (const item of items) {
    const f = foot.get(item.id)!;
    const onFloor = FLOOR_LAYER.has(item.model);
    const raised = layerOf(item.model) === "wall" || layerOf(item.model) === "counter";

    // Inside a traced room (corners pulled in a little so pieces can sit against walls).
    if (plan.rooms.length) {
      const inner = itemFootprint(item, mmPx, 40);
      if (!inner.every((c) => plan.rooms.some((r) => pointInPolygon(c, r.points))))
        issues.push({ itemId: item.id, severity: "error", code: "outside", message: "Sits outside the traced rooms" });
    }

    if (!onFloor && !raised) {
      const wall = wallPolys.find((w) => polygonsOverlap(f, w.poly));
      if (wall) issues.push({ itemId: item.id, severity: "error", code: "wall", message: "Overlaps a wall", relatedId: wall.id });

      const swing = swings.find((z) => polygonsOverlap(f, z.poly));
      if (swing) issues.push({ itemId: item.id, severity: "error", code: "door-swing", message: "Blocks a door from opening", relatedId: swing.id });
      else {
        const doorway = doorways.find((z) => polygonsOverlap(f, z.poly));
        if (doorway) issues.push({ itemId: item.id, severity: "error", code: "doorway", message: "Blocks a doorway", relatedId: doorway.id });
      }

      if (item.heightMm > 1000 && item.model !== "plant") {
        const win = windows.find((z) => polygonsOverlap(f, z.poly));
        if (win) issues.push({ itemId: item.id, severity: "warning", code: "window", message: "Tall piece in front of a window", relatedId: win.id });
      }
    }

    const zone = raised ? null : clearanceZone(item, mmPx);
    if (zone) {
      const blockedByWall = wallPolys.some((w) => polygonsOverlap(zone, w.poly));
      const blocker = items.find(
        (o) => o.id !== item.id && layerOf(o.model) === "standing" && !NOT_OBSTACLES.has(o.model) && !TUCK[item.model]?.has(o.model) && polygonsOverlap(zone, foot.get(o.id)!),
      );
      if (blockedByWall || blocker)
        issues.push({
          itemId: item.id,
          severity: "warning",
          code: "clearance",
          message: `Needs ${mm(item.clearanceMm)} clear ${item.model === "chair" ? "behind it" : "in front"}${blocker ? ` (blocked by ${blocker.name})` : ""}`,
          relatedId: blocker?.id,
        });
    }
  }

  // Pairwise overlaps between pieces.
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    if (FLOOR_LAYER.has(a.model)) continue;
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      if (FLOOR_LAYER.has(b.model) || layerOf(a.model) !== layerOf(b.model) || TUCK[a.model]?.has(b.model) || TUCK[b.model]?.has(a.model)) continue;
      if (polygonsOverlap(foot.get(a.id)!, foot.get(b.id)!)) {
        issues.push({ itemId: a.id, severity: "error", code: "overlap", message: `Overlaps ${b.name}`, relatedId: b.id });
        issues.push({ itemId: b.id, severity: "error", code: "overlap", message: `Overlaps ${a.name}`, relatedId: a.id });
      }
    }
  }
  return issues;
}

/**
 * Pulls a piece back against the nearest wall when its back edge is within `snapMm`,
 * turning it to face into the room. Returns the adjusted position, or null if no wall is near.
 */
export function snapToWall(item: PlacedItem, plan: PlanData, mmPx: number, snapMm = 250): Pick<PlacedItem, "x" | "y" | "rotation"> | null {
  let best: { x: number; y: number; rotation: number; d: number } | null = null;
  const halfDepth = item.depthMm / 2 / mmPx;
  for (const w of plan.walls) {
    const len = dist(w.a, w.b);
    if (len === 0) continue;
    const ux = (w.b.x - w.a.x) / len;
    const uy = (w.b.y - w.a.y) / len;
    const t = ((item.x - w.a.x) * ux + (item.y - w.a.y) * uy) / len;
    if (t < 0 || t > 1) continue;
    const foot = { x: w.a.x + ux * t * len, y: w.a.y + uy * t * len };
    const side = Math.sign((item.x - foot.x) * -uy + (item.y - foot.y) * ux) || 1;
    const nx = -uy * side;
    const ny = ux * side;
    const centreDist = dist(item, foot);
    const gap = centreDist - w.thicknessMm / 2 / mmPx - halfDepth;
    // Snap when close to the wall face, or when pushed into the wall (pull it back out flush).
    if (gap * mmPx > snapMm || centreDist * mmPx < 1) continue;
    const target = { x: foot.x + nx * (w.thicknessMm / 2 / mmPx + halfDepth), y: foot.y + ny * (w.thicknessMm / 2 / mmPx + halfDepth) };
    // Front (+y local) should point away from the wall, i.e. along the normal.
    const rotation = (Math.atan2(-nx, ny) * 180) / Math.PI;
    const score = Math.max(0, gap);
    if (!best || score < best.d) best = { ...target, rotation, d: score };
  }
  return best ? { x: best.x, y: best.y, rotation: Math.round(best.rotation * 100) / 100 } : null;
}

/**
 * Turns a piece a quarter turn clockwise (12 → 3 → 6 → 9 o'clock) and, if its back
 * then sits against a wall, slides it flush to that wall. The turn is never undone
 * by the snap.
 */
export function quarterTurn(item: PlacedItem, plan: PlanData, mmPx: number | null, snap = true): PlacedItem {
  const turned = { ...item, rotation: (((Math.round(item.rotation / 90) * 90 + 90) % 360) + 360) % 360 };
  if (!snap || !mmPx || item.model === "rug" || item.model === "chair") return turned;
  const s = snapToWall(turned, plan, mmPx);
  return s && ((s.rotation % 360) + 360) % 360 === turned.rotation ? { ...turned, x: s.x, y: s.y } : turned;
}

/**
 * Lines a piece up with its neighbours along the wall it stands against: if its side is within
 * `tolMm` of another piece in the same height band facing the same way, or of a wall face at a
 * corner, it slides along its width so the two meet exactly (kitchen runs, wardrobes side by side).
 */
export function alignAlongWall(item: PlacedItem, plan: PlanData, mmPx: number, tolMm = 150): Pick<PlacedItem, "x" | "y"> | null {
  const tol = tolMm / mmPx;
  const r = rad(item.rotation);
  const ux = Math.cos(r);
  const uy = Math.sin(r);
  const half = item.widthMm / 2 / mmPx;
  const along = (p: Pt) => (p.x - item.x) * ux + (p.y - item.y) * uy;
  const across = (p: Pt) => -(p.x - item.x) * uy + (p.y - item.y) * ux;
  let best: number | null = null;
  const consider = (shift: number) => {
    if (Math.abs(shift) <= tol && (best === null || Math.abs(shift) < Math.abs(best))) best = shift;
  };
  for (const o of plan.items) {
    if (o.id === item.id || o.hidden || layerOf(o.model) !== layerOf(item.model)) continue;
    const dRot = ((((o.rotation - item.rotation) % 360) + 540) % 360) - 180;
    if (Math.abs(dRot) > 1) continue;
    // Same run: backs on the same line (within 30 mm).
    const backItem = -item.depthMm / 2 / mmPx;
    const backO = across(o) - o.depthMm / 2 / mmPx;
    if (Math.abs(backItem - backO) * mmPx > 30) continue;
    const oc = along(o);
    const oh = o.widthMm / 2 / mmPx;
    consider(oc - oh - half); // our right side meets their left
    consider(oc + oh + half); // our left side meets their right
  }
  // Corner: a wall face running across our width near either side.
  for (const w of plan.walls) {
    const a = along(w.a);
    const b = along(w.b);
    const ca = across(w.a);
    const cb = across(w.b);
    if (Math.abs(a - b) > 1) continue; // only walls square to our width
    if (Math.max(ca, cb) < -item.depthMm / 2 / mmPx || Math.min(ca, cb) > item.depthMm / 2 / mmPx) continue;
    const face = w.thicknessMm / 2 / mmPx;
    consider(a - face - half);
    consider(a + face + half);
  }
  if (best === null || Math.abs(best) < 0.01) return null;
  return { x: item.x + ux * best, y: item.y + uy * best };
}
