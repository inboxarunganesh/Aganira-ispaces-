/**
 * Reading a builder's floor plan: room sizes written on the drawing (e.g.
 * "BEDROOM-1 12'0"X11'0"") give the scale, and the drawn walls give each
 * room's outline. Everything here is pure geometry on image pixels so it runs
 * in the browser (and in tests); the text reading lives in plan-ocr.ts.
 *
 * Coordinates are plan-image pixels, as in lib/plan.ts.
 */
import { DEFAULT_DOOR_MM, DEFAULT_WINDOW_MM, newId, type Opening, type PlanData, type Pt, type Room, type RoomType, type StairFlight, type Wall } from "./plan";

export type Pixels = { width: number; height: number; data: Uint8ClampedArray };
export type Box = { x0: number; y0: number; x1: number; y1: number };

/* ------------------------------------------------------------ wall mask */

/**
 * Classifies the drawing's pixels:
 *  - wall: dark grey or black bands, thicker than a pen line but no thicker than a wall;
 *  - line: long, pen-thin dark lines (window frames, glass partitions, sliding doors).
 * Text, door arcs and furniture (too short, curved, coloured or too wide) are neither.
 */
export function wallMask(img: Pixels) {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const dark = new Uint8Array(n); // 2 = wall-dark, 1 = line-dark
  const lum = new Float32Array(n);
  const sat = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const mx = Math.max(r, g, b);
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    sat[i] = (mx - Math.min(r, g, b)) / (mx + 1);
  }
  // "Dark" is judged against the local background (an integral-image box mean), so phone photos
  // and faint or unevenly lit scans read as well as clean digital plans.
  const R = Math.max(12, Math.round(Math.min(w, h) / 50));
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += lum[y * w + x];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
    }
  }
  const localMean = (x: number, y: number) => {
    const x0 = Math.max(0, x - R);
    const y0 = Math.max(0, y - R);
    const x1 = Math.min(w, x + R + 1);
    const y1 = Math.min(h, y + R + 1);
    const sum = integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
    return sum / ((x1 - x0) * (y1 - y0));
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (sat[i] >= 0.3) continue;
      // A clean plan's paper (about 240) gives the usual cut-offs (125 wall, 140 line); greyer paper lowers them.
      const bg = Math.max(localMean(x, y), 120);
      dark[i] = lum[i] < Math.min(125, bg * 0.75) ? 2 : lum[i] < Math.min(140, bg * 0.85) ? 1 : 0;
    }
  const runs = (level: number) => {
    const hRun = new Uint16Array(n);
    const vRun = new Uint16Array(n);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; ) {
        if (dark[y * w + x] < level) {
          x++;
          continue;
        }
        let e = x;
        while (e < w && dark[y * w + e] >= level) e++;
        for (let k = x; k < e; k++) hRun[y * w + k] = Math.min(e - x, 65535);
        x = e;
      }
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; ) {
        if (dark[y * w + x] < level) {
          y++;
          continue;
        }
        let e = y;
        while (e < h && dark[e * w + x] >= level) e++;
        for (let k = y; k < e; k++) vRun[k * w + x] = Math.min(e - y, 65535);
        y = e;
      }
    return { hRun, vRun };
  };
  // Walls are drawn noticeably thicker than pen lines (counter edges, wardrobe fronts).
  const minT = Math.max(4, Math.round(Math.min(w, h) / 300));
  const maxT = Math.max(12, Math.round(Math.min(w, h) / 55));
  const minLine = Math.max(20, Math.round(Math.min(w, h) / 60));
  const maxLineT = minT + 1; // window frames and glass partitions are pen-thin
  const wallRuns = runs(2);
  const lineRuns = runs(1);
  const mask = new Uint8Array(n); // 2 = wall, 1 = line
  for (let i = 0; i < n; i++) {
    if (dark[i] === 2) {
      const thin = Math.min(wallRuns.hRun[i], wallRuns.vRun[i]);
      const long = Math.max(wallRuns.hRun[i], wallRuns.vRun[i]);
      if (thin >= minT && thin <= maxT && long >= thin * 2.5) {
        mask[i] = 2;
        continue;
      }
    }
    if (dark[i]) {
      const thin = Math.min(lineRuns.hRun[i], lineRuns.vRun[i]);
      const long = Math.max(lineRuns.hRun[i], lineRuns.vRun[i]);
      if (thin <= maxLineT && long >= minLine) mask[i] = 1;
    }
  }
  // Stair treads are evenly spaced parallel lines: find them first so they aren't mistaken for walls.
  const flights = findFlights(dark, lineRuns, w, h, maxLineT);
  for (const f of flights) {
    const pad = 3;
    for (let y = Math.ceil(f.box.y0) + pad; y < f.box.y1 - pad; y++)
      for (let x = Math.ceil(f.box.x0) + pad; x < f.box.x1 - pad; x++) if (mask[y * w + x] === 1) mask[y * w + x] = 0;
  }
  fillDoubleLineWalls(mask, lineRuns, w, h, minLine, maxT, flights);
  return { mask, width: w, height: h, maxT, flights };
}

/** A run of stair treads found on the drawing, in image pixels. `alongY`: the stair climbs up or down the page. */
export type Flight = { box: Box; alongY: boolean; count: number };

/**
 * Finds stair flights: four or more thin parallel lines of the same length, ends aligned and
 * evenly spaced (solid or dashed, as the flight above the cut line is drawn).
 */
