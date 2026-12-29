import type { FurnitureModel } from "./plan";

/**
 * Starter furniture catalogue and design themes, seeded into the database
 * (scripts/seed.mts). Sizes follow common Indian dimensions in millimetres.
 * `clearanceMm` is the free space needed in front of the piece (doors opening,
 * pulling out a chair, working at a counter). Prices are left empty for
 * Aganira to set in the admin panel.
 */
export type SeedItem = {
  sku: string;
  name: string;
  category: string;
  model: FurnitureModel;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  clearanceMm: number;
};

export const seedCatalog: SeedItem[] = [
  // Living
  { sku: "LV-SOFA-3", name: "Three-seater sofa", category: "Living", model: "sofa", widthMm: 2100, depthMm: 900, heightMm: 850, clearanceMm: 450 },
  { sku: "LV-SOFA-2", name: "Two-seater sofa", category: "Living", model: "sofa", widthMm: 1600, depthMm: 900, heightMm: 850, clearanceMm: 450 },
  { sku: "LV-SOFA-L", name: "L-shaped sofa", category: "Living", model: "sofa-l", widthMm: 2700, depthMm: 1800, heightMm: 850, clearanceMm: 450 },
  { sku: "LV-ARMCHAIR", name: "Accent armchair", category: "Living", model: "armchair", widthMm: 800, depthMm: 850, heightMm: 850, clearanceMm: 450 },
  { sku: "LV-COFFEE", name: "Coffee table", category: "Living", model: "coffee-table", widthMm: 1200, depthMm: 600, heightMm: 420, clearanceMm: 0 },
  { sku: "LV-SIDE", name: "Side table", category: "Living", model: "side-table", widthMm: 500, depthMm: 500, heightMm: 550, clearanceMm: 0 },
  { sku: "LV-TV-1800", name: "TV unit, 1.8 m", category: "Living", model: "tv-unit", widthMm: 1800, depthMm: 450, heightMm: 500, clearanceMm: 600 },
  { sku: "LV-TV-2400", name: "TV unit, 2.4 m", category: "Living", model: "tv-unit", widthMm: 2400, depthMm: 450, heightMm: 500, clearanceMm: 600 },
  { sku: "LV-BOOKSHELF", name: "Bookshelf", category: "Living", model: "bookshelf", widthMm: 900, depthMm: 350, heightMm: 2000, clearanceMm: 600 },
  { sku: "LV-OONJAL", name: "Oonjal (teak swing)", category: "Living", model: "swing", widthMm: 1500, depthMm: 700, heightMm: 2700, clearanceMm: 900 },
  { sku: "LV-RUG-L", name: "Rug, 2.4 × 1.7 m", category: "Living", model: "rug", widthMm: 2400, depthMm: 1700, heightMm: 10, clearanceMm: 0 },
  { sku: "LV-PLANT", name: "Planter", category: "Living", model: "plant", widthMm: 450, depthMm: 450, heightMm: 1200, clearanceMm: 0 },

  // Dining
  { sku: "DN-TABLE-4", name: "Dining table, 4-seater", category: "Dining", model: "dining-table", widthMm: 1200, depthMm: 900, heightMm: 750, clearanceMm: 0 },
  { sku: "DN-TABLE-6", name: "Dining table, 6-seater", category: "Dining", model: "dining-table", widthMm: 1800, depthMm: 900, heightMm: 750, clearanceMm: 0 },
  { sku: "DN-CHAIR", name: "Dining chair", category: "Dining", model: "chair", widthMm: 450, depthMm: 500, heightMm: 900, clearanceMm: 600 },
  { sku: "DN-CROCKERY", name: "Crockery unit", category: "Dining", model: "dresser", widthMm: 1200, depthMm: 450, heightMm: 1800, clearanceMm: 600 },

  // Bedroom
  { sku: "BD-KING", name: "King bed (6 × 6.5 ft)", category: "Bedroom", model: "bed", widthMm: 1950, depthMm: 2150, heightMm: 1000, clearanceMm: 600 },
  { sku: "BD-QUEEN", name: "Queen bed (5 × 6.5 ft)", category: "Bedroom", model: "bed", widthMm: 1650, depthMm: 2150, heightMm: 1000, clearanceMm: 600 },
  { sku: "BD-SINGLE", name: "Single bed (3.5 × 6.5 ft)", category: "Bedroom", model: "bed", widthMm: 1150, depthMm: 2050, heightMm: 900, clearanceMm: 600 },
  { sku: "BD-BEDSIDE", name: "Bedside table", category: "Bedroom", model: "bedside", widthMm: 450, depthMm: 400, heightMm: 500, clearanceMm: 0 },
  { sku: "BD-WARD-2", name: "Wardrobe, 2-door", category: "Bedroom", model: "wardrobe", widthMm: 1000, depthMm: 600, heightMm: 2100, clearanceMm: 600 },
  { sku: "BD-WARD-3", name: "Wardrobe, 3-door", category: "Bedroom", model: "wardrobe", widthMm: 1500, depthMm: 600, heightMm: 2100, clearanceMm: 600 },
  { sku: "BD-WARD-SL", name: "Sliding wardrobe, 2.4 m", category: "Bedroom", model: "wardrobe", widthMm: 2400, depthMm: 650, heightMm: 2400, clearanceMm: 500 },
  { sku: "BD-DRESSER", name: "Dressing table", category: "Bedroom", model: "dresser", widthMm: 900, depthMm: 450, heightMm: 1500, clearanceMm: 600 },

  // Study
  { sku: "ST-DESK", name: "Study desk", category: "Study", model: "desk", widthMm: 1200, depthMm: 600, heightMm: 750, clearanceMm: 750 },
  { sku: "ST-CHAIR", name: "Study chair", category: "Study", model: "chair", widthMm: 550, depthMm: 550, heightMm: 950, clearanceMm: 0 },
  { sku: "ST-SHELF", name: "Open shelf", category: "Study", model: "bookshelf", widthMm: 1200, depthMm: 350, heightMm: 1800, clearanceMm: 600 },

  // Kitchen
  { sku: "KT-BASE-600", name: "Base unit, 600", category: "Kitchen", model: "kitchen-base", widthMm: 600, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-BASE-900", name: "Base unit, 900", category: "Kitchen", model: "kitchen-base", widthMm: 900, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-SINK-1200", name: "Sink unit, 1200", category: "Kitchen", model: "kitchen-base", widthMm: 1200, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-HOB-900", name: "Hob unit, 900", category: "Kitchen", model: "kitchen-base", widthMm: 900, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-TALL-600", name: "Tall pantry unit", category: "Kitchen", model: "kitchen-tall", widthMm: 600, depthMm: 600, heightMm: 2100, clearanceMm: 900 },
  { sku: "KT-FRIDGE", name: "Refrigerator space", category: "Kitchen", model: "fridge", widthMm: 750, depthMm: 750, heightMm: 1800, clearanceMm: 900 },
  // Standard modular base units (600 deep incl. shutter; 850 high with 150 plinth and 20 top)
  { sku: "KT-BASE-300", name: "Base unit, 300 (bottle pull-out)", category: "Kitchen", model: "kitchen-base", widthMm: 300, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-BASE-450", name: "Base unit, 450", category: "Kitchen", model: "kitchen-base", widthMm: 450, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-BASE-750", name: "Base unit, 750 (drawers)", category: "Kitchen", model: "kitchen-base", widthMm: 750, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-BASE-1200", name: "Base unit, 1200", category: "Kitchen", model: "kitchen-base", widthMm: 1200, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-CORNER-900", name: "Corner unit, 900 × 900 (carousel)", category: "Kitchen", model: "kitchen-corner", widthMm: 900, depthMm: 900, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-CORNER-1000", name: "Blind corner unit, 1000", category: "Kitchen", model: "kitchen-corner", widthMm: 1000, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-SINKU-900", name: "Sink unit, 900 (single bowl)", category: "Kitchen", model: "kitchen-sink", widthMm: 900, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-SINKU-1200", name: "Sink unit, 1200 (bowl and drainer)", category: "Kitchen", model: "kitchen-sink", widthMm: 1200, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-HOBU-750", name: "Hob unit, 750 (3 burner)", category: "Kitchen", model: "kitchen-hob", widthMm: 750, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-HOBU-900", name: "Hob unit, 900 (4 burner)", category: "Kitchen", model: "kitchen-hob", widthMm: 900, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KT-OVEN-600", name: "Tall oven and microwave unit", category: "Kitchen", model: "oven-tall", widthMm: 600, depthMm: 600, heightMm: 2100, clearanceMm: 900 },
  { sku: "KT-TALL-450", name: "Tall pantry unit, 450", category: "Kitchen", model: "kitchen-tall", widthMm: 450, depthMm: 600, heightMm: 2100, clearanceMm: 900 },
  // Wall units (350 deep, 720 high, hung 1450 above the floor)
  { sku: "KW-WALL-300", name: "Wall unit, 300", category: "Kitchen wall units", model: "kitchen-wall", widthMm: 300, depthMm: 350, heightMm: 720, clearanceMm: 0 },
  { sku: "KW-WALL-450", name: "Wall unit, 450", category: "Kitchen wall units", model: "kitchen-wall", widthMm: 450, depthMm: 350, heightMm: 720, clearanceMm: 0 },
  { sku: "KW-WALL-600", name: "Wall unit, 600", category: "Kitchen wall units", model: "kitchen-wall", widthMm: 600, depthMm: 350, heightMm: 720, clearanceMm: 0 },
  { sku: "KW-WALL-900", name: "Wall unit, 900 (lift-up)", category: "Kitchen wall units", model: "kitchen-wall", widthMm: 900, depthMm: 350, heightMm: 720, clearanceMm: 0 },
  { sku: "KW-WALL-CNR", name: "Corner wall unit, 600 × 600", category: "Kitchen wall units", model: "kitchen-wall", widthMm: 600, depthMm: 600, heightMm: 720, clearanceMm: 0 },
  { sku: "KW-LOFT-900", name: "Loft unit, 900", category: "Kitchen wall units", model: "kitchen-wall", widthMm: 900, depthMm: 350, heightMm: 450, clearanceMm: 0 },
  { sku: "KW-SHELF-900", name: "Open wall shelf, 900", category: "Kitchen wall units", model: "open-shelf", widthMm: 900, depthMm: 250, heightMm: 300, clearanceMm: 0 },
  // Appliances
  { sku: "KA-CHIMNEY-900", name: "Chimney hood, 900", category: "Kitchen appliances", model: "chimney", widthMm: 900, depthMm: 500, heightMm: 900, clearanceMm: 0 },
  { sku: "KA-CHIMNEY-600", name: "Chimney hood, 600", category: "Kitchen appliances", model: "chimney", widthMm: 600, depthMm: 500, heightMm: 900, clearanceMm: 0 },
  { sku: "KA-FRIDGE-DD", name: "Double-door refrigerator", category: "Kitchen appliances", model: "fridge", widthMm: 900, depthMm: 750, heightMm: 1800, clearanceMm: 900 },
  { sku: "KA-DISHWASHER", name: "Dishwasher, 600", category: "Kitchen appliances", model: "dishwasher", widthMm: 600, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KA-WASHER", name: "Washing machine (front load)", category: "Kitchen appliances", model: "washing-machine", widthMm: 600, depthMm: 600, heightMm: 850, clearanceMm: 900 },
  { sku: "KA-MICROWAVE", name: "Microwave (counter-top)", category: "Kitchen appliances", model: "microwave", widthMm: 500, depthMm: 400, heightMm: 300, clearanceMm: 0 },
  // Props
  { sku: "KP-COUNTER-SET", name: "Counter set: canisters, board, kettle", category: "Kitchen props", model: "kitchen-props", widthMm: 800, depthMm: 350, heightMm: 300, clearanceMm: 0 },
  { sku: "KP-COUNTER-POTS", name: "Counter set: pots and utensil jar", category: "Kitchen props", model: "kitchen-props", widthMm: 600, depthMm: 350, heightMm: 250, clearanceMm: 0 },

  // Pooja, foyer, bath
  { sku: "PJ-UNIT", name: "Pooja unit", category: "Pooja & foyer", model: "pooja", widthMm: 900, depthMm: 450, heightMm: 1800, clearanceMm: 750 },
  { sku: "FY-SHOE", name: "Shoe rack", category: "Pooja & foyer", model: "shoe-rack", widthMm: 900, depthMm: 350, heightMm: 1000, clearanceMm: 500 },
  { sku: "FY-CONSOLE", name: "Console table", category: "Pooja & foyer", model: "side-table", widthMm: 1100, depthMm: 350, heightMm: 800, clearanceMm: 0 },
  { sku: "BT-VANITY", name: "Bathroom vanity", category: "Bath & utility", model: "vanity", widthMm: 800, depthMm: 500, heightMm: 850, clearanceMm: 600 },
  { sku: "UT-STORAGE", name: "Utility storage", category: "Bath & utility", model: "kitchen-tall", widthMm: 900, depthMm: 450, heightMm: 2000, clearanceMm: 600 },
];

export type FloorKind = "wood" | "tile" | "marble" | "athangudi" | "terracotta";

export type ThemePalette = {
  floor: { kind: FloorKind; base: string; accent: string };
  wall: string;
  wood: string;
  fabric: string;
  metal: string;
  accent: string;
};

export type SeedTheme = { slug: string; name: string; note: string; palette: ThemePalette };

export const seedThemes: SeedTheme[] = [
  {
    slug: "chettinad-heritage",
    name: "Chettinad Heritage",
    note: "Teak, red oxide, Athangudi tile",
    palette: { floor: { kind: "athangudi", base: "#a3472f", accent: "#3e5e4f" }, wall: "#f2ead8", wood: "#5b3a24", fabric: "#b9822f", metal: "#b8923f", accent: "#a3472f" },
  },
  {
    slug: "contemporary-indian",
    name: "Contemporary Indian",
    note: "Warm neutrals, cane, brass",
    palette: { floor: { kind: "wood", base: "#a9825a", accent: "#8a6440" }, wall: "#efe8dc", wood: "#7a5636", fabric: "#d9cdb8", metal: "#b8923f", accent: "#b9822f" },
  },
  {
    slug: "quiet-minimal",
    name: "Quiet Minimal",
    note: "Lime wash, oak, linen",
    palette: { floor: { kind: "tile", base: "#e4ded3", accent: "#cfc7b9" }, wall: "#f6f3ee", wood: "#c9b08e", fabric: "#e6e1d6", metal: "#3c3a36", accent: "#8a8579" },
  },
  {
    slug: "coastal-calm",
    name: "Coastal Calm",
    note: "Indigo, sea-salt, rattan",
    palette: { floor: { kind: "terracotta", base: "#c98a62", accent: "#b57651" }, wall: "#eef1f0", wood: "#a07f5a", fabric: "#2f4a6b", metal: "#c7a77a", accent: "#8fa7b8" },
  },
];
