/**
 * The finishes a designer chooses from: wall paints, floor stone and tile,
 * laminates and veneers for shutters, worktops, fabrics and metals. Each has
 * a real-world look (colour, sheen, pattern, tile size) used by the 3D view,
 * and a name that goes on the presentation and the finish schedule.
 *
 * Names are generic descriptions, not supplier catalogue codes; Aganira can
 * note the exact supplier shade in the room notes.
 */
import { z } from "zod";
import type { RoomType } from "./plan";

export type FinishKind = "paint" | "laminate" | "veneer" | "stone" | "tile" | "wood-floor" | "fabric" | "metal";
/** How the surface is drawn in 3D. */
export type Pattern = "plain" | "plaster" | "wood" | "plank" | "marble" | "speckle" | "tile" | "athangudi" | "terracotta" | "weave" | "boucle" | "stone-cladding" | "brushed";

export type Finish = {
  id: string;
  name: string;
  kind: FinishKind;
  colour: string;
  /** Veins, grain or grout colour. */
  accent?: string;
  pattern: Pattern;
  /** 0 = mirror, 1 = fully matt. */
  roughness: number;
  /** High-gloss lacquer or polished stone. */
  gloss?: boolean;
  metalness?: number;
  /** Tile or slab size in mm (width × height), for floors and cladding. */
  tileMm?: [number, number];
};

const f = (id: string, name: string, kind: FinishKind, colour: string, pattern: Pattern, roughness: number, extra: Partial<Finish> = {}): Finish => ({ id, name, kind, colour, pattern, roughness, ...extra });

