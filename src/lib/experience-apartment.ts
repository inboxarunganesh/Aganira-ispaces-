/**
 * "Design concepts by Aganira": a furnished 4BHK apartment for the website's walkthrough, built
 * with the same plan format, finishes and 3D engine as the studio tool. Coordinates are written in
 * metres here and stored as plan pixels at 10 mm per pixel.
 *
 * Layout (top of the page is north):
 *   Master bedroom | Second bedroom | Study
 *   ─────────────── passage ───────────────
 *   Living & dining | Pooja / Foyer | Kitchen
 */
import { defaultRoomDesign, finishById, type RoomDesign } from "./finishes";
import type { FurnitureModel, Opening, PlacedItem, PlanData, Room, RoomType, Wall } from "./plan";

const MM_PX = 10;
const px = (m: number) => (m * 1000) / MM_PX;
const P = (x: number, y: number) => ({ x: px(x), y: px(y) });

const OUTER = 230;
const INNER = 115;

/* --------------------------------------------------------------- walls */

const walls: Wall[] = [];
const wall = (id: string, ax: number, ay: number, bx: number, by: number, t = INNER) => walls.push({ id, a: P(ax, ay), b: P(bx, by), thicknessMm: t });
wall("north", 0, 0, 12, 0, OUTER);
wall("east", 12, 0, 12, 10.2, OUTER);
wall("south", 0, 10.2, 12, 10.2, OUTER);
wall("west", 0, 0, 0, 10.2, OUTER);
wall("beds-s", 0, 4.2, 12, 4.2);
wall("passage-s", 0, 5.4, 12, 5.4);
wall("pooja-s", 6.6, 7.2, 9.0, 7.2);
wall("m-s", 4.8, 0, 4.8, 4.2);
wall("s-st", 8.4, 0, 8.4, 4.2);
wall("living-e", 6.6, 5.4, 6.6, 10.2);
wall("kitchen-w", 9.0, 5.4, 9.0, 10.2);

/* ------------------------------------------------- doors and windows */

const openings: Opening[] = [];
const wallLen = (id: string) => {
  const w = walls.find((x) => x.id === id)!;
  return Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) / px(1);
};
/** An opening `at` metres along the wall from its first end. */
const open = (wallId: string, at: number, width: number, kind: Opening["kind"], hinge: "start" | "end" = "start", swing: 1 | -1 = 1) =>
  openings.push({ id: `${wallId}-${at}`, wallId, t: at / wallLen(wallId), widthMm: width * 1000, kind, hinge, swing });
open("north", 2.4, 1.5, "window");
open("north", 6.6, 1.5, "window");
open("north", 10.2, 1.5, "window");
open("west", 7.8, 1.8, "window");
open("south", 3.3, 2.4, "window");
open("south", 7.8, 1.05, "door", "end", -1); // main door
open("east", 7.8, 1.2, "window");
open("beds-s", 3.9, 0.9, "door", "end", -1);
open("beds-s", 7.6, 0.9, "door", "end", -1);
open("beds-s", 9.2, 0.9, "door", "start", -1);
open("passage-s", 2.0, 2.4, "opening");
open("passage-s", 10.5, 0.9, "door", "start", 1);
open("pooja-s", 1.2, 1.2, "opening");
open("living-e", 3.3, 1.8, "opening");
open("kitchen-w", 3.3, 0.9, "door", "start", 1);

/* --------------------------------------------------------------- rooms */

const rect = (id: string, name: string, type: RoomType, x0: number, y0: number, x1: number, y1: number): Room => ({
  id,
  name,
  type,
  // Clockwise from the top-left corner: edges 0 north, 1 east, 2 south, 3 west.
  points: [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)],
});

const rooms: Room[] = [
  rect("master", "Master bedroom", "bedroom", 0, 0, 4.8, 4.2),
  rect("second", "Second bedroom", "bedroom", 4.8, 0, 8.4, 4.2),
  rect("study", "Study", "study", 8.4, 0, 12, 4.2),
  rect("passage", "Passage", "other", 0, 4.2, 12, 5.4),
  rect("living", "Living & dining", "living", 0, 5.4, 6.6, 10.2),
  rect("pooja", "Pooja", "pooja", 6.6, 5.4, 9.0, 7.2),
  rect("foyer", "Foyer", "foyer", 6.6, 7.2, 9.0, 10.2),
  rect("kitchen", "Kitchen", "kitchen", 9.0, 5.4, 12, 10.2),
];

