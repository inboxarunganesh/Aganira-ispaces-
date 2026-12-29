"use client";

import { useEffect, useState } from "react";
import { clampOpeningT, DEFAULT_DOOR_HEIGHT_MM, DEFAULT_WINDOW_HEIGHT_MM, DEFAULT_WINDOW_SILL_MM, dist, type Opening, type Wall } from "@/lib/plan";

function Num({ label, value, min, max, onChange, testId }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; testId?: string }) {
  const [draft, setDraft] = useState(String(Math.round(value)));
  useEffect(() => setDraft(String(Math.round(value))), [value]);
  const apply = () => {
    const v = Math.round(Number(draft));
    if (Number.isFinite(v) && v >= min && v <= max && v !== Math.round(value)) onChange(v);
    else setDraft(String(Math.round(value)));
  };
  return (
    <label className="block text-xs font-semibold text-ink-soft">
      {label}
      <input type="number" min={min} max={max} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={apply} onKeyDown={(e) => e.key === "Enter" && apply()} className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1.5 text-sm" data-testid={testId} />
    </label>
  );
}

/**
 * Size and direction of a door, window or open passage: type, width, height, sill (windows),
 * position along the wall, and for doors the hinge side, which way it opens and whether it stands open in 3D.
 */
export function OpeningFields({ opening, wall, mmPx, onChange }: { opening: Opening; wall: Wall | undefined; mmPx: number | null; onChange: (patch: Partial<Opening>) => void }) {
  const o = opening;
  const eff = mmPx ?? 10;
  const wallLen = wall ? dist(wall.a, wall.b) : 0;
  return (
    <div data-testid="opening-fields">
      <label className="mt-3 block text-xs font-semibold text-ink-soft">
        Type
        <select value={o.kind} onChange={(e) => onChange({ kind: e.target.value as Opening["kind"] })} className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1.5 text-sm">
          <option value="door">Door</option>
          <option value="window">Window</option>
          <option value="opening">Open passage</option>
        </select>
      </label>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Num label="Width (mm)" value={o.widthMm} min={300} max={6000} onChange={(v) => onChange({ widthMm: v, ...(wall ? { t: clampOpeningT(wall, v, o.t, eff) } : {}) })} testId="opening-width" />
        <Num
          label={o.kind === "window" ? "Glass height (mm)" : "Height (mm)"}
          value={o.heightMm ?? (o.kind === "window" ? DEFAULT_WINDOW_HEIGHT_MM : DEFAULT_DOOR_HEIGHT_MM)}
          min={300}
          max={4000}
          onChange={(v) => onChange({ heightMm: v })}
          testId="opening-height"
        />
        {o.kind === "window" && <Num label="Sill height (mm)" value={o.sillMm ?? DEFAULT_WINDOW_SILL_MM} min={0} max={3000} onChange={(v) => onChange({ sillMm: v })} testId="opening-sill" />}
        {wall && mmPx && (
          <Num label="Centre from wall start (mm)" value={o.t * wallLen * mmPx} min={0} max={50000} onChange={(v) => onChange({ t: clampOpeningT(wall, o.widthMm, v / mmPx / (wallLen || 1), eff) })} />
        )}
      </div>
      {o.kind === "door" && (
        <div className="mt-3 space-y-2" data-testid="door-direction">
          <div>
            <p className="text-xs font-semibold text-ink-soft">Hinge side</p>
            <div className="mt-1 flex gap-1">
              {(["start", "end"] as const).map((h) => (
                <button key={h} type="button" aria-pressed={o.hinge === h} onClick={() => onChange({ hinge: h })} className={`flex-1 rounded-sm px-2 py-1 text-xs font-semibold ring-1 ${o.hinge === h ? "bg-olive text-ivory ring-olive" : "ring-ink/15 hover:bg-linen"}`}>
                  {h === "start" ? "◧ Left jamb" : "Right jamb ◨"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-ink-soft">Opens to</p>
            <div className="mt-1 flex gap-1">
              {([1, -1] as const).map((sw) => (
                <button key={sw} type="button" aria-pressed={o.swing === sw} onClick={() => onChange({ swing: sw })} className={`flex-1 rounded-sm px-2 py-1 text-xs font-semibold ring-1 ${o.swing === sw ? "bg-olive text-ivory ring-olive" : "ring-ink/15 hover:bg-linen"}`} data-testid={`door-swing-${sw === 1 ? "a" : "b"}`}>
                  {sw === 1 ? "This side ↓" : "Other side ↑"}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-ink-soft">The dashed arc on the plan shows the way it swings.</p>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
            <input type="checkbox" checked={!!o.open} onChange={(e) => onChange({ open: e.target.checked })} className="accent-[#434b1e]" data-testid="door-open" />
            Show the door open in 3D
          </label>
        </div>
      )}
    </div>
  );
}
