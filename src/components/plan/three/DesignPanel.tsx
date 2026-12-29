"use client";

import { useState } from "react";
import {
  accentLabels,
  accentStyles,
  ceilingLabels,
  ceilingTypes,
  finishById,
  finishesOfKind,
  type AccentStyle,
  type CeilingType,
  type Finish,
  type RoomDesign,
} from "@/lib/finishes";

/** A colour chip hinting at the pattern (grain, veins, weave), with the finish name on hover. */
function Chip({ f, selected, onClick }: { f: Finish; selected: boolean; onClick: () => void }) {
  const accent = f.accent ?? f.colour;
  const bg =
    f.pattern === "wood" || f.pattern === "plank"
      ? `repeating-linear-gradient(90deg, ${f.colour} 0 5px, ${accent} 5px 7px)`
      : f.pattern === "marble"
        ? `linear-gradient(135deg, ${f.colour} 40%, ${accent} 46%, ${f.colour} 52%, ${f.colour} 70%, ${accent} 74%, ${f.colour} 78%)`
        : f.pattern === "speckle" || f.pattern === "boucle"
          ? `radial-gradient(${accent} 1px, transparent 1.5px) 0 0 / 5px 5px, ${f.colour}`
          : f.pattern === "stone-cladding"
            ? `repeating-linear-gradient(0deg, ${f.colour} 0 8px, ${accent} 8px 10px)`
            : f.colour;
  return (
    <button
      type="button"
      title={f.name}
      aria-label={f.name}
      aria-pressed={selected}
      onClick={onClick}
      className={`h-8 w-8 rounded-sm ring-1 transition ${selected ? "ring-2 ring-olive ring-offset-1" : "ring-ink/15 hover:ring-olive/50"}`}
      style={{ background: bg }}
    />
  );
}

function Swatches({ label, value, options, onChange, testId }: { label: string; value: string; options: Finish[]; onChange: (id: string) => void; testId?: string }) {
  return (
    <div className="mt-3" data-testid={testId}>
      <p className="text-xs font-semibold text-ink-soft">{label}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {options.map((f) => (
          <Chip key={f.id} f={f} selected={f.id === value} onClick={() => onChange(f.id)} />
        ))}
      </div>
      <p className="mt-1 text-xs text-ink">{finishById.get(value)?.name ?? "—"}</p>
    </div>
  );
}

function Section({ title, children, open = false }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-sm bg-white ring-1 ring-ink/8">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-ink">
        <span className="mr-1 inline-block transition group-open:rotate-90">›</span> {title}
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}

const paints = finishesOfKind("paint");
const floors = finishesOfKind("tile", "stone", "wood-floor").filter((f) => f.id.startsWith("floor-") || f.id === "tile-grey-marble-wall");
const shutters = finishesOfKind("laminate", "veneer");
const stones = finishesOfKind("stone").filter((f) => !f.id.startsWith("floor-"));
const veneers = finishesOfKind("veneer", "laminate").filter((f) => f.pattern === "wood");
const fabrics = finishesOfKind("fabric");
const featureOptions: Record<AccentStyle, Finish[]> = {
  none: [],
  paint: paints,
  fluted: veneers,
  "panel-moulding": paints,
  stone: [...stones, ...finishesOfKind("tile").filter((f) => !f.id.startsWith("floor-anti"))],
  slab: stones,
};

const kelvins = [
  { k: 2700, label: "Warm 2700K" },
  { k: 3000, label: "Warm white 3000K" },
  { k: 4000, label: "Neutral 4000K" },
  { k: 6000, label: "Cool 6000K" },
] as const;