/* ----------------------------------------------------------- furniture */

const items: PlacedItem[] = [];
let n = 0;
/**
 * Places a piece by its centre (metres). `face`: which way its front looks — "s" (down the page),
 * "n", "e" or "w" — so a piece against the north wall faces "s".
 */
const put = (model: FurnitureModel, name: string, w: number, d: number, h: number, x: number, y: number, face: "n" | "s" | "e" | "w" = "s") =>
  items.push({
    id: `i${++n}`,
    sku: `EXP-${model}-${n}`.toUpperCase().slice(0, 40),
    name,
    model,
    widthMm: w * 1000,
    depthMm: d * 1000,
    heightMm: h * 1000,
    clearanceMm: 0,
    x: px(x),
    y: px(y),
    rotation: { s: 0, w: 90, n: 180, e: 270 }[face],
  });
/** Centre of a piece standing against a wall at `wallPos`, `depth` deep, on the room side `dir` (+1 or -1). */
const off = (wallPos: number, depth: number, dir: 1 | -1, thick = INNER) => wallPos + dir * (thick / 2000 + depth / 2 + 0.01);

// Foyer: shoe cabinet, console with planters
put("shoe-rack", "Shoe cabinet", 1.2, 0.35, 1.0, off(9.0, 0.35, -1), 9.6, "w");
put("plant", "Planter", 0.45, 0.45, 1.3, 7.05, 9.75);
put("rug", "Entrance runner", 1.6, 0.9, 0.01, 7.8, 9.2);

// Pooja: carved unit on a statuario backdrop, floor seating rug
put("pooja", "Pooja unit", 1.2, 0.45, 1.9, 7.8, off(5.4, 0.45, 1));
put("rug", "Pooja rug", 1.4, 0.8, 0.01, 7.8, 6.65);
put("plant", "Tulsi planter", 0.4, 0.4, 0.9, 6.95, 5.85);

// Living: fluted TV wall to the north, sofa facing it; dining by the garden window to the south-west
put("tv-unit", "TV unit", 2.1, 0.45, 0.5, 5.0, off(5.4, 0.45, 1), "s");
put("sofa", "Three-seater sofa", 2.2, 0.95, 0.85, 5.0, 7.85, "n");
put("armchair", "Accent chair", 0.8, 0.85, 0.85, 3.45, 6.75, "e");
put("coffee-table", "Coffee table", 1.2, 0.6, 0.42, 5.0, 6.75);
put("rug", "Living rug", 2.6, 1.9, 0.01, 4.95, 6.85);
put("side-table", "Side table", 0.5, 0.5, 0.55, 6.25, 7.95);
put("plant", "Planter", 0.5, 0.5, 1.5, 6.2, 5.85);
put("dining-table", "Six-seater dining table", 1.8, 0.95, 0.75, 2.0, 8.75);
for (const dx of [-0.6, 0, 0.6]) {
  put("chair", "Dining chair", 0.46, 0.5, 0.9, 2.0 + dx, 8.0, "s");
  put("chair", "Dining chair", 0.46, 0.5, 0.9, 2.0 + dx, 9.5, "n");
}
put("dresser", "Crockery unit", 1.2, 0.45, 1.8, off(0, 0.45, 1, OUTER), 6.0, "e");
put("plant", "Planter", 0.5, 0.5, 1.6, 0.5, 9.7);
put("plant", "Planter", 0.45, 0.45, 1.2, 4.0, 9.75);

