"use client";

import { centroid, dist, flightCorners, lerp, openingSpan, roomAreaM2, roomDimensions, SQFT_PER_M2, stairLandings, type PlanData, type RoomType } from "@/lib/plan";

export const roomColours: Record<RoomType, string> = {
  living: "#c8902e",
  bedroom: "#6b7444",
  kitchen: "#a3472f",
  dining: "#b8923f",
  bathroom: "#2f4a6b",
  pooja: "#cfa761",
  study: "#4b6b5c",
  utility: "#7b7f76",
  balcony: "#8fa7b8",
  foyer: "#ad7e36",
  store: "#645b4f",
  parking: "#5f6669",
  staircase: "#8b6f4e",
  other: "#9a8476",
};

type Selection = { kind: "wall" | "opening" | "room" | "item" | "stair"; id: string } | null;

/**
 * Draws a traced plan's rooms, walls, doors and windows inside an SVG group in
 * plan-pixel coordinates. `k` is one screen pixel in plan pixels, so strokes
 * and labels keep a constant on-screen size at any zoom.
 */
export function PlanLayers({
  plan,
  mmPx,
  effMmPx,
  k,
  selection = null,
  muted = false,
}: {
  plan: PlanData;
  mmPx: number | null;
  effMmPx: number;
  k: number;
  selection?: Selection;
  /** Quieter styling for use under furniture. */
  muted?: boolean;
}) {
  const wallById = new Map(plan.walls.map((w) => [w.id, w]));
  return (
    <>
      {/* Rooms */}
      {plan.rooms.map((r) => {
        const c = centroid(r.points);
        const area = roomAreaM2(r, mmPx);
        const dims = roomDimensions(r, mmPx);
        const sel = selection?.kind === "room" && selection.id === r.id;
        const halo = { paintOrder: "stroke" as const, stroke: "#fff", strokeWidth: 4 * k, strokeLinejoin: "round" as const };
        return (
          <g key={r.id}>
            <polygon
              points={r.points.map((p) => `${p.x},${p.y}`).join(" ")}
              fill={roomColours[r.type]}
              fillOpacity={sel ? 0.35 : muted ? 0.1 : 0.2}
              stroke={sel ? "#ad7e36" : roomColours[r.type]}
              strokeWidth={(sel ? 3 : 1.5) * k}
            />
            {/* Name, size and area, readable at any zoom */}
            <text x={c.x} y={c.y - (dims ? 8 : 0) * k} textAnchor="middle" fontSize={15 * k} fontWeight={700} fill="#1f2210" style={halo}>
              {r.name}
            </text>
            {dims && (
              <text x={c.x} y={c.y + 10 * k} textAnchor="middle" fontSize={13 * k} fontWeight={600} fill="#2b3012" style={halo}>
                {dims}
              </text>
            )}
            {area !== null && (
              <text x={c.x} y={c.y + (dims ? 26 : 16) * k} textAnchor="middle" fontSize={12 * k} fill="#4b4e3c" style={halo}>
                {Math.round(area * SQFT_PER_M2)} sq ft
              </text>
            )}
          </g>
        );
      })}

      {/* Stairs: treads, landings and the climbing arrow, as on a drawing */}
      {stairLandings(plan.stairs, effMmPx).map((l) => (
        <polygon key={`l${l.after}`} points={l.points.map((p) => `${p.x},${p.y}`).join(" ")} fill="#f4efe6" stroke="#5c4a36" strokeWidth={1.2 * k} />
      ))}
      {plan.stairs.map((f, i) => {
        const c = flightCorners(f, effMmPx);
        const sel = selection?.kind === "stair" && selection.id === f.id;
        const colour = sel ? "#ad7e36" : "#5c4a36";
        const len = dist(f.a, f.b) || 1;
        const ux = (f.b.x - f.a.x) / len;
        const uy = (f.b.y - f.a.y) / len;
        const head = Math.min(len * 0.25, 14 * k + f.widthMm / effMmPx / 4);
        return (
          <g key={f.id} data-testid="stair-flight">
            <polygon points={c.map((p) => `${p.x},${p.y}`).join(" ")} fill="#f4efe6" fillOpacity={sel ? 1 : 0.92} stroke={colour} strokeWidth={(sel ? 2.5 : 1.4) * k} />
            {Array.from({ length: f.steps - 1 }, (_, s) => {
              const t = (s + 1) / f.steps;
              const p = lerp(c[0], c[3], t);
              const q = lerp(c[1], c[2], t);
              return <line key={s} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={colour} strokeWidth={1 * k} />;
            })}
            <line x1={f.a.x} y1={f.a.y} x2={f.b.x - ux * 2 * k} y2={f.b.y - uy * 2 * k} stroke={colour} strokeWidth={1.2 * k} />
            <path d={`M ${f.b.x - ux * head - uy * head * 0.5} ${f.b.y - uy * head + ux * head * 0.5} L ${f.b.x} ${f.b.y} L ${f.b.x - ux * head + uy * head * 0.5} ${f.b.y - uy * head - ux * head * 0.5}`} fill="none" stroke={colour} strokeWidth={1.4 * k} />
            {i === 0 && (
              <text x={f.a.x} y={f.a.y} dy={4 * k} textAnchor="middle" fontSize={11 * k} fontWeight={700} fill={colour} style={{ paintOrder: "stroke", stroke: "#fff", strokeWidth: 3 * k }}>
                UP
              </text>
            )}
          </g>
        );
      })}

      {/* Walls */}
      {plan.walls.map((w) => {
        const sel = selection?.kind === "wall" && selection.id === w.id;
        return (
          <line
            key={w.id}
            x1={w.a.x}
            y1={w.a.y}
            x2={w.b.x}
            y2={w.b.y}
            stroke={sel ? "#ad7e36" : "#2b3012"}
            strokeOpacity={0.88}
            strokeWidth={Math.max(w.thicknessMm / effMmPx, 2 * k)}
            strokeLinecap="square"
          />
        );
      })}

      {/* Openings */}
      {plan.openings.map((o) => {
        const w = wallById.get(o.wallId);
        if (!w) return null;
        const s = openingSpan(w, o, effMmPx);
        const thick = Math.max(w.thicknessMm / effMmPx, 2 * k);
        const sel = selection?.kind === "opening" && selection.id === o.id;
        const colour = sel ? "#ad7e36" : "#1f2210";
        let symbol: React.ReactNode = null;
        if (o.kind === "door") {
          const hinge = o.hinge === "start" ? s.start : s.end;
          const other = o.hinge === "start" ? s.end : s.start;
          const leaf = { x: hinge.x + s.normal.x * o.swing * s.widthPx, y: hinge.y + s.normal.y * o.swing * s.widthPx };
          const cross = (leaf.x - hinge.x) * (other.y - hinge.y) - (leaf.y - hinge.y) * (other.x - hinge.x);
          symbol = (
            <>
              <line x1={hinge.x} y1={hinge.y} x2={leaf.x} y2={leaf.y} stroke={colour} strokeWidth={2 * k} />
              <path d={`M ${leaf.x} ${leaf.y} A ${s.widthPx} ${s.widthPx} 0 0 ${cross > 0 ? 1 : 0} ${other.x} ${other.y}`} fill="none" stroke={colour} strokeWidth={1.2 * k} strokeDasharray={`${4 * k} ${3 * k}`} />
            </>
          );
        } else if (o.kind === "window") {
          const off = thick / 4;
          symbol = [-1, 0, 1].map((m) => (
            <line
              key={m}
              x1={s.start.x + s.normal.x * off * m}
              y1={s.start.y + s.normal.y * off * m}
              x2={s.end.x + s.normal.x * off * m}
              y2={s.end.y + s.normal.y * off * m}
              stroke={colour}
              strokeWidth={(m === 0 ? 1 : 1.6) * k}
            />
          ));
        }
        return (
          <g key={o.id}>
            <line x1={s.start.x} y1={s.start.y} x2={s.end.x} y2={s.end.y} stroke="#fff" strokeWidth={thick + k} />
            {[s.start, s.end].map((p, i) => (
              <line key={i} x1={p.x - s.normal.x * thick / 2} y1={p.y - s.normal.y * thick / 2} x2={p.x + s.normal.x * thick / 2} y2={p.y + s.normal.y * thick / 2} stroke={colour} strokeWidth={1.5 * k} />
            ))}
            {symbol}
          </g>
        );
      })}
    </>
  );
}
