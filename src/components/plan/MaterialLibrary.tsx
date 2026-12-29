"use client";

import { useState } from "react";
import { finishById, finishes, type Finish } from "@/lib/finishes";

/** Groups of the library, in the order designers usually reach for them. */
const groups: { id: string; label: string; pick: (f: Finish) => boolean }[] = [
  { id: "laminate", label: "Laminates", pick: (f) => f.kind === "laminate" },
  { id: "veneer", label: "Veneers", pick: (f) => f.kind === "veneer" },
  { id: "stone", label: "Stone and quartz", pick: (f) => f.kind === "stone" && !f.id.startsWith("floor-") },
  { id: "paint", label: "Paint (lacquer)", pick: (f) => f.kind === "paint" },
  { id: "fabric", label: "Fabrics", pick: (f) => f.kind === "fabric" },
  { id: "metal", label: "Metals", pick: (f) => f.kind === "metal" },
];

/** A swatch suggesting the finish's pattern (grain, veins, weave). */
export function swatchStyle(f: Finish): React.CSSProperties {
  const accent = f.accent ?? f.colour;
  const background =
    f.pattern === "wood" || f.pattern === "plank"
      ? `repeating-linear-gradient(90deg, ${f.colour} 0 5px, ${accent} 5px 7px)`
      : f.pattern === "marble"
        ? `linear-gradient(135deg, ${f.colour} 40%, ${accent} 46%, ${f.colour} 52%, ${f.colour} 70%, ${accent} 74%, ${f.colour} 78%)`
        : f.pattern === "speckle" || f.pattern === "boucle"
          ? `radial-gradient(${accent} 1px, transparent 1.5px) 0 0 / 5px 5px, ${f.colour}`
          : f.pattern === "brushed"
            ? `repeating-linear-gradient(90deg, ${f.colour} 0 2px, ${accent} 2px 3px)`
            : f.colour;
  return { background };
}

/**
 * The material library: every laminate, veneer, stone, paint, fabric and metal, by group and
 * searchable. `slots` are the parts of the piece that can take a finish (shutter, second shade, top).
 */
export function MaterialLibrary({
  slots,
  values,
  onPick,
  onApplyToRoom,
  defaultGroup = "laminate",
}: {
  slots: { id: string; label: string; groups: string[] }[];
  values: Record<string, string | undefined>;
  onPick: (slot: string, finishId: string | undefined) => void;
  /** Copies this piece's finishes to every similar piece in the room. */
  onApplyToRoom?: () => void;
  defaultGroup?: string;
}) {
  const [slot, setSlot] = useState(slots[0]?.id);
  const current = slots.find((s) => s.id === slot) ?? slots[0];
  const [group, setGroup] = useState(current?.groups.includes(defaultGroup) ? defaultGroup : current?.groups[0]);
  const [q, setQ] = useState("");
  if (!current) return null;
  const shown = groups.filter((g) => current.groups.includes(g.id));
  const g = shown.find((x) => x.id === group) ?? shown[0];
  const list = finishes.filter((f) => g.pick(f) && f.name.toLowerCase().includes(q.trim().toLowerCase()));
  const value = values[current.id];
  return (
    <div className="mt-3" data-testid="material-library">
      <p className="text-xs font-semibold text-ink-soft">Material library</p>
      {slots.length > 1 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {slots.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === current.id}
              onClick={() => {
                setSlot(s.id);
                if (!s.groups.includes(group ?? "")) setGroup(s.groups[0]);
              }}
              className={`rounded-sm px-2 py-0.5 text-[11px] font-semibold ring-1 ${s.id === current.id ? "bg-olive text-ivory ring-olive" : "ring-ink/15 hover:bg-linen"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      <div className="mt-1.5 flex flex-wrap gap-1">
        {shown.map((x) => (
          <button key={x.id} type="button" aria-pressed={x.id === g.id} onClick={() => setGroup(x.id)} className={`px-1.5 py-0.5 text-[11px] ${x.id === g.id ? "font-semibold text-olive underline underline-offset-2" : "text-ink-soft hover:text-ink"}`}>
            {x.label}
          </button>
        ))}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search finishes" aria-label="Search finishes" className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1 text-xs" />
      <div className="mt-1.5 grid max-h-36 grid-cols-6 gap-1 overflow-y-auto">
        {list.map((f) => (
          <button key={f.id} type="button" title={f.name} aria-label={f.name} aria-pressed={f.id === value} onClick={() => onPick(current.id, f.id)} className={`h-8 rounded-sm ring-1 ${f.id === value ? "ring-2 ring-olive ring-offset-1" : "ring-ink/15 hover:ring-olive/50"}`} style={swatchStyle(f)} data-finish={f.id} />
        ))}
        {list.length === 0 && <p className="col-span-6 text-[11px] text-ink-soft">No finish matches.</p>}
      </div>
      <p className="mt-1 text-[11px] text-ink">
        {current.label}: <span className="font-semibold">{value ? (finishById.get(value)?.name ?? value) : "as the room"}</span>
        {value && (
          <button type="button" onClick={() => onPick(current.id, undefined)} className="ml-2 text-ink-soft underline hover:text-olive">
            Use the room&apos;s
          </button>
        )}
      </p>
      {onApplyToRoom && (
        <button type="button" onClick={onApplyToRoom} className="mt-1.5 text-[11px] font-semibold text-olive hover:underline" data-testid="apply-finish-room">
          Apply these finishes to all similar units in the room
        </button>
      )}
    </div>
  );
}