// Master bedroom: bed on the fluted east wall, sliding wardrobe opposite
put("bed", "King bed", 1.95, 2.15, 1.05, off(4.8, 2.15, -1), 2.0, "w");
put("bedside", "Bedside table", 0.5, 0.42, 0.5, off(4.8, 0.42, -1), 0.65, "w");
put("bedside", "Bedside table", 0.5, 0.42, 0.5, off(4.8, 0.42, -1), 3.35, "w");
put("wardrobe", "Sliding wardrobe", 2.6, 0.65, 2.4, off(0, 0.65, 1, OUTER), 2.0, "e");
put("rug", "Bedroom rug", 2.4, 1.7, 0.01, 2.75, 2.0);
put("armchair", "Reading chair", 0.75, 0.8, 0.85, 1.25, 0.75, "s");
put("plant", "Planter", 0.4, 0.4, 1.1, 0.5, 3.75);

// Second bedroom: queen bed on a sage feature wall
put("bed", "Queen bed", 1.65, 2.15, 1.0, off(8.4, 2.15, -1), 2.0, "w");
put("bedside", "Bedside table", 0.45, 0.4, 0.5, off(8.4, 0.4, -1), 0.8, "w");
put("bedside", "Bedside table", 0.45, 0.4, 0.5, off(8.4, 0.4, -1), 3.2, "w");
put("wardrobe", "Three-door wardrobe", 1.8, 0.6, 2.1, off(4.8, 0.6, 1), 1.6, "e");
put("dresser", "Dressing table", 0.9, 0.45, 1.5, off(4.8, 0.45, 1), 3.3, "e");
put("rug", "Bedroom rug", 2.0, 1.4, 0.01, 6.2, 2.0);

// Study: desk under the window, shelves on the east wall, a reading corner
put("desk", "Study desk", 1.5, 0.65, 0.75, 10.2, off(0, 0.65, 1, OUTER), "s");
put("chair", "Study chair", 0.55, 0.55, 0.95, 10.2, 1.25, "n");
put("bookshelf", "Bookshelf", 1.2, 0.35, 2.1, off(12, 0.35, -1, OUTER), 1.6, "w");
put("bookshelf", "Bookshelf", 1.0, 0.35, 2.1, off(12, 0.35, -1, OUTER), 2.8, "w");
put("armchair", "Lounge chair", 0.8, 0.85, 0.85, 9.15, 3.2, "e");
put("side-table", "Side table", 0.45, 0.45, 0.55, 9.15, 2.45);
put("rug", "Study rug", 1.8, 1.3, 0.01, 10.0, 2.7);
put("plant", "Planter", 0.45, 0.45, 1.4, 11.5, 3.8);

// Kitchen: a U of base units along the east wall under the window, talls and fridge opposite
const eastX = off(12, 0.6, -1, OUTER);
put("kitchen-tall", "Tall pantry unit", 0.6, 0.6, 2.2, eastX, 5.82, "w");
put("kitchen-base", "Base unit", 0.9, 0.6, 0.85, eastX, 6.57, "w");
put("kitchen-base", "Sink unit", 1.2, 0.6, 0.85, eastX, 7.62, "w");
put("kitchen-base", "Hob unit", 0.9, 0.6, 0.85, eastX, 8.67, "w");
put("kitchen-base", "Base unit", 0.9, 0.6, 0.85, eastX, 9.57, "w");
put("kitchen-base", "Corner base unit", 0.9, 0.6, 0.85, 10.6, off(10.2, 0.6, -1, OUTER), "n");
put("fridge", "Refrigerator", 0.75, 0.75, 1.85, 9.5, off(10.2, 0.75, -1, OUTER), "n");
put("kitchen-tall", "Tall unit", 0.6, 0.6, 2.2, off(9.0, 0.6, 1), 6.0, "e");
put("kitchen-tall", "Tall unit", 0.6, 0.6, 2.2, off(9.0, 0.6, 1), 6.6, "e");
put("kitchen-base", "Breakfast counter", 1.2, 0.6, 0.85, off(9.0, 0.6, 1), 7.5, "e");

/* -------------------------------------------------------------- design */

const theme = "contemporary-indian";
const base = (type: RoomType) => defaultRoomDesign(type, theme);
const design = (type: RoomType, patch: Omit<Partial<RoomDesign>, "ceiling"> & { ceiling?: Partial<RoomDesign["ceiling"]> }): RoomDesign => {
  const d = base(type);
  return { ...d, ...patch, ceiling: { ...d.ceiling, ...(patch.ceiling ?? {}) }, notes: "" } as RoomDesign;
};

