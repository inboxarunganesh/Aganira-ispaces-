/**
 * Floor-plan data model and geometry, shared by the tracing editor and the server.
 *
 * Coordinates are in plan-image pixels (origin top-left, y down). Real-world sizes
 * come from the calibration (millimetres per pixel); wall thickness and opening
 * widths are stored in millimetres so they survive re-calibration.
 */
import { z } from "zod";
import { roomDesignSchema } from "./finishes";

export type Pt = { x: number; y: number };

export const roomTypes = ["living", "bedroom", "kitchen", "dining", "bathroom", "pooja", "study", "utility", "balcony", "foyer", "store", "parking", "staircase", "other"] as const;
export type RoomType = (typeof roomTypes)[number];

export const openingKinds = ["door", "window", "opening"] as const;

/** Simple parametric 3D shapes used to draw catalogue furniture. */
export const furnitureModels = [
  "sofa",
  "sofa-l",
  "armchair",
  "coffee-table",
  "side-table",
  "tv-unit",
  "dining-table",
  "chair",
  "bed",
  "bedside",
  "wardrobe",
  "dresser",
  "desk",
  "bookshelf",
  "kitchen-base",
  "kitchen-tall",
  "fridge",
  "pooja",
  "swing",
  "shoe-rack",
  "vanity",
  "plant",
  "rug",
  // Kitchen units, appliances and props
  "kitchen-corner",
  "kitchen-sink",
  "kitchen-hob",
  "kitchen-wall",
  "chimney",
  "oven-tall",
  "dishwasher",
  "washing-machine",
  "microwave",
  "kitchen-props",
  "open-shelf",
] as const;
export type FurnitureModel = (typeof furnitureModels)[number];
export type OpeningKind = (typeof openingKinds)[number];

const point = z.object({ x: z.number().finite(), y: z.number().finite() });
const id = z.string().min(1).max(40);

export const planDataSchema = z.object({
  version: z.literal(1),
  calibration: z
    .object({
      a: point,
      b: point,
      lengthMm: z.number().positive().max(1_000_000),
      /** "auto" when the scale was worked out from room sizes written on the plan. */
      source: z.enum(["manual", "auto"]).optional(),
    })
    .nullable(),
  walls: z.array(z.object({ id, a: point, b: point, thicknessMm: z.number().min(50).max(1000) })).max(2000),
  openings: z
    .array(
      z.object({
        id,
        wallId: id,
        /** Position of the opening's centre along the wall, 0..1 from wall.a. */
        t: z.number().min(0).max(1),
        widthMm: z.number().min(300).max(6000),
        kind: z.enum(openingKinds),
        /** Which side the door leaf hinges on, looking from wall.a to wall.b. */
        hinge: z.enum(["start", "end"]).default("start"),
        /** Door swings to the left (-1) or right (1) of the wall direction. */
        swing: z.union([z.literal(-1), z.literal(1)]).default(1),
        /** Height of the opening (door or passage), or of the window's glass, mm. */
        heightMm: z.number().min(300).max(4000).optional(),
        /** Window sill height above the floor, mm. */
        sillMm: z.number().min(0).max(3000).optional(),
        /** Show the door standing open in 3D. */
        open: z.boolean().optional(),
      }),
    )
    .max(2000),
  rooms: z
    .array(
      z.object({
        id,
        name: z.string().trim().min(1).max(60),
        type: z.enum(roomTypes),
        points: z.array(point).min(3).max(200),
        /** The size written on the drawing, e.g. 12'0" × 11'0", when it was read from the plan. */
        written: z.string().max(40).optional(),
      }),
    )
    .max(300),
  /**
   * Stair flights, in climbing order. Each runs from `a` (bottom step) to `b` (top step) and is
   * `widthMm` wide; the floor-to-floor height is shared between flights by their step counts, and the
   * space between one flight's top and the next one's bottom becomes a landing.
   */
  stairs: z
    .array(z.object({ id, a: point, b: point, widthMm: z.number().min(500).max(4000), steps: z.number().int().min(2).max(30) }))
    .max(40)
    .default([]),
  /** Furniture placed in Furnish mode. Sizes are copied from the catalogue so the plan stays self-contained. */
  items: z
    .array(
      z.object({
        id,
        sku: z.string().min(1).max(40),
        name: z.string().max(80),
        model: z.enum(furnitureModels),
        widthMm: z.number().min(100).max(8000),
        depthMm: z.number().min(100).max(8000),
        heightMm: z.number().min(5).max(4000),
        clearanceMm: z.number().min(0).max(3000),
        /** Centre, in plan pixels. */
        x: z.number().finite(),
        y: z.number().finite(),
        /** Degrees clockwise; 0 means the front faces "down" the drawing (+y). */
        rotation: z.number().finite(),
        /** Hidden from the plan's views and checks (kept in the design). */
        hidden: z.boolean().optional(),
        /** Material overrides from the library (finish ids): main shutter, second shade, worktop. */
        finish: z.string().max(40).optional(),
        finish2: z.string().max(40).optional(),
        top: z.string().max(40).optional(),
        /** Height of the piece's underside above the floor (wall units, counter-top items), mm. */
        elevationMm: z.number().min(0).max(3500).optional(),
      }),
    )
    .max(600)
    .default([]),
  design: z
    .object({
      theme: z.string().max(40).default("contemporary-indian"),
      ceilingMm: z.number().min(2400).max(6000).default(3000),
      /** Optional per-room theme overrides, keyed by room id. */
      roomThemes: z.record(z.string(), z.string().max(40)).default({}),
      /** Finishes, false ceiling and lighting chosen for each room, keyed by room id (missing rooms use defaults). */
      rooms: z.record(z.string(), roomDesignSchema).default({}),
      /** Saved camera views ("scenes"): eye position, what it looks at and the lens, in metres. */
      scenes: z
        .array(
          z.object({
            id,
            name: z.string().trim().min(1).max(60),
            pos: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
            target: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
            fov: z.number().min(10).max(120),
          }),
        )
        .max(40)
        .default([]),
    })
    .default({ theme: "contemporary-indian", ceilingMm: 3000, roomThemes: {}, rooms: {}, scenes: [] }),
});