export const finishes: Finish[] = [
  // Wall paints
  f("paint-ivory", "Ivory (matt emulsion)", "paint", "#efe6d6", "plain", 0.92),
  f("paint-warm-beige", "Warm beige", "paint", "#e2d2bc", "plain", 0.92),
  f("paint-linen", "Linen white", "paint", "#f3eee5", "plain", 0.92),
  f("paint-white", "Brilliant white", "paint", "#f7f6f2", "plain", 0.9),
  f("paint-greige", "Greige", "paint", "#cdc4b6", "plain", 0.92),
  f("paint-taupe", "Taupe", "paint", "#b5a28f", "plain", 0.92),
  f("paint-sage", "Sage green", "paint", "#a7b096", "plain", 0.92),
  f("paint-terracotta", "Terracotta", "paint", "#bf7656", "plain", 0.92),
  f("paint-dusk-blue", "Dusk blue", "paint", "#7f93a6", "plain", 0.92),
  f("paint-sand-texture", "Sand texture finish", "paint", "#e6dac7", "plaster", 0.95),
  f("paint-lime-plaster", "Lime plaster (Venetian)", "paint", "#ece2d0", "plaster", 0.75),

  // Floors
  f("floor-beige-marble", "Beige marble-look vitrified, 600 × 1200", "tile", "#eadfce", "marble", 0.18, { gloss: true, accent: "#cdbba4", tileMm: [600, 1200] }),
  f("floor-statuario", "Statuario marble", "stone", "#f1eee9", "marble", 0.15, { gloss: true, accent: "#9d9890", tileMm: [1200, 1200] }),
  f("floor-botticino", "Botticino marble", "stone", "#e5d5bd", "marble", 0.2, { gloss: true, accent: "#c9b292", tileMm: [900, 900] }),
  f("floor-grey-stone", "Grey stone-look tile, 800 × 800", "tile", "#9d978e", "marble", 0.35, { accent: "#7d776f", tileMm: [800, 800] }),
  f("floor-kota", "Kota stone", "stone", "#7f8a83", "speckle", 0.55, { accent: "#6b766f", tileMm: [600, 600] }),
  f("floor-oak-plank", "Oak wooden flooring", "wood-floor", "#b88e60", "plank", 0.5, { accent: "#8d6640" }),
  f("floor-teak-plank", "Teak wooden flooring", "wood-floor", "#9a6639", "plank", 0.45, { accent: "#744a27" }),
  f("floor-athangudi", "Athangudi tile (red and green)", "tile", "#a3472f", "athangudi", 0.4, { accent: "#3e5e4f", tileMm: [300, 300] }),
  f("floor-terracotta", "Terracotta tile", "tile", "#c48460", "terracotta", 0.7, { accent: "#ad6d4c", tileMm: [300, 300] }),
  f("floor-paver-grey", "Interlocking concrete pavers", "tile", "#8e8a83", "tile", 0.9, { accent: "#6f6b65", tileMm: [200, 100] }),
  f("floor-tan-granite", "Tan brown granite", "stone", "#5a4436", "speckle", 0.22, { gloss: true, accent: "#2e2522", tileMm: [600, 600] }),
  f("floor-anti-skid-grey", "Anti-skid grey tile, 600 × 600", "tile", "#8f8b85", "tile", 0.75, { accent: "#77736d", tileMm: [600, 600] }),

  // Laminates and lacquer (shutters, wardrobes, kitchens)
  f("lam-frosty-white", "Frosty white high-gloss", "laminate", "#f2f0ec", "plain", 0.12, { gloss: true }),
  f("lam-cream", "Cream suede", "laminate", "#e8dfcf", "plain", 0.7),
  f("lam-ivory-matt", "Ivory super-matt", "laminate", "#ebe3d4", "plain", 0.85),
  f("lam-latte", "Latte matt", "laminate", "#c9a47d", "plain", 0.75),
  f("lam-sage", "Sage green matt", "laminate", "#87977f", "plain", 0.6),
  f("lam-dusty-rose", "Dusty rose high-gloss", "laminate", "#a2676d", "plain", 0.2, { gloss: true }),
  f("lam-mauve", "Mauve high-gloss", "laminate", "#7c5876", "plain", 0.2, { gloss: true }),
  f("lam-navy", "Navy blue matt", "laminate", "#1f3556", "plain", 0.6),
  f("lam-charcoal", "Charcoal grey matt", "laminate", "#3a3c3f", "plain", 0.65),
  f("lam-forest-marble", "Forest green marble high-gloss", "laminate", "#2d4637", "marble", 0.15, { gloss: true, accent: "#5f7a5f" }),
  f("lam-walnut", "Walnut wood-grain laminate", "laminate", "#93725a", "wood", 0.55, { accent: "#735640" }),
  f("lam-light-oak", "Light oak wood-grain laminate", "laminate", "#cdb08a", "wood", 0.6, { accent: "#ad8f6a" }),

  // Veneers (doors, panelling, TV units)
  f("veneer-walnut", "American walnut veneer", "veneer", "#9a7a60", "wood", 0.45, { accent: "#775a43" }),
  f("veneer-teak", "Burma teak veneer", "veneer", "#b28d66", "wood", 0.4, { accent: "#8d6b49" }),
  f("veneer-oak", "Natural oak veneer", "veneer", "#d4b896", "wood", 0.45, { accent: "#b39672" }),

  // Worktops and cladding
  f("stone-quartz-white", "White quartz", "stone", "#efede8", "speckle", 0.2, { gloss: true, accent: "#d9d6d0" }),
  f("stone-black-galaxy", "Black galaxy granite", "stone", "#1f1f22", "speckle", 0.15, { gloss: true, accent: "#a08a5a" }),
  f("stone-crema", "Crema marfil marble", "stone", "#e4d7c1", "marble", 0.18, { gloss: true, accent: "#c6b393", tileMm: [1200, 2400] }),
  f("stone-statuario-slab", "Statuario slab", "stone", "#f0ede8", "marble", 0.12, { gloss: true, accent: "#a9a297", tileMm: [1200, 2400] }),
  f("stone-cladding-sand", "Sandstone cladding", "stone", "#d8c7a6", "stone-cladding", 0.85, { accent: "#bba982", tileMm: [300, 600] }),
  f("tile-grey-marble-wall", "Grey marble-look wall tile", "tile", "#8c857c", "marble", 0.3, { gloss: true, accent: "#6e675e", tileMm: [600, 1200] }),

  // Fabrics
  f("fab-ivory-boucle", "Ivory bouclé", "fabric", "#e9e3d8", "boucle", 1),
  f("fab-oatmeal", "Oatmeal linen", "fabric", "#d5c6b0", "weave", 1),
  f("fab-sage", "Sage velvet", "fabric", "#7e8a6e", "weave", 0.9),
  f("fab-rust", "Rust cotton", "fabric", "#b5683e", "weave", 1),
  f("fab-navy", "Navy weave", "fabric", "#2e3f5c", "weave", 1),
  f("fab-tan-leather", "Tan leatherette", "fabric", "#a26b3d", "plain", 0.55),

  // Metals
  f("metal-brass", "Brushed brass", "metal", "#b8923f", "brushed", 0.35, { metalness: 0.9 }),
  f("metal-black", "Matt black", "metal", "#222222", "plain", 0.6, { metalness: 0.4 }),
  f("metal-steel", "Brushed steel", "metal", "#b9bec2", "brushed", 0.3, { metalness: 0.9 }),
];