const designs: Record<string, RoomDesign> = {
  foyer: design("foyer", {
    wall: "paint-linen",
    floor: "floor-statuario",
    veneer: "veneer-walnut",
    laminate: "lam-ivory-matt",
    accent: { style: "stone", edge: 1, finish: "stone-cladding-sand" },
    ceiling: { type: "wood-panel", dropMm: 300, kelvin: 3000, downlights: true, cove: false, fan: false },
  }),
  pooja: design("pooja", {
    wall: "paint-ivory",
    floor: "floor-statuario",
    veneer: "veneer-teak",
    accent: { style: "slab", edge: 0, finish: "stone-statuario-slab" },
    ceiling: { type: "peripheral", dropMm: 250, bandMm: 450, cove: true, kelvin: 2700, downlights: true, fan: false },
  }),
  living: design("living", {
    wall: "paint-lime-plaster",
    floor: "floor-beige-marble",
    veneer: "veneer-walnut",
    laminate: "lam-ivory-matt",
    laminate2: "lam-walnut",
    worktop: "stone-black-galaxy",
    fabric: "fab-ivory-boucle",
    accent: { style: "fluted", edge: 0, finish: "veneer-walnut" },
    ceiling: { type: "peripheral", dropMm: 300, bandMm: 650, cove: true, kelvin: 3000, downlights: true, fan: true },
  }),
  master: design("bedroom", {
    wall: "paint-warm-beige",
    floor: "floor-oak-plank",
    veneer: "veneer-teak",
    laminate: "lam-latte",
    laminate2: "lam-frosty-white",
    fabric: "fab-oatmeal",
    accent: { style: "fluted", edge: 1, finish: "veneer-teak" },
    ceiling: { type: "tray", dropMm: 300, bandMm: 600, cove: true, kelvin: 2700, downlights: true, fan: true },
  }),
  second: design("bedroom", {
    wall: "paint-linen",
    floor: "floor-beige-marble",
    veneer: "veneer-oak",
    laminate: "lam-sage",
    laminate2: "lam-frosty-white",
    fabric: "fab-ivory-boucle",
    accent: { style: "panel-moulding", edge: 1, finish: "paint-sage" },
    ceiling: { type: "peripheral", dropMm: 300, bandMm: 550, cove: true, kelvin: 3000, downlights: true, fan: true },
  }),
  study: design("study", {
    wall: "paint-greige",
    floor: "floor-teak-plank",
    veneer: "veneer-walnut",
    laminate: "lam-walnut",
    laminate2: "lam-ivory-matt",
    fabric: "fab-tan-leather",
    accent: { style: "paint", edge: 0, finish: "paint-dusk-blue" },
    ceiling: { type: "peripheral", dropMm: 250, bandMm: 500, cove: true, kelvin: 3000, downlights: true, fan: false },
  }),
  kitchen: design("kitchen", {
    wall: "paint-white",
    floor: "floor-grey-stone",
    laminate: "lam-sage",
    laminate2: "lam-frosty-white",
    worktop: "stone-quartz-white",
    accent: { style: "stone", edge: 1, finish: "stone-statuario-slab" },
    ceiling: { type: "plain", kelvin: 4000, downlights: true, cove: false, fan: false },
  }),
  passage: design("other", {
    wall: "paint-linen",
    floor: "floor-beige-marble",
    accent: { style: "none", edge: 0, finish: "paint-linen" },
    ceiling: { type: "plain", downlights: true, cove: false, fan: false, kelvin: 3000 },
  }),
};

export const apartmentPlan: PlanData = {
  version: 1,
  calibration: { a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, lengthMm: 1000 * MM_PX, source: "manual" },
  walls,
  openings,
  rooms,
  stairs: [],
  items,
  design: { theme, ceilingMm: 3000, roomThemes: {}, rooms: designs, scenes: [] },
};

/* -------------------------------------------------------- the walkthrough */