/** Real-time finishes for one room; every change shows in 3D at once and is saved. */
export function DesignPanel({
  roomName,
  design,
  edges,
  onChange,
  onReset,
  onWallPick,
}: {
  roomName: string;
  design: RoomDesign;
  edges: number;
  onChange: (d: RoomDesign) => void;
  onReset: () => void;
  /** Highlights the wall in 3D when it is chosen here. */
  onWallPick?: (edge: number) => void;
}) {
  const set = (patch: Partial<RoomDesign>) => onChange({ ...design, ...patch });
  const [notes, setNotes] = useState(design.notes);
  const c = design.ceiling;
  return (
    <div className="space-y-3" data-testid="design-panel">
      <div className="flex items-baseline justify-between">
        <h2 className="text-base font-semibold text-ink">Design: {roomName}</h2>
        <button type="button" onClick={onReset} className="text-xs font-semibold text-ink-soft hover:text-olive hover:underline">
          Reset
        </button>
      </div>

      <Section title="Walls and feature wall" open>
        <Swatches label="Wall paint" value={design.wall} options={[...paints, ...finishesOfKind("tile").filter((f) => f.id === "tile-grey-marble-wall")]} onChange={(wall) => set({ wall })} testId="wall-paint" />
        <label className="mt-4 block text-xs font-semibold text-ink-soft">
          Feature wall
          <select
            value={design.accent.style}
            onChange={(e) => {
              const style = e.target.value as AccentStyle;
              const first = featureOptions[style][0]?.id ?? design.accent.finish;
              set({ accent: { ...design.accent, style, finish: featureOptions[style].some((f) => f.id === design.accent.finish) ? design.accent.finish : first } });
            }}
            className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1.5 text-sm"
            data-testid="accent-style"
          >
            {accentStyles.map((s) => (
              <option key={s} value={s}>
                {accentLabels[s]}
              </option>
            ))}
          </select>
        </label>
        {design.accent.style !== "none" && (
          <>
            <p className="mt-3 text-xs font-semibold text-ink-soft">Which wall</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {Array.from({ length: edges }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={design.accent.edge === i}
                  onClick={() => {
                    set({ accent: { ...design.accent, edge: i } });
                    onWallPick?.(i);
                  }}
                  className={`rounded-sm px-2.5 py-1 text-xs font-semibold ring-1 ${design.accent.edge === i ? "bg-olive text-ivory ring-olive" : "ring-ink/15 hover:bg-linen"}`}
                >
                  Wall {i + 1}
                </button>
              ))}
            </div>
            <Swatches label="Feature finish" value={design.accent.finish} options={featureOptions[design.accent.style]} onChange={(finish) => set({ accent: { ...design.accent, finish } })} />
          </>
        )}
      </Section>

      <Section title="Floor">
        <Swatches label="Flooring" value={design.floor} options={floors} onChange={(floor) => set({ floor })} testId="floor" />
      </Section>

      <Section title="False ceiling and lights" open>
        <label className="block text-xs font-semibold text-ink-soft">
          Ceiling
          <select value={c.type} onChange={(e) => set({ ceiling: { ...c, type: e.target.value as CeilingType } })} className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1.5 text-sm" data-testid="ceiling-type">
            {ceilingTypes.map((t) => (
              <option key={t} value={t}>
                {ceilingLabels[t]}
              </option>
            ))}
          </select>
        </label>
        {(c.type === "peripheral" || c.type === "tray" || c.type === "wood-panel") && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="text-xs font-semibold text-ink-soft">
              Drop (mm)
              <input type="number" min={100} max={900} step={25} value={c.dropMm} onChange={(e) => set({ ceiling: { ...c, dropMm: Math.min(900, Math.max(100, Number(e.target.value) || 300)) } })} className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1 text-sm" />
            </label>
            {c.type !== "wood-panel" && (
              <label className="text-xs font-semibold text-ink-soft">
                Band width (mm)
                <input type="number" min={200} max={1500} step={50} value={c.bandMm} onChange={(e) => set({ ceiling: { ...c, bandMm: Math.min(1500, Math.max(200, Number(e.target.value) || 600)) } })} className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1 text-sm" />
              </label>
            )}
          </div>
        )}
        <div className="mt-3 space-y-1.5 text-sm">
          {(c.type === "peripheral" || c.type === "tray") && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={c.cove} onChange={(e) => set({ ceiling: { ...c, cove: e.target.checked } })} className="accent-[#434b1e]" /> Cove LED strip
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={c.downlights} onChange={(e) => set({ ceiling: { ...c, downlights: e.target.checked } })} className="accent-[#434b1e]" /> Recessed downlights
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={c.fan} onChange={(e) => set({ ceiling: { ...c, fan: e.target.checked } })} className="accent-[#434b1e]" /> Ceiling fan
          </label>
        </div>
        <p className="mt-3 text-xs font-semibold text-ink-soft">Light colour</p>
        <div className="mt-1 flex flex-wrap gap-1">
          {kelvins.map(({ k, label }) => (
            <button key={k} type="button" aria-pressed={c.kelvin === k} onClick={() => set({ ceiling: { ...c, kelvin: k } })} className={`rounded-sm px-2 py-1 text-xs font-semibold ring-1 ${c.kelvin === k ? "bg-olive text-ivory ring-olive" : "ring-ink/15 hover:bg-linen"}`}>
              {label}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Wardrobes, kitchen and units">
        <Swatches label="Shutter laminate" value={design.laminate} options={shutters} onChange={(laminate) => set({ laminate })} testId="laminate" />
        <Swatches label="Second shade (carcass, accent doors)" value={design.laminate2} options={shutters} onChange={(laminate2) => set({ laminate2 })} />
        <Swatches label="Worktop and table tops" value={design.worktop} options={stones} onChange={(worktop) => set({ worktop })} />
        <Swatches label="Veneer (doors, panelling, wooden ceiling)" value={design.veneer} options={veneers} onChange={(veneer) => set({ veneer })} />
      </Section>

      <Section title="Upholstery">
        <Swatches label="Sofa, bed and chairs" value={design.fabric} options={fabrics} onChange={(fabric) => set({ fabric })} />
      </Section>

      <Section title="Notes for the finish schedule">
        <textarea
          value={notes}
          maxLength={400}
          rows={3}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes !== design.notes && set({ notes })}
          placeholder="Supplier shade codes, edge banding, hardware…"
          className="w-full rounded-sm border border-ink/15 px-2 py-1.5 text-sm"
        />
      </Section>
    </div>
  );
}