export type PlanData = z.infer<typeof planDataSchema>;
export type Wall = PlanData["walls"][number];
export type Opening = PlanData["openings"][number];
export type Room = PlanData["rooms"][number];
export type PlacedItem = PlanData["items"][number];
export type StairFlight = PlanData["stairs"][number];

/**
 * Landings between consecutive flights: the rectangle spanned by one flight's top edge and the
 * next flight's bottom edge, when they are close enough to belong to the same staircase.
 */
export function stairLandings(stairs: StairFlight[], mmPx: number): { after: number; points: Pt[] }[] {
  const out: { after: number; points: Pt[] }[] = [];
  for (let i = 0; i + 1 < stairs.length; i++) {
    const f = stairs[i];
    const g = stairs[i + 1];
    if (dist(f.b, g.a) * mmPx > (f.widthMm + g.widthMm) * 1.25) continue;
    const top = flightCorners(f, mmPx).slice(2);
    const bottom = flightCorners(g, mmPx).slice(0, 2);
    const pts = [...top, ...bottom];
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    if (x1 - x0 < 1 || y1 - y0 < 1) continue;
    out.push({ after: i, points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] });
  }
  return out;
}

/** A comfortable riser (mm); flights are given enough steps to stay near it. */
export const STAIR_RISER_MM = 165;
export const DEFAULT_STAIR_MM = 1000;

/** The four corners of a flight (bottom-left, bottom-right, top-right, top-left looking up the stair). */
export function flightCorners(f: StairFlight, mmPx: number): Pt[] {
  const len = dist(f.a, f.b) || 1;
  const ux = (f.b.x - f.a.x) / len;
  const uy = (f.b.y - f.a.y) / len;
  const h = f.widthMm / mmPx / 2;
  const nx = -uy * h;
  const ny = ux * h;
  return [
    { x: f.a.x - nx, y: f.a.y - ny },
    { x: f.a.x + nx, y: f.a.y + ny },
    { x: f.b.x + nx, y: f.b.y + ny },
    { x: f.b.x - nx, y: f.b.y - ny },
  ];
}

export const emptyPlan = (): PlanData => ({
  version: 1,
  calibration: null,
  walls: [],
  openings: [],
  rooms: [],
  stairs: [],
  items: [],
  design: { theme: "contemporary-indian", ceilingMm: 3000, roomThemes: {}, rooms: {}, scenes: [] },
});

/** Fills defaults for plans saved before newer fields existed. */
export const normalisePlan = (data: unknown): PlanData => planDataSchema.parse(data);

export const DEFAULT_WALL_MM = 230; // standard 9" brick wall
export const DEFAULT_DOOR_MM = 900;
export const DEFAULT_WINDOW_MM = 1200;
export const DEFAULT_DOOR_HEIGHT_MM = 2100;
export const DEFAULT_WINDOW_SILL_MM = 900;
export const DEFAULT_WINDOW_HEIGHT_MM = 1200;

/** Sill and head (top) of an opening above the floor, in metres. */
export function openingHeights(o: Pick<Opening, "kind" | "heightMm" | "sillMm">) {
  if (o.kind === "window") {
    const sill = (o.sillMm ?? DEFAULT_WINDOW_SILL_MM) / 1000;
    return { sill, head: sill + (o.heightMm ?? DEFAULT_WINDOW_HEIGHT_MM) / 1000 };
  }
  return { sill: 0, head: (o.heightMm ?? DEFAULT_DOOR_HEIGHT_MM) / 1000 };
}