export const finishById = new Map(finishes.map((x) => [x.id, x]));
export const finishOf = (id: string | null | undefined, fallback: string) => finishById.get(id ?? "") ?? finishById.get(fallback)!;
export const finishesOfKind = (...kinds: FinishKind[]) => finishes.filter((x) => kinds.includes(x.kind));

/* ------------------------------------------------------------ room design */

export const ceilingTypes = ["plain", "peripheral", "tray", "wood-panel", "rafters"] as const;
export type CeilingType = (typeof ceilingTypes)[number];
export const ceilingLabels: Record<CeilingType, string> = {
  plain: "Plain (no false ceiling)",
  peripheral: "Peripheral false ceiling with cove light",
  tray: "Two-level tray with cove light",
  "wood-panel": "Wooden panelled ceiling",
  rafters: "Wooden rafters (Chettinad)",
};

export const accentStyles = ["none", "paint", "fluted", "panel-moulding", "stone", "slab"] as const;
export type AccentStyle = (typeof accentStyles)[number];
export const accentLabels: Record<AccentStyle, string> = {
  none: "No feature wall",
  paint: "Painted feature wall",
  fluted: "Fluted wooden panelling",
  "panel-moulding": "Panel moulding with backlight",
  stone: "Stone cladding",
  slab: "Marble slab with light strips",
};

export const roomDesignSchema = z.object({
  wall: z.string().max(40),
  floor: z.string().max(40),
  /** Main shutter finish (wardrobes, kitchen, TV unit). */
  laminate: z.string().max(40),
  /** Second shutter colour for two-tone units (uppers, alternate doors). */
  laminate2: z.string().max(40),
  worktop: z.string().max(40),
  fabric: z.string().max(40),
  /** Doors, panelling and wooden ceilings. */
  veneer: z.string().max(40),
  accent: z.object({
    style: z.enum(accentStyles),
    /** Which side of the room: index of the room outline's edge (0 = first edge). */
    edge: z.number().int().min(0).max(199),
    finish: z.string().max(40),
  }),
  ceiling: z.object({
    type: z.enum(ceilingTypes),
    /** Depth of the false-ceiling band below the slab, mm. */
    dropMm: z.number().min(0).max(900),
    /** Width of the peripheral band, mm. */
    bandMm: z.number().min(200).max(1500),
    cove: z.boolean(),
    /** Colour temperature of the cove and downlights. */
    kelvin: z.union([z.literal(2700), z.literal(3000), z.literal(4000), z.literal(6000)]),
    downlights: z.boolean(),
    fan: z.boolean(),
  }),
  /** Free text for the finish schedule (supplier shade codes, notes). */
  notes: z.string().max(400).default(""),
});