function findFlights(dark: Uint8Array, runs: { hRun: Uint16Array; vRun: Uint16Array }, w: number, h: number, maxLineT: number): Flight[] {
  const minLen = Math.max(40, Math.round(Math.min(w, h) / 32));
  const maxLen = Math.round(Math.min(w, h) / 4);
  const gapMax = Math.max(6, Math.round(Math.min(w, h) / 200));
  type Seg = { pos: number; from: number; to: number };
  const segments = (horizontal: boolean) => {
    const out: Seg[] = [];
    const A = horizontal ? h : w;
    const B = horizontal ? w : h;
    // Thin-line pixels running this way.
    const across = horizontal ? runs.vRun : runs.hRun;
    const along = horizontal ? runs.hRun : runs.vRun;
    const line = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) line[i] = dark[i] > 0 && across[i] <= maxLineT + 1 && along[i] >= 3 ? 1 : 0;
    for (let a = 0; a < A; a++) {
      let b = 0;
      const ok = horizontal ? (bb: number) => line[a * w + bb] === 1 : (bb: number) => line[bb * w + a] === 1;
      while (b < B) {
        if (!ok(b)) {
          b++;
          continue;
        }
        let e = b;
        let covered = 0;
        let gap = 0;
        let last = b;
        for (let k = b; k < B && gap <= gapMax; k++) {
          if (ok(k)) {
            covered++;
            gap = 0;
            last = k;
          } else gap++;
        }
        e = last;
        const len = e - b + 1;
        if (len >= minLen && len <= maxLen && covered / len >= 0.5) out.push({ pos: a, from: b, to: e });
        b = e + 1;
      }
    }
    // A line a few pixels thick shows in several rows: keep one per line.
    const merged: Seg[] = [];
    for (const sg of out.sort((p, q) => p.pos - q.pos || p.from - q.from)) {
      const m = merged.find((o) => sg.pos - o.pos <= 3 && Math.abs(o.from - sg.from) <= 4 && Math.abs(o.to - sg.to) <= 4);
      if (m) m.pos = (m.pos + sg.pos) / 2;
      else merged.push({ ...sg });
    }
    return merged;
  };
  const flights: Flight[] = [];
  for (const horizontal of [true, false]) {
    const segs = segments(horizontal);
    const used = new Set<Seg>();
    for (const s0 of segs) {
      if (used.has(s0)) continue;
      const len = s0.to - s0.from;
      const tol = Math.max(5, len * 0.07);
      const same = segs.filter((o) => o !== s0 && !used.has(o) && o.pos > s0.pos && Math.abs(o.from - s0.from) <= tol && Math.abs(o.to - s0.to) <= tol);
      const chain = [s0];
      let spacing = 0;
      let skipped = 0;
      for (const o of same) {
        const d = o.pos - chain[chain.length - 1].pos;
        if (d < 6) continue;
        if (!spacing) {
          // Treads (250-300 mm) are a quarter to a third of the stair's width.
          if (d > len * 0.38 || d < len * 0.12) break;
          spacing = d;
          chain.push(o);
        } else if (Math.abs(d - spacing) <= spacing * 0.15) chain.push(o);
        // One tread hidden behind the arrow or a label.
        else if (Math.abs(d - spacing * 2) <= spacing * 0.25 && !skipped) {
          skipped = 1;
          chain.push(o);
        } else if (d > spacing * 2.25) break;
      }
      if (chain.length + skipped < 4) continue;
      chain.forEach((c) => used.add(c));
      const from = Math.min(...chain.map((c) => c.from));
      const to = Math.max(...chain.map((c) => c.to));
      const p0 = chain[0].pos;
      const p1 = chain[chain.length - 1].pos;
      // Treads drawn across the page climb along it.
      flights.push({ box: horizontal ? { x0: from, x1: to, y0: p0, y1: p1 } : { x0: p0, x1: p1, y0: from, y1: to }, alongY: horizontal, count: chain.length + skipped });
    }
  }
  return flights;
}

/**
 * CAD and hand-drawn plans draw a wall as two parallel thin lines. Finds the
 * spacing most often seen between parallel long lines (the wall thickness) and
 * fills between each such pair, so those walls become solid like printed ones.
 * Leaves the mask alone when the drawing has no such pattern (brochure plans).
 */
function fillDoubleLineWalls(mask: Uint8Array, runs: { hRun: Uint16Array; vRun: Uint16Array }, w: number, h: number, minLine: number, maxT: number, flights: Flight[] = []) {
  // Never fill across a stair (its treads are evenly spaced lines too).
  const stair = new Uint8Array(w * h);
  for (const f of flights)
    for (let y = Math.max(0, Math.floor(f.box.y0) - 2); y <= Math.min(h - 1, f.box.y1 + 2); y++)
      for (let x = Math.max(0, Math.floor(f.box.x0) - 2); x <= Math.min(w - 1, f.box.x1 + 2); x++) stair[y * w + x] = 1;
  const vLine = (i: number) => mask[i] === 1 && runs.vRun[i] >= minLine && !stair[i];
  const hLine = (i: number) => mask[i] === 1 && runs.hRun[i] >= minLine && !stair[i];
  const maxGap = Math.round(maxT * 1.4);
  const hist = new Float64Array(maxGap + 1);
  // Gaps between neighbouring vertical lines along each row, and horizontal lines down each column.
  const scan = (count: number, len: number, at: (a: number, b: number) => number, isLine: (i: number) => boolean, visit: (a: number, from: number, to: number) => void) => {
    for (let a = 0; a < count; a++) {
      let lastEnd = -1;
      let b = 0;
      while (b < len) {
        if (!isLine(at(a, b))) {
          b++;
          continue;
        }
        let e = b;
        while (e < len && isLine(at(a, e))) e++;
        if (lastEnd >= 0) visit(a, lastEnd, b);
        lastEnd = e - 1;
        b = e;
      }
    }
  };
  const rowAt = (y: number, x: number) => y * w + x;
  const colAt = (x: number, y: number) => y * w + x;
  const tally = (_: number, from: number, to: number) => {
    const gap = to - from - 1;
    if (gap >= 3 && gap <= maxGap) hist[gap]++;
  };
  scan(h, w, rowAt, vLine, tally);
  scan(w, h, colAt, hLine, tally);
  // The main walls are the commonest spacing; partitions are about half that (9" and 4.5" walls),
  // and very close pairs are heavy single lines. Wider spacings (setbacks, plot lines) are never filled.
  const score = (d: number) => hist[d] + ((hist[d - 1] ?? 0) + (hist[d + 1] ?? 0)) * 0.5;
  const minCount = Math.max(60, (w + h) * 0.12);
  let main = 0;
  for (let d = 8; d <= maxGap; d++) if (!main || score(d) > score(main)) main = d;
  if (!main || hist[main] < minCount) return;
  let partition = 0;
  for (let d = Math.max(6, Math.round(main * 0.3)); d <= Math.round(main * 0.65); d++) if (!partition || score(d) > score(partition)) partition = d;
  const peaks = [main, ...(partition && hist[partition] >= minCount * 0.4 ? [partition] : [])];
  const fits = (gap: number) => (gap >= 3 && gap <= 7) || peaks.some((g) => gap >= Math.floor(g * 0.75) && gap <= Math.ceil(g * 1.3));
  scan(h, w, rowAt, vLine, (y, from, to) => {
    if (fits(to - from - 1)) for (let x = from; x <= to; x++) mask[y * w + x] = 2;
  });
  scan(w, h, colAt, hLine, (x, from, to) => {
    if (fits(to - from - 1)) for (let y = from; y <= to; y++) mask[y * w + x] = 2;
  });
}