/* ------------------------------------------------------------- geometry */

export const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Millimetres per image pixel, or null until the plan is calibrated. */
export function mmPerPx(plan: Pick<PlanData, "calibration">): number | null {
  const c = plan.calibration;
  if (!c) return null;
  const px = dist(c.a, c.b);
  return px > 0 ? c.lengthMm / px : null;
}

/** Closest point on segment ab to p, with its parameter t (0..1) and distance. */
export function projectOnSegment(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const q = { x: a.x + dx * t, y: a.y + dy * t };
  return { t, point: q, distance: dist(p, q) };
}

/** Polygon area in px² (shoelace). */
export function polygonAreaPx(points: Pt[]) {
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

export function centroid(points: Pt[]): Pt {
  // Area-weighted centroid; falls back to the vertex average for degenerate shapes.
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const f = p.x * q.y - q.x * p.y;
    a += f;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  if (Math.abs(a) < 1e-6) {
    return { x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

export const SQFT_PER_M2 = 10.7639;

export function roomAreaM2(room: Room, mmPx: number | null) {
  if (!mmPx) return null;
  return (polygonAreaPx(room.points) * mmPx * mmPx) / 1_000_000;
}

/** Feet and inches, e.g. "12′ 6″" (how Indian plans and clients talk about sizes). */
export function formatFeet(mm: number) {
  const totalIn = Math.round(mm / 25.4);
  return `${Math.floor(totalIn / 12)}′ ${totalIn % 12}″`;
}

/** Formats a length as feet-inches with metres alongside, e.g. "12′ 0″ (3.66 m)". */
export function formatLength(mm: number) {
  return `${formatFeet(mm)} (${(mm / 1000).toFixed(2)} m)`;
}

export function formatArea(m2: number) {
  return `${Math.round(m2 * SQFT_PER_M2)} sq ft (${m2.toFixed(1)} m²)`;
}

/** Width × depth of a rectangular room in feet-inches, or null for other shapes. */
export function roomDimensions(room: Room, mmPx: number | null) {
  if (!mmPx || room.points.length !== 4) return null;
  const xs = room.points.map((p) => p.x);
  const ys = room.points.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  // Only for axis-aligned rectangles: the shoelace area must equal the bounding box.
  if (Math.abs(polygonAreaPx(room.points) - w * h) > w * h * 0.01) return null;
  return `${formatFeet(w * mmPx)} × ${formatFeet(h * mmPx)}`;
}

/** Parses "3.5m", "3500", "3500mm", "12'6\"", "12 ft 6 in", "12.5ft" into millimetres. */
export function parseLengthToMm(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/[′’]/g, "'").replace(/[″”]/g, '"');
  if (!s) return null;
  const feetInches = s.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft|feet)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?)?$/);
  if (feetInches) return (parseFloat(feetInches[1]) * 12 + (feetInches[2] ? parseFloat(feetInches[2]) : 0)) * 25.4;
  const inches = s.match(/^(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)$/);
  if (inches) return parseFloat(inches[1]) * 25.4;
  const metres = s.match(/^(\d+(?:\.\d+)?)\s*m$/);
  if (metres) return parseFloat(metres[1]) * 1000;
  const cm = s.match(/^(\d+(?:\.\d+)?)\s*cm$/);
  if (cm) return parseFloat(cm[1]) * 10;
  const mm = s.match(/^(\d+(?:\.\d+)?)\s*(?:mm)?$/);
  if (mm) return parseFloat(mm[1]);
  return null;
}

export const newId = () => Math.random().toString(36).slice(2, 10);

export function pointInPolygon(p: Pt, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Start and end points (in px) of an opening along its wall, plus the wall's unit direction and normal. */
export function openingSpan(wall: Wall, opening: Opening, mmPx: number) {
  const len = dist(wall.a, wall.b) || 1;
  const ux = (wall.b.x - wall.a.x) / len;
  const uy = (wall.b.y - wall.a.y) / len;
  const half = Math.min(opening.widthMm / mmPx, len) / 2;
  const c = lerp(wall.a, wall.b, opening.t);
  return {
    start: { x: c.x - ux * half, y: c.y - uy * half },
    end: { x: c.x + ux * half, y: c.y + uy * half },
    centre: c,
    dir: { x: ux, y: uy },
    normal: { x: -uy, y: ux },
    widthPx: half * 2,
  };
}

/** Keeps an opening's centre far enough from the wall ends that the whole opening fits. */
export function clampOpeningT(wall: Wall, widthMm: number, t: number, mmPx: number) {
  const len = dist(wall.a, wall.b);
  if (len === 0) return 0.5;
  const halfT = Math.min(0.5, widthMm / mmPx / 2 / len);
  return Math.max(halfT, Math.min(1 - halfT, t));
}