export type RoomDesign = z.infer<typeof roomDesignSchema>;

/** Starting finishes for a room by type and the plan's theme, close to the look of a warm contemporary Indian home. */
export function defaultRoomDesign(type: RoomType, theme = "contemporary-indian"): RoomDesign {
  const chettinad = theme === "chettinad-heritage";
  const minimal = theme === "quiet-minimal";
  const coastal = theme === "coastal-calm";
  const wet = type === "bathroom";
  const base: RoomDesign = {
    wall: minimal ? "paint-linen" : coastal ? "paint-white" : "paint-ivory",
    floor: chettinad ? "floor-athangudi" : coastal ? "floor-terracotta" : minimal ? "floor-statuario" : "floor-beige-marble",
    laminate: minimal ? "lam-ivory-matt" : coastal ? "lam-navy" : "lam-cream",
    laminate2: chettinad ? "veneer-teak" : "lam-latte",
    worktop: "stone-crema",
    fabric: coastal ? "fab-navy" : "fab-ivory-boucle",
    veneer: chettinad ? "veneer-teak" : minimal ? "veneer-oak" : "veneer-walnut",
    accent: { style: "none", edge: 0, finish: "veneer-walnut" },
    ceiling: { type: chettinad ? "rafters" : "peripheral", dropMm: 300, bandMm: 600, cove: true, kelvin: 3000, downlights: true, fan: false },
    notes: "",
  };
  switch (type) {
    case "living":
      return { ...base, accent: { style: chettinad ? "panel-moulding" : "slab", edge: 0, finish: chettinad ? "paint-terracotta" : "stone-statuario-slab" }, ceiling: { ...base.ceiling, fan: true } };
    case "bedroom":
      return { ...base, wall: coastal ? "paint-white" : "paint-warm-beige", accent: { style: "fluted", edge: 0, finish: base.veneer }, ceiling: { ...base.ceiling, fan: true } };
    case "kitchen":
      return { ...base, laminate: minimal ? "lam-frosty-white" : coastal ? "lam-sage" : "lam-dusty-rose", laminate2: "lam-cream", worktop: "stone-crema", accent: { style: "stone", edge: 0, finish: "stone-crema" }, ceiling: { ...base.ceiling, type: "plain", cove: false } };
    case "bathroom":
      return { ...base, wall: "tile-grey-marble-wall", floor: "floor-grey-stone", laminate: "lam-charcoal", worktop: "stone-statuario-slab", ceiling: { ...base.ceiling, type: "plain", cove: false, kelvin: 3000 } };
    case "foyer":
      return { ...base, accent: { style: "stone", edge: 0, finish: "stone-cladding-sand" }, ceiling: { ...base.ceiling, type: "wood-panel" } };
    case "pooja":
      return { ...base, accent: { style: "slab", edge: 0, finish: "stone-statuario-slab" }, ceiling: { ...base.ceiling, kelvin: 2700 } };
    case "balcony":
    case "utility":
      return { ...base, floor: "floor-anti-skid-grey", wall: "paint-white", ceiling: { ...base.ceiling, type: "plain", cove: false, downlights: false } };
    case "parking":
      return { ...base, floor: "floor-paver-grey", wall: "paint-white", ceiling: { ...base.ceiling, type: "plain", cove: false, downlights: false, fan: false, kelvin: 4000 } };
    case "staircase":
      return { ...base, floor: "floor-tan-granite", ceiling: { ...base.ceiling, type: "plain", cove: false, fan: false } };
    case "dining":
      return { ...base, accent: { style: "fluted", edge: 0, finish: base.veneer } };
    default:
      return wet ? base : base;
  }
}

/** Light colour for a colour temperature (approximate sRGB). */
export function kelvinColour(k: number) {
  return k <= 2700 ? "#ffc98a" : k <= 3000 ? "#ffd6a5" : k <= 4000 ? "#ffead0" : "#f4f7ff";
}
