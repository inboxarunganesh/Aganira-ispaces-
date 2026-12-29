/**
 * Checks that walls close up properly before furnishing: wall ends that stop just short of the wall
 * they should meet (a gap at a corner or a T), and room sides with no wall along them.
 */
import { dist, projectOnSegment, type PlanData, type Pt } from "./plan";

export type WallIssue =
  | { kind: "gap"; id: string; wallId: string; end: "a" | "b"; at: Pt; to: Pt; mm: number }
  | { kind: "open-side"; id: string; roomId: string; roomName: string; a: Pt; b: Pt; mm: number };

const REACH_MM = 450;

/** Where a ray from `p` along `u` meets segment c–d, as a distance along the ray (or null). */
function rayHit(p: Pt, u: Pt, c: Pt, d: Pt) {
  const ex = d.x - c.x;
  const ey = d.y - c.y;
  const den = u.x * ey - u.y * ex;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - p.x) * ey - (c.y - p.y) * ex) / den;
  const s = ((c.x - p.x) * u.y - (c.y - p.y) * u.x) / den;
  return s >= -0.01 && s <= 1.01 ? t : null;
}

export function wallIssues(plan: PlanData, mmPx: number): WallIssue[] {
  const out: WallIssue[] = [];
  const reach = REACH_MM / mmPx;
  for (const w of plan.walls) {
    for (const end of ["a", "b"] as const) {
      const p = w[end];
      const other = end === "a" ? w.b : w.a;
      // Joined: another wall's end is here, or this end lies on (inside) another wall.
      const joined = plan.walls.some((o) => o.id !== w.id && (dist(o.a, p) < 0.5 || dist(o.b, p) < 0.5 || projectOnSegment(p, o.a, o.b).distance <= o.thicknessMm / 2 / mmPx + 0.5));
      if (joined) continue;
      const len = dist(w.a, w.b) || 1;
      const u = { x: (p.x - other.x) / len, y: (p.y - other.y) / len };
      let best: { to: Pt; d: number } | null = null;
      for (const o of plan.walls) {
        if (o.id === w.id) continue;
        // First choice: carry on in the wall's own direction until it meets the other wall.
        const t = rayHit(p, u, o.a, o.b);
        if (t !== null && t > 0 && t <= reach && (!best || t < best.d)) best = { to: { x: p.x + u.x * t, y: p.y + u.y * t }, d: t };
      }
      if (!best)
        for (const o of plan.walls) {
          if (o.id === w.id) continue;
          const pr = projectOnSegment(p, o.a, o.b);
          if (pr.distance <= reach && (!best || pr.distance < best.d)) best = { to: pr.point, d: pr.distance };
        }
      if (best && best.d * mmPx > 5) out.push({ kind: "gap", id: `${w.id}:${end}`, wallId: w.id, end, at: p, to: best.to, mm: Math.round(best.d * mmPx) });
    }
  }
  for (const r of plan.rooms) {
    r.points.forEach((a, i) => {
      const b = r.points[(i + 1) % r.points.length];
      const len = dist(a, b);
      if (len * mmPx < 300) return;
      let covered = 0;
      const n = 12;
      for (let k = 0; k <= n; k++) {
        const s = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
        if (plan.walls.some((w) => projectOnSegment(s, w.a, w.b).distance <= w.thicknessMm / 2 / mmPx + 40 / mmPx)) covered++;
      }
      if (covered / (n + 1) < 0.7) out.push({ kind: "open-side", id: `${r.id}:${i}`, roomId: r.id, roomName: r.name, a, b, mm: Math.round(len * mmPx) });
    });
  }
  return out;
}

/** Closes every gap: each loose wall end is carried to the wall it should meet. */
export function joinGaps(plan: PlanData, mmPx: number): PlanData {
  const next = structuredClone(plan);
  for (const g of wallIssues(plan, mmPx)) {
    if (g.kind !== "gap") continue;
    const w = next.walls.find((x) => x.id === g.wallId);
    if (w) w[g.end] = { ...g.to };
  }
  return next;
}