type V3 = [number, number, number];
export type Hotspot = { at: V3; title: string; text: string; finish?: string };
export type Stop = {
  id: string;
  roomId: string;
  title: string;
  /** One line under the title. */
  line: string;
  /** Eye position and what it looks at, metres (x across, y up, z down the plan). */
  eye: V3;
  look: V3;
  /** Points on the way out of the room to the passage (or foyer), for gliding between rooms through doorways. */
  exit: [number, number][];
  hotspots: Hotspot[];
};

const finishName = (id: string) => finishById.get(id)?.name ?? id;

export const stops: Stop[] = [
  {
    id: "foyer",
    roomId: "foyer",
    title: "Foyer",
    line: "A warm welcome: walnut ceiling, sandstone cladding and a calm statuario floor.",
    eye: [7.55, 1.55, 9.85],
    look: [8.6, 1.35, 7.3],
    exit: [
      [7.8, 8.7],
      [6.0, 8.7],
      [2.0, 6.0],
      [2.0, 4.8],
    ],
    hotspots: [
      { at: [7.8, 2.68, 8.4], title: "Wooden panelled ceiling", text: "A floating walnut veneer ceiling with recessed downlights sets the tone from the door.", finish: "veneer-walnut" },
      { at: [8.93, 1.7, 8.0], title: "Stone-clad feature wall", text: "Natural sandstone cladding, grazed by light, gives the entrance texture and weight.", finish: "stone-cladding-sand" },
      { at: [8.75, 1.05, 9.6], title: "Concealed shoe cabinet", text: "Flush handle-less shutters keep the foyer clutter-free.", finish: "lam-ivory-matt" },
    ],
  },
  {
    id: "pooja",
    roomId: "pooja",
    title: "Pooja",
    line: "A serene sanctum: carved teak unit, statuario backdrop and warm 2700K cove light.",
    eye: [7.8, 1.45, 8.25],
    look: [7.8, 1.35, 5.4],
    exit: [
      [7.8, 8.4],
      [6.0, 8.7],
      [2.0, 6.0],
      [2.0, 4.8],
    ],
    hotspots: [
      { at: [7.8, 2.0, 5.48], title: "Statuario marble backdrop", text: "A book-matched marble slab behind the deity, lit softly from the cove above.", finish: "stone-statuario-slab" },
      { at: [7.8, 1.15, 5.75], title: "Carved pooja unit", text: "Teak veneer with brass accents, a lit niche and drawers for lamps and samagri.", finish: "veneer-teak" },
      { at: [8.55, 2.78, 6.3], title: "Cove lighting at 2700K", text: "A warm, indirect glow from the false ceiling for the evening aarti.", finish: undefined },
    ],
  },
  {
    id: "living",
    roomId: "living",
    title: "Living room",
    line: "A fluted walnut TV wall, lime-plaster walls and a cove-lit ceiling over an ivory bouclé sofa.",
    eye: [0.95, 1.6, 7.05],
    look: [6.3, 1.05, 6.55],
    exit: [
      [2.6, 6.2],
      [2.0, 4.8],
    ],
    hotspots: [
      { at: [5.0, 1.75, 5.5], title: "Fluted walnut TV wall", text: "Vertical walnut flutes with a floating TV unit and a soft LED wash beneath it.", finish: "veneer-walnut" },
      { at: [4.6, 2.72, 7.6], title: "Peripheral false ceiling", text: "A gypsum band with a hidden cove LED and downlights, so the room goes from bright to cosy.", finish: undefined },
      { at: [6.5, 1.9, 7.0], title: "Lime plaster walls", text: "A hand-trowelled Venetian finish with a gentle sheen and depth.", finish: "paint-lime-plaster" },
      { at: [5.0, 0.7, 7.85], title: "Bouclé sofa", text: "A deep three-seater in ivory bouclé with sage and rust cushions.", finish: "fab-ivory-boucle" },
    ],
  },
  {
    id: "dining",
    roomId: "living",
    title: "Dining",
    line: "Six around a black galaxy granite table, by the garden window.",
    eye: [5.75, 1.6, 9.65],
    look: [0.9, 0.95, 7.9],
    exit: [
      [4.6, 8.6],
      [2.6, 6.2],
      [2.0, 4.8],
    ],
    hotspots: [
      { at: [2.0, 0.78, 8.75], title: "Granite dining table", text: "Black galaxy granite on a slim black frame, with tan leather chairs.", finish: "stone-black-galaxy" },
      { at: [0.35, 1.3, 6.0], title: "Crockery unit", text: "Walnut and ivory, with a lit glass display above.", finish: "lam-walnut" },
      { at: [3.3, 2.0, 10.05], title: "Garden window", text: "A wide window with sheers and linen drapes for soft daylight at the table.", finish: undefined },
    ],
  },
  {
    id: "master",
    roomId: "master",
    title: "Master bedroom",
    line: "A teak-fluted headboard wall, oak floor and a tray ceiling with warm cove light.",
    eye: [0.65, 1.55, 3.75],
    look: [4.7, 1.0, 1.4],
    exit: [
      [3.9, 3.6],
      [3.9, 4.8],
    ],
    hotspots: [
      { at: [4.68, 1.75, 2.0], title: "Fluted teak headboard wall", text: "Floor-to-ceiling teak flutes frame the bed and hide the wiring for the reading lights.", finish: "veneer-teak" },
      { at: [2.4, 2.75, 2.1], title: "Tray ceiling with cove", text: "A two-level ceiling with a 2700K cove for a calm, hotel-like evening light.", finish: undefined },
      { at: [0.5, 1.3, 2.0], title: "Sliding wardrobe", text: "2.6 m of storage behind latte and frosty-white shutters.", finish: "lam-latte" },
      { at: [2.6, 0.02, 3.2], title: "Oak wooden flooring", text: "Engineered oak planks underfoot, warm and quiet.", finish: "floor-oak-plank" },
    ],
  },
  {
    id: "second",
    roomId: "second",
    title: "Second bedroom",
    line: "Sage panel moulding, sage and white wardrobe, and a soft linen palette.",
    eye: [5.1, 1.55, 3.8],
    look: [8.3, 1.0, 1.5],
    exit: [
      [7.6, 3.6],
      [7.6, 4.8],
    ],
    hotspots: [
      { at: [8.3, 1.7, 2.0], title: "Panel moulding feature wall", text: "Classic wall mouldings in sage, a quiet backdrop for the bed.", finish: "paint-sage" },
      { at: [5.2, 1.4, 1.6], title: "Two-tone wardrobe", text: "Sage and frosty-white shutters with slim black handles.", finish: "lam-sage" },
    ],
  },
  {
    id: "study",
    roomId: "study",
    title: "Study",
    line: "Teak floor, walnut shelving, a dusk-blue wall and a desk by the window.",
    eye: [8.75, 1.55, 3.85],
    look: [11.3, 1.1, 0.8],
    exit: [
      [9.2, 3.6],
      [9.2, 4.8],
    ],
    hotspots: [
      { at: [11.8, 1.5, 2.2], title: "Walnut bookshelves", text: "Open shelving with concealed lighting for books and collectables.", finish: "lam-walnut" },
      { at: [10.2, 1.6, 0.14], title: "Dusk-blue accent wall", text: "A deep, focused colour behind the desk.", finish: "paint-dusk-blue" },
      { at: [10.0, 0.02, 2.9], title: "Teak wooden flooring", text: "Rich teak planks that age beautifully.", finish: "floor-teak-plank" },
    ],
  },
  {
    id: "kitchen",
    roomId: "kitchen",
    title: "Kitchen",
    line: "Sage and white modular kitchen, white quartz tops and a statuario splash-back.",
    eye: [10.25, 1.6, 5.75],
    look: [11.2, 0.95, 9.6],
    exit: [
      [10.5, 6.0],
      [10.5, 4.8],
    ],
    hotspots: [
      { at: [11.55, 0.92, 7.6], title: "White quartz worktop", text: "Non-porous, stain-resistant quartz, made for Indian cooking.", finish: "stone-quartz-white" },
      { at: [11.85, 1.35, 8.6], title: "Statuario splash-back", text: "A marble-look slab behind the hob and sink, easy to wipe.", finish: "stone-statuario-slab" },
      { at: [11.5, 0.45, 9.57], title: "Sage modular shutters", text: "Soft-close sage shutters with frosty-white tall units.", finish: "lam-sage" },
    ],
  },
];

export { finishName };