export type WallMask = ReturnType<typeof wallMask>;

const at = (m: WallMask, x: number, y: number) => {
  const xi = Math.round(x);
  const yi = Math.round(y);
  return xi >= 0 && yi >= 0 && xi < m.width && yi < m.height ? m.mask[yi * m.width + xi] : 0;
};

type Dir = "left" | "right" | "up" | "down";
const step: Record<Dir, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

type Stop = { d: number; thick: boolean; t: number };

/** Every line a ray crosses, nearest first, up to and including the first solid wall. */
function ray(m: WallMask, from: Pt, dir: Dir, max: number): Stop[] {
  const [dx, dy] = step[dir];
  const stops: Stop[] = [];
  let d = 1;
  while (d < max && stops.length < 6) {
    const v = at(m, from.x + dx * d, from.y + dy * d);
    if (!v) {
      d++;
      continue;
    }
    let t = 0;
    let thick = false;
    while (t < 80 && at(m, from.x + dx * (d + t), from.y + dy * (d + t))) {
      if (at(m, from.x + dx * (d + t), from.y + dy * (d + t)) === 2) thick = true;
      t++;
    }
    stops.push({ d, thick, t });
    if (thick) break;
    d += t + 1;
  }
  return stops;
}

const median = (v: number[]) => {
  if (!v.length) return NaN;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** A place where many rays from one side stop: its distance, share of rays, and whether it is a solid wall. */
export type SideStop = { d: number; support: number; thick: number; t: number };

/** Groups the stops of many rays into the lines they have in common. */
function sideStops(rays: Stop[][]): SideStop[] {
  const all = rays.flat().sort((a, b) => a.d - b.d);
  const groups: Stop[][] = [];
  for (const s of all) {
    const g = groups[groups.length - 1];
    if (g && s.d - g[g.length - 1].d <= 3) g.push(s);
    else groups.push([s]);
  }
  return groups
    .map((g) => ({
      d: median(g.map((s) => s.d)),
      support: Math.min(1, g.length / rays.length),
      thick: g.filter((s) => s.thick).length / g.length,
      t: median(g.filter((s) => s.thick).map((s) => s.t)) || median(g.map((s) => s.t)),
    }))
    .filter((g) => g.support >= 0.15);
}

/** A solid wall, even if a door lets some rays through it. */
const isWall = (s: SideStop) => s.thick >= 0.5 && s.support >= 0.2;

/**
 * The default edge for one side: the nearest stop that is at least partly solid wall
 * (a wall with a window in it still counts), else a line most rays stop at (a
 * fully glazed side). Partitions and counters inside the room are passed over here;
 * matching the written size later can still choose them.
 */
function pickStop(stops: SideStop[]) {
  return stops.find((s) => s.thick >= 0.3 && s.support >= 0.2) ?? stops.find((s) => s.support >= 0.6) ?? stops[0];
}

export type Edge = {
  /** Absolute x (left/right) or y (up/down) of the room-side face of the line. */
  pos: number;
  /** Line thickness in px. */
  t: number;
  /** A solid wall rather than a pen line. */
  wall: boolean;
  /** Share of rays that stopped here. */
  support: number;
  /** Solid walls between the label and this edge, each weighted by how many rays saw it (a faint line counts little). */
  crossed: number;
};

export type FoundRoom = {
  /** Best guess before the scale is known: the nearest solid wall on each side. */
  box: Box;
  /** Wall thickness on each side of `box`, in px. */
  walls: Record<Dir, number>;
  /** Every line found on each side, nearest first, for matching the written size. */
  edges: Record<Dir, Edge[]>;
  /** Where the label is; a room's label sits nearer its walls than its open side. */
  seed: Pt;
};

/**
 * Finds the rectangle of open floor around `seed` (usually the room's label):
 * rays are cast to the surrounding walls from many points and grouped, so door
 * gaps and furniture in the way don't throw the result. Every line met on each
 * side is kept so the written size can pick between, say, a glass partition and
 * the wall behind it.
 */
export function findRoom(m: WallMask, seed: Pt, label?: Box): FoundRoom | null {
  // Rooms are never more than half the drawing across.
  const max = Math.round(Math.max(m.width, m.height) / 2);
  // Cast the first rays well beyond the label so a door right next to it doesn't let them all escape.
  const lw = label ? label.x1 - label.x0 : 40;
  const lh = label ? label.y1 - label.y0 : 40;
  const along = (c: number, spread: number, k: number) => Array.from({ length: k }, (_, i) => c - spread + (2 * spread * i) / (k - 1));

  let found: { box: Box; walls: Record<Dir, number> } | null = null;
  const pool: Record<Dir, (SideStop & { pos: number })[]> = { left: [], right: [], up: [], down: [] };
  let cx = seed.x;
  let cy = seed.y;
  let sx = Math.max(15, lw * 0.75, lh * 0.75);
  let sy = Math.max(15, lh * 1.5, lw * 0.5);
  for (let pass = 0; pass < 3; pass++) {
    const side = (dir: Dir, starts: Pt[]) => sideStops(starts.map((p) => ray(m, p, dir, max)));
    const st = {
      up: side("up", along(cx, sx, 17).map((x) => ({ x, y: cy }))),
      down: side("down", along(cx, sx, 17).map((x) => ({ x, y: cy }))),
      left: side("left", along(cy, sy, 17).map((y) => ({ x: cx, y }))),
      right: side("right", along(cy, sy, 17).map((y) => ({ x: cx, y }))),
    };
    if (!st.up.length || !st.down.length || !st.left.length || !st.right.length) break;
    pool.left.push(...st.left.map((q) => ({ ...q, pos: cx - q.d + 1 })));
    pool.right.push(...st.right.map((q) => ({ ...q, pos: cx + q.d - 1 })));
    pool.up.push(...st.up.map((q) => ({ ...q, pos: cy - q.d + 1 })));
    pool.down.push(...st.down.map((q) => ({ ...q, pos: cy + q.d - 1 })));
    const u = pickStop(st.up);
    const d = pickStop(st.down);
    const l = pickStop(st.left);
    const r = pickStop(st.right);
    const box = { x0: cx - l.d + 1, x1: cx + r.d - 1, y0: cy - u.d + 1, y1: cy + d.d - 1 };
    // Later passes cast more rays through doorways; never let a side move out past a wall already found.
    if (found) {
      const p = found.box;
      box.x0 = Math.max(box.x0, p.x0 - 4);
      box.x1 = Math.min(box.x1, p.x1 + 4);
      box.y0 = Math.max(box.y0, p.y0 - 4);
      box.y1 = Math.min(box.y1, p.y1 + 4);
    }
    // The room must still contain its label; otherwise the rays have wandered into a neighbour.
    if (seed.x < box.x0 || seed.x > box.x1 || seed.y < box.y0 || seed.y > box.y1) break;
    found = { box, walls: { left: l.t, right: r.t, up: u.t, down: d.t } };
    // Next pass: cast from the middle of the room across most of its width and height.
    cx = (box.x0 + box.x1) / 2;
    cy = (box.y0 + box.y1) / 2;
    sx = ((box.x1 - box.x0) / 2) * 0.8;
    sy = ((box.y1 - box.y0) / 2) * 0.8;
  }
  if (!found || found.box.x1 - found.box.x0 < 8 || found.box.y1 - found.box.y0 < 8) return null;

  // Merge the lines seen in every pass, keep those on the far side of the label, and count the walls crossed to reach each.
  const edges = {} as Record<Dir, Edge[]>;
  for (const dir of ["left", "right", "up", "down"] as const) {
    const sign = dir === "left" || dir === "up" ? -1 : 1;
    const origin = dir === "left" || dir === "right" ? seed.x : seed.y;
    const list = pool[dir].filter((q) => (q.pos - origin) * sign > 0).sort((a, b) => (a.pos - b.pos) * sign);
    const merged: Edge[] = [];
    for (const q of list) {
      const last = merged[merged.length - 1];
      if (last && Math.abs(q.pos - last.pos) <= 3) {
        last.support = Math.max(last.support, q.support);
        last.wall = last.wall || isWall(q);
        continue;
      }
      merged.push({ pos: q.pos, t: q.t, wall: isWall(q), support: q.support, crossed: 0 });
    }
    let walls = 0;
    for (const e of merged) {
      e.crossed = walls;
      if (e.wall) walls += e.support;
    }
    edges[dir] = merged;
  }
  return { ...found, edges, seed };
}

/* ---------------------------------------------------------- written sizes */

/** One way of reading a written length, in millimetres; `sure` when it had explicit feet/inch marks. */
type Reading = { mm: number; sure: boolean };

const FT = 304.8;
const IN = 25.4;

/** Possible readings of one side of a size such as 12'0", 12'-6", 120 (OCR dropped the marks) or 3.6 m. */
function readSide(raw: string): Reading[] {
  const s = raw.trim();
  if (!s) return [];
  const ftIn = s.match(/^(\d{1,3})\s*'\s*-?\s*(\d{1,2}(?:\.\d+)?)?\s*"?$/);
  if (ftIn) {
    const inch = ftIn[2] ? Number(ftIn[2]) : 0;
    if (inch < 12) return [{ mm: Number(ftIn[1]) * FT + inch * IN, sure: true }];
  }
  const metres = s.match(/^(\d{1,2}[.,]\d{1,3})\s*M?$/);
  if (metres) return [{ mm: Number(metres[1].replace(",", ".")) * 1000, sure: true }];
  const digits = s.replace(/[^0-9]/g, "");
  if (!digits || digits.length > 4) return [];
  // Unmarked digits are often misread (1 and 7 look alike in plan fonts); try both.
  const variants = new Set([digits, digits.replace(/7/g, "1"), digits.replace(/1/g, "7")]);
  if (variants.size > 1) return [...variants].flatMap((d) => readDigits(d)).filter((r, i, all) => all.findIndex((q) => Math.abs(q.mm - r.mm) < 1) === i);
  return readDigits(digits);
}

function readDigits(digits: string): Reading[] {
  const out: Reading[] = [];
  const n = Number(digits);
  if (digits.length === 4 && n >= 600) out.push({ mm: n, sure: false }); // millimetres
  if (n > 0 && n <= 35) out.push({ mm: n * FT, sure: false }); // whole feet (rooms are rarely wider)
  if (digits.length >= 2) {
    const inch = Number(digits.slice(-1));
    out.push({ mm: Number(digits.slice(0, -1)) * FT + inch * IN, sure: false });
  }
  if (digits.length >= 3) {
    const inch = Number(digits.slice(-2));
    if (inch < 12) out.push({ mm: Number(digits.slice(0, -2)) * FT + inch * IN, sure: false });
  }
  return out.filter((r) => r.mm >= 600 && r.mm <= 20000);
}

export type WrittenSize = { text: string; a: Reading[]; b: Reading[] };

/**
 * Finds a written room size such as 12'0"X11'0" in OCR text, tolerating the
 * usual misreadings (O for 0, ’ for ').
 */
export function parseWrittenSize(text: string): WrittenSize | null {
  const t = text
    .toUpperCase()
    .replace(/[’‘`´′]/g, "'")
    .replace(/[”“″]/g, '"')
    .replace(/''/g, '"');
  for (const raw of t.split(/\n/)) {
    // A "|" standing apart is a wall line picked up beside the label, not a 1.
    const line = raw.replace(/(^|\s)[|\[\]{}]+(?=\s|$)/g, " ");
    const m = line.match(/([0-9OQDIL|SB][0-9OQDIL|SB'"\-.,\s]{0,10})\s*[X×*+]\s*([0-9OQDIL|SB][0-9OQDIL|SB'"\-.,\s]{0,10})/);
    if (!m) continue;
    const fix = (s: string) => s.replace(/[OQD]/g, "0").replace(/[IL|]/g, "1").replace(/S/g, "5").replace(/B/g, "8");
    const a = readSide(fix(m[1]));
    const b = readSide(fix(m[2]));
    if (a.length && b.length) return { text: `${m[1].trim()} × ${m[2].trim()}`, a, b };
  }
  return null;
}

/** Formats millimetres as feet and inches, e.g. 12′ 6″. */
export function feetInches(mm: number) {
  const totalIn = Math.round(mm / IN);
  return `${Math.floor(totalIn / 12)}′ ${totalIn % 12}″`;
}

/* ------------------------------------------------------------ room names */

const typeWords: [RegExp, RoomType][] = [
  [/BED|BR\b/, "bedroom"],
  [/TOILET|BATH|WC|W\.C|WASH/, "bathroom"],
  [/KITCHEN/, "kitchen"],
  [/DINING/, "dining"],
  [/LIVING|DRAWING|HALL|LOUNGE|FAMILY/, "living"],
  [/BALCONY|SIT ?OUT|DECK|TERRACE/, "balcony"],
  [/FOYER|ENTRANCE|LOBBY/, "foyer"],
  [/POOJA|PUJA|PRAYER/, "pooja"],
  [/STUDY|OFFICE|LIBRARY/, "study"],
  [/UTILITY|WASH AREA|SERVICE|LAUNDRY|DRY/, "utility"],
  [/STORE|STORAGE/, "store"],
  [/PARKING|GARAGE|CAR ?PORCH|CAR ?PARK|STILT/, "parking"],
  [/STAIR|STAIRCASE|STAIRS/, "staircase"],
];

/** Words that, with a size next to them, mark a room label. */
export const roomWord = /BED|TOILET|BATH|KITCHEN|DINING|LIVING|DRAWING|HALL|LOUNGE|BALCONY|SIT ?OUT|FOYER|ENTRANCE|POOJA|PUJA|STUDY|UTILITY|STORE|DRESS|WARD|ROOM|TERRACE|DECK|PANTRY|GUEST|KIDS|MASTER|M\.?\s?BED|FAMILY|OFFICE|LAUNDRY|WASH|PARKING|GARAGE|CAR ?PARK|STILT|PORCH|VERANDAH|CORRIDOR|PASSAGE|LOBBY|STAIR|LIFT/;

export function roomTypeFor(name: string): RoomType {
  const n = name.toUpperCase();
  // "Living/Dining" is a living room.
  if (/LIVING/.test(n)) return "living";
  return typeWords.find(([re]) => re.test(n))?.[1] ?? "other";
}

/** "M.BEDROOM" → "M. Bedroom", "BEDROOM-1" → "Bedroom 1", "LIVING /DINING" → "Living / Dining". */
export function tidyName(raw: string) {
  return raw
    .trim()
    // Stray one- or two-letter fragments the reader picks up after a name ("LIVING /DINING TT").
    .replace(/(\s+(?!(?:RM|WC|BR|DR|LR)\b)[A-Za-z]{1,2})+$/i, "")
    .replace(/\s*\/\s*/g, " / ")
    .replace(/-(\d)/, " $1")
    .replace(/\.(?=\S)/g, ". ")
    .toLowerCase()
    .replace(/(^|[\s/-])([a-z])/g, (_, p, c) => p + c.toUpperCase())
    .replace(/\s+/g, " ")
    .slice(0, 60);
}

/* -------------------------------------------------- labels from text */

export type TextLine = { text: string; box: Box };

/**
 * Pairs each room name with the size written under it, from text lines with
 * positions (a PDF's own text layer, which is exact). A room named without a
 * size is kept too, so the designer can type its size.
 */
export function labelsFromText(lines: TextLine[]): Label[] {
  const names = lines.filter((l) => roomWord.test(l.text.toUpperCase()) && !parseWrittenSize(l.text));
  const sizes = lines.filter((l) => parseWrittenSize(l.text));
  const used = new Set<TextLine>();
  const labels: Label[] = [];
  for (const n of names) {
    const lh = n.box.y1 - n.box.y0;
    const cx = (n.box.x0 + n.box.x1) / 2;
    // The size line just below (or a name and size on one line, handled above by parse).
    const below = sizes
      .filter((sz) => !used.has(sz) && sz.box.y0 >= n.box.y0 && sz.box.y0 - n.box.y1 < lh * 2.2 && Math.abs((sz.box.x0 + sz.box.x1) / 2 - cx) < Math.max(n.box.x1 - n.box.x0, sz.box.x1 - sz.box.x0))
      .sort((a, b) => a.box.y0 - b.box.y0)[0];
    if (below) used.add(below);
    const box = below ? { x0: Math.min(n.box.x0, below.box.x0), y0: n.box.y0, x1: Math.max(n.box.x1, below.box.x1), y1: below.box.y1 } : n.box;
    labels.push({ name: n.text.trim(), size: below ? parseWrittenSize(below.text) : null, box });
  }
  // A line holding both a name and a size ("TOILET 8'0" X 5'3"").
  for (const l of sizes) if (!used.has(l) && roomWord.test(l.text.toUpperCase())) labels.push({ name: l.text.replace(/[\d'"xX×.\-\s]+$/, "").trim() || "Room", size: parseWrittenSize(l.text), box: l.box });
  return labels;
}

/* ---------------------------------------------------------- scale + plan */

export type Label = { name: string; size: WrittenSize | null; box: Box };

/** One room in the review list: what was read, and where it was found on the drawing. */
export type ReadRow = {
  id: string;
  name: string;
  type: RoomType;
  /** The size as typed or read, e.g. 12'0" × 11'0". */
  sizeText: string;
  size: WrittenSize | null;
  /** Where the label (or the designer's click) is. */
  seed: Pt;
  found: FoundRoom | null;
  include: boolean;
};

/** A row once the scale is solved: its rectangle and how well it matches the written size. */
export type SolvedRow = ReadRow & {
  box: Box | null;
  walls: Record<Dir, number> | null;
  sizeMm: { x: number; y: number } | null;
  /** The room's size as drawn, at the solved scale. */
  drawnMm: { x: number; y: number } | null;
  /** Largest difference between drawn and written size (0.04 = 4%), or null without a size. */
  err: number | null;
  open: boolean;
  status: "ok" | "check" | "nosize" | "notfound";
};

/** Builds review rows from the labels read off the plan. */
export function rowsFromLabels(labels: Label[], m: WallMask): ReadRow[] {
  const rows: ReadRow[] = [];
  for (const l of labels) {
    const seed = { x: (l.box.x0 + l.box.x1) / 2, y: (l.box.y0 + l.box.y1) / 2 };
    const found = findRoom(m, seed, l.box);
    const name = tidyName(l.name);
    // Two labels in one space (e.g. "LIVING" and "DINING" written separately) make one room.
    const dup = found && rows.find((r) => r.found && overlap(r.found.box, found.box) > 0.7);
    rows.push({ id: newId(), name, type: roomTypeFor(name), sizeText: l.size?.text ?? "", size: l.size, seed, found, include: !dup });
  }
  return rows;
}

/** A room the reader missed, added by clicking inside it. */
export function rowAt(m: WallMask, p: Pt, index: number): ReadRow {
  return { id: newId(), name: `Room ${index}`, type: "other", sizeText: "", size: null, seed: p, found: findRoom(m, p), include: true };
}

function overlap(a: Box, b: Box) {
  const w = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const h = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const area = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
  return area > 0 ? (w * h) / area : 0;
}

/**
 * Solves the scale from every included room with a size, then places each room.
 * With `useWritten`, each room is sized exactly as written on the plan, centred
 * where it is drawn: brochure drawings are rarely exactly to scale, and the
 * written sizes are what the client was sold.
 */
export function solveRows(rows: ReadRow[], useWritten = true): { mmPerPx: number | null; fitted: number; rows: SolvedRow[] } {
  const usable = rows.filter((r) => r.include && r.found);
  const solution = solveRooms(usable.map((r) => ({ found: r.found!, size: r.size })));
  const mmPx = solution?.mmPerPx ?? null;
  return {
    mmPerPx: mmPx,
    fitted: solution?.fitted ?? 0,
    rows: rows.map((r) => {
      if (!r.found) return { ...r, box: null, walls: null, sizeMm: null, drawnMm: null, err: null, open: false, status: "notfound" as const };
      const fit = mmPx && r.size ? fitRoom(r.found, r.size, mmPx) : null;
      if (fit && fit.err <= 0.12) {
        let box = fit.box;
        if (useWritten && mmPx) {
          const cx = (box.x0 + box.x1) / 2;
          const cy = (box.y0 + box.y1) / 2;
          const hw = fit.sizeMm.x / mmPx / 2;
          const hh = fit.sizeMm.y / mmPx / 2;
          box = { x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh };
        }
        return { ...r, box, walls: fit.walls, sizeMm: fit.sizeMm, drawnMm: { x: (fit.box.x1 - fit.box.x0) * mmPx!, y: (fit.box.y1 - fit.box.y0) * mmPx! }, err: fit.err, open: fit.open, status: fit.err <= 0.07 && !fit.open ? ("ok" as const) : ("check" as const) };
      }
      const drawnMm = mmPx ? { x: (r.found.box.x1 - r.found.box.x0) * mmPx, y: (r.found.box.y1 - r.found.box.y0) * mmPx } : null;
      return { ...r, box: r.found.box, walls: r.found.walls, sizeMm: null, drawnMm, err: null, open: false, status: r.size ? ("check" as const) : ("nosize" as const) };
    }),
  };
}

type AxisFit = { a: Edge | null; b: Edge | null; lo: number; hi: number; err: number; score: number; open?: boolean };

/**
 * Best pair of edges on one axis for a wanted length; crossing solid walls costs,
 * pen lines are free. A side open to the next space (a foyer off the living room)
 * has no line to find, so as a last resort one side is placed from the written
 * length, measured from the nearest wall opposite.
 */
function fitAxis(lo: Edge[], hi: Edge[], wantMm: number, mmPx: number, seed: number): AxisFit | null {
  let best: AxisFit | null = null;
  let close: AxisFit | null = null;
  for (const a of lo)
    for (const b of hi) {
      const err = Math.abs((b.pos - a.pos) * mmPx - wantMm) / wantMm;
      if (err > 0.25) continue;
      const score = err + 0.15 * (a.crossed + b.crossed) + 0.02 * (2 - a.support - b.support);
      const fit = { a, b, lo: a.pos, hi: b.pos, err, score };
      if (!best || score < best.score) best = fit;
      // Real walls that match the written size beat everything else, even past furniture drawn like walls.
      // (Less than two solid walls crossed per side: a wardrobe and a bed end, never a run of rooms.)
      if (err <= 0.06 && a.crossed <= 1.6 && b.crossed <= 1.6 && (!close || score < close.score)) close = fit;
    }
  if (close) return close;
  const len = wantMm / mmPx;
  const near = (edges: Edge[]) => edges.find((e) => e.wall && e.crossed < 0.5);
  const a = near(lo);
  const b = near(hi);
  const open: AxisFit[] = [];
  // Measure from whichever wall the label is nearer; the far wall must be beyond the written length.
  if (a && b && b.pos - a.pos > len * 1.08 && seed - a.pos <= b.pos - seed) open.push({ a, b: { ...a, pos: a.pos + len, wall: false }, lo: a.pos, hi: a.pos + len, err: 0, score: 0.12, open: true });
  if (a && b && b.pos - a.pos > len * 1.08 && seed - a.pos > b.pos - seed) open.push({ a: { ...b, pos: b.pos - len, wall: false }, b, lo: b.pos - len, hi: b.pos, err: 0, score: 0.12, open: true });
  for (const o of open) if (!best || o.score < best.score) best = o;
  return best;
}

export type RoomFit = {
  box: Box;
  walls: Record<Dir, number>;
  sizeMm: { x: number; y: number };
  err: number;
  /** One side had no line and was placed from the written size. */
  open: boolean;
};

/** Fits one room's written size at a given scale, trying both orientations and every reading. */
export function fitRoom(f: FoundRoom, size: WrittenSize, mmPx: number): RoomFit | null {
  let best: (RoomFit & { score: number }) | null = null;
  for (const ra of size.a)
    for (const rb of size.b)
      for (const [wx, wy] of [
        [ra.mm, rb.mm],
        [rb.mm, ra.mm],
      ]) {
        const x = fitAxis(f.edges.left, f.edges.right, wx, mmPx, f.seed.x);
        const y = fitAxis(f.edges.up, f.edges.down, wy, mmPx, f.seed.y);
        if (!x || !y) continue;
        // Readings without explicit feet/inch marks are guesses; prefer the sure ones.
        const score = x.score + y.score + (ra.sure ? 0 : 0.01) + (rb.sure ? 0 : 0.01);
        if (!best || score < best.score)
          best = {
            box: { x0: x.lo, x1: x.hi, y0: y.lo, y1: y.hi },
            walls: { left: x.a!.t, right: x.b!.t, up: y.a!.t, down: y.b!.t },
            sizeMm: { x: wx, y: wy },
            err: Math.max(x.err, y.err),
            open: !!(x.open || y.open),
            score,
          };
      }
  return best;
}

/**
 * Works out millimetres per pixel and each room's outline together: every
 * pairing of a room's possible edges with its written size suggests a scale, and
 * the scale at which the most rooms fit within 5% wins.
 */
export function solveRooms(rooms: { found: FoundRoom; size: WrittenSize | null }[]) {
  const candidates: number[] = [];
  for (const { found, size } of rooms) {
    if (!size) continue;
    for (const r of [...size.a, ...size.b])
      for (const [lo, hi] of [
        [found.edges.left, found.edges.right],
        [found.edges.up, found.edges.down],
      ])
        for (const a of lo) for (const b of hi) if (b.pos - a.pos > 8 && a.crossed + b.crossed <= 1) candidates.push(r.mm / (b.pos - a.pos));
  }
  let best: { mmPx: number; fits: number; score: number } | null = null;
  for (const mmPx of candidates) {
    let fits = 0;
    let score = 0;
    for (const { found, size } of rooms) {
      if (!size) continue;
      const f = fitRoom(found, size, mmPx);
      if (f && !f.open && f.err <= 0.05) {
        fits++;
        score += f.err;
      }
    }
    if (!best || fits > best.fits || (fits === best.fits && score < best.score)) best = { mmPx, fits, score };
  }
  if (!best || best.fits === 0) return null;
  // Refine: the scale implied by every room that fits, then refit once.
  const implied: number[] = [];
  for (const { found, size } of rooms) {
    if (!size) continue;
    const f = fitRoom(found, size, best.mmPx);
    if (f && !f.open && f.err <= 0.05) implied.push(f.sizeMm.x / (f.box.x1 - f.box.x0), f.sizeMm.y / (f.box.y1 - f.box.y0));
  }
  const mmPx = median(implied);
  return {
    mmPerPx: mmPx,
    fitted: best.fits,
    rooms: rooms.map(({ found, size }) => {
      const f = size ? fitRoom(found, size, mmPx) : null;
      return f && f.err <= 0.12 ? f : null;
    }),
  };
}

/**
 * Turns read rooms into plan data: rooms as rectangles, walls centred on the
 * drawn walls (shared walls merged), and doors and windows where the drawn
 * walls have gaps.
 */
/**
 * Stair flights from the treads found on the drawing, in climbing order: the first is the one
 * nearest the "UP" mark (when there is one), and each next flight starts where the last one ended.
 * Rejects line patterns whose spacing isn't a real tread (200-380 mm) or width a real stair.
 */
export function stairsFrom(flights: Flight[], mmPx: number, upHint: Pt | null = null): StairFlight[] {
  type F = { ends: [Pt, Pt]; widthMm: number; steps: number };
  const real: F[] = [];
  for (const f of flights) {
    const { box } = f;
    const length = f.alongY ? box.y1 - box.y0 : box.x1 - box.x0;
    const width = f.alongY ? box.x1 - box.x0 : box.y1 - box.y0;
    const treadMm = (length / Math.max(1, f.count - 1)) * mmPx;
    const widthMm = width * mmPx;
    if (treadMm < 200 || treadMm > 380 || widthMm < 600 || widthMm > 3000) continue;
    const cx = (box.x0 + box.x1) / 2;
    const cy = (box.y0 + box.y1) / 2;
    const ends: [Pt, Pt] = f.alongY ? [{ x: cx, y: box.y0 }, { x: cx, y: box.y1 }] : [{ x: box.x0, y: cy }, { x: box.x1, y: cy }];
    real.push({ ends, widthMm: Math.round(widthMm / 10) * 10, steps: Math.max(2, Math.min(30, f.count)) });
  }
  if (!real.length) return [];
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  // Start: nearest the UP mark, from its end nearer the mark; otherwise the flight with the loneliest end.
  let first = real[0];
  let start: Pt;
  if (upHint) {
    first = real.reduce((b, f) => (Math.min(d(f.ends[0], upHint), d(f.ends[1], upHint)) < Math.min(d(b.ends[0], upHint), d(b.ends[1], upHint)) ? f : b));
    start = d(first.ends[0], upHint) <= d(first.ends[1], upHint) ? first.ends[0] : first.ends[1];
  } else {
    const loneliness = (p: Pt, self: F) => Math.min(Infinity, ...real.filter((o) => o !== self).flatMap((o) => o.ends.map((e) => d(p, e))));
    let best = -1;
    start = real[0].ends[0];
    for (const f of real)
      for (const e of f.ends) {
        const l = loneliness(e, f);
        if (l > best) {
          best = l;
          first = f;
          start = e;
        }
      }
  }
  const out: StairFlight[] = [];
  const left = new Set(real);
  let cur: F | undefined = first;
  let a = start;
  while (cur) {
    left.delete(cur);
    const b = cur.ends[0] === a ? cur.ends[1] : cur.ends[0];
    out.push({ id: newId(), a: { ...a }, b: { ...b }, widthMm: cur.widthMm, steps: cur.steps });
    // The next flight starts beside this one's top (across a landing about a stair's width deep).
    let next: F | undefined;
    let nd = Infinity;
    let nextStart = b;
    for (const f of left)
      for (const e of f.ends) {
        const dd = d(b, e);
        if (dd < nd && dd * mmPx < (cur.widthMm + f.widthMm) * 1.25) {
          nd = dd;
          next = f;
          nextStart = e;
        }
      }
    cur = next;
    a = nextStart;
  }
  // Separate staircases (or flights that don't join) are kept, each in its own order.
  for (const f of left) out.push({ id: newId(), a: f.ends[0], b: f.ends[1], widthMm: f.widthMm, steps: f.steps });
  return out;
}

export function buildPlan(rows: SolvedRow[], mmPx: number, m: WallMask, base: PlanData, upHint: Pt | null = null): PlanData {
  const used = rows.filter((r): r is SolvedRow & { box: Box; walls: Record<Dir, number> } => r.include && !!r.box && !!r.walls);
  const defaultT = Math.round(230 / mmPx);
  const tOf = (t: number) => (t > 0 && t < defaultT * 3 ? t : defaultT);

  type Seg = { horizontal: boolean; pos: number; from: number; to: number; t: number };
  const segs: Seg[] = [];
  for (const r of used) {
    const { box } = r;
    const tl = tOf(r.walls.left);
    const tr = tOf(r.walls.right);
    const tu = tOf(r.walls.up);
    const td = tOf(r.walls.down);
    const xl = box.x0 - tl / 2;
    const xr = box.x1 + tr / 2;
    const yu = box.y0 - tu / 2;
    const yd = box.y1 + td / 2;
    segs.push({ horizontal: true, pos: yu, from: xl, to: xr, t: tu });
    segs.push({ horizontal: true, pos: yd, from: xl, to: xr, t: td });
    segs.push({ horizontal: false, pos: xl, from: yu, to: yd, t: tl });
    segs.push({ horizontal: false, pos: xr, from: yu, to: yd, t: tr });
  }

  // Merge walls that two rooms share (same line, overlapping).
  const merged: Seg[] = [];
  for (const s of segs.sort((a, b) => Number(a.horizontal) - Number(b.horizontal) || a.pos - b.pos || a.from - b.from)) {
    // Shared walls: same line within about a wall's thickness (rooms sized to their written sizes shift a little).
    const hit = merged.find((o) => o.horizontal === s.horizontal && Math.abs(o.pos - s.pos) <= Math.max(o.t, s.t) + 2 && s.from <= o.to + Math.max(o.t, s.t) && s.to >= o.from - Math.max(o.t, s.t));
    if (hit) {
      hit.pos = (hit.pos + s.pos) / 2;
      hit.from = Math.min(hit.from, s.from);
      hit.to = Math.max(hit.to, s.to);
      hit.t = Math.max(hit.t, s.t);
    } else merged.push({ ...s });
  }
  // Pull wall ends onto the wall they meet so corners join.
  for (const s of merged)
    for (const end of ["from", "to"] as const) {
      const p = s[end];
      const meet = merged.find((o) => o.horizontal !== s.horizontal && Math.abs(o.pos - p) <= o.t && s.pos >= o.from - o.t && s.pos <= o.to + o.t);
      if (meet) s[end] = meet.pos;
    }

  const toWall = (s: Seg): Wall => ({
    id: newId(),
    a: s.horizontal ? { x: s.from, y: s.pos } : { x: s.pos, y: s.from },
    b: s.horizontal ? { x: s.to, y: s.pos } : { x: s.pos, y: s.to },
    thicknessMm: Math.min(1000, Math.max(100, Math.round((s.t * mmPx) / 5) * 5)),
  });
  const walls = merged.filter((s) => s.to - s.from > 2).map(toWall);

  // Doors and windows: gaps in the drawn wall along each traced wall.
  const inRoom = (p: Pt) => used.find((r) => p.x >= r.box.x0 - 3 && p.x <= r.box.x1 + 3 && p.y >= r.box.y0 - 3 && p.y <= r.box.y1 + 3);
  const openings: Opening[] = [];
  for (const w of walls) {
    const horizontal = w.a.y === w.b.y;
    const len = horizontal ? w.b.x - w.a.x : w.b.y - w.a.y;
    const tPx = w.thicknessMm / mmPx;
    const sample = (u: number, value: 1 | 2) => {
      for (let o = -tPx / 3; o <= tPx / 3; o += 1) {
        const p = horizontal ? { x: w.a.x + u, y: w.a.y + o } : { x: w.a.x + o, y: w.a.y + u };
        if (at(m, p.x, p.y) === value) return true;
      }
      return false;
    };
    const covered = (u: number) => sample(u, 2);
    // Window frames are drawn as thin lines across the gap; doorways are left open.
    const framed = (from: number, to: number) => {
      let n = 0;
      for (let k = from; k < to; k++) if (sample(k, 1)) n++;
      return n / Math.max(1, to - from) > 0.5;
    };
    // A traced wall that mostly doesn't sit on a drawn wall (e.g. along a wardrobe front) has no doors to find.
    let on = 0;
    for (let k = 0; k < len; k += 2) if (covered(k)) on++;
    if (on / Math.max(1, len / 2) < 0.4) continue;
    let u = tPx;
    while (u < len - tPx) {
      if (covered(u)) {
        u++;
        continue;
      }
      let e = u;
      while (e < len - tPx && !covered(e)) e++;
      const gapMm = (e - u) * mmPx;
      if (gapMm >= 600 && gapMm <= 3600) {
        const c = (u + e) / 2;
        const mid = horizontal ? { x: w.a.x + c, y: w.a.y } : { x: w.a.x, y: w.a.y + c };
        const off = tPx / 2 + 4;
        const sideA = inRoom(horizontal ? { x: mid.x, y: mid.y - off } : { x: mid.x - off, y: mid.y });
        const sideB = inRoom(horizontal ? { x: mid.x, y: mid.y + off } : { x: mid.x + off, y: mid.y });
        let kind: Opening["kind"] | null = null;
        const between = sideA && sideB && sideA !== sideB;
        if (framed(u, e)) kind = between ? "opening" : "window"; // glazed: sliding door between rooms, else a window
        else if (sideA || sideB) kind = gapMm > 1500 ? "opening" : "door";
        if (kind) {
          const widthMm = Math.round(gapMm / 10) * 10;
          openings.push({ id: newId(), wallId: w.id, kind, widthMm: Math.max(300, Math.min(6000, widthMm || (kind === "door" ? DEFAULT_DOOR_MM : DEFAULT_WINDOW_MM))), t: c / len, hinge: "start", swing: 1 });
        }
      }
      u = e + 1;
    }
  }

  const planRooms: Room[] = used.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    points: [
      { x: r.box.x0, y: r.box.y0 },
      { x: r.box.x1, y: r.box.y0 },
      { x: r.box.x1, y: r.box.y1 },
      { x: r.box.x0, y: r.box.y1 },
    ],
    ...(r.sizeText ? { written: r.sizeText.slice(0, 40) } : {}),
  }));

  return {
    ...base,
    calibration: { a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, lengthMm: Math.round(1000 * mmPx * 1000) / 1000, source: "auto" },
    walls,
    openings,
    rooms: planRooms,
    stairs: stairsFrom(m.flights, mmPx, upHint),
  };
}
