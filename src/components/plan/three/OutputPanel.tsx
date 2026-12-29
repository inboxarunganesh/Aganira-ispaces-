"use client";

import { useState } from "react";
import { renderStyles, type RenderStyle } from "./renderStyles";

export type OutputView = { id: string; title: string };
export type RenderJob = { style: RenderStyle; viewIds: string[] };

function StylePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const s = renderStyles.find((x) => x.id === value)!;
  return (
    <div data-testid="output-styles">
      <p className="text-xs font-semibold text-ink-soft">Rendering style</p>
      <div className="mt-1.5 grid grid-cols-5 gap-1.5">
        {renderStyles.map((x) => (
          <button key={x.id} type="button" onClick={() => onChange(x.id)} aria-pressed={x.id === value} title={x.label} className={`h-9 rounded-sm ring-1 transition ${x.id === value ? "ring-2 ring-olive ring-offset-1" : "ring-ink/15 hover:ring-olive/50"}`} style={{ background: x.swatch }}>
            <span className="sr-only">{x.label}</span>
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs font-semibold text-ink">{s.label}</p>
      <p className="text-[11px] leading-snug text-ink-soft">{s.note}</p>
    </div>
  );
}

/**
 * Photo-quality renders: choose a rendering style and the camera views, then the built-in path
 * tracer renders each view in turn. A style changes only the light; the model's geometry,
 * materials and camera positions stay exactly as designed.
 */
export function OutputPanel({
  views,
  busy,
  status,
  onRun,
  onSnapshot,
  onDownloadView,
}: {
  /** Camera views that can be rendered (the current view first). */
  views: OutputView[];
  busy: boolean;
  status: string | null;
  onRun: (job: RenderJob) => void;
  /** Quick capture of the screen as it is (no render). */
  onSnapshot: () => void;
  onDownloadView: () => void;
}) {
  const [style, setStyle] = useState("daylight");
  const [picked, setPicked] = useState<string[]>([views[0]?.id ?? "current"]);
  const styleObj = renderStyles.find((x) => x.id === style)!;

  return (
    <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8" data-testid="output-panel">
      <h2 className="font-semibold text-ink">Photo render</h2>
      <p className="mt-1 text-xs text-ink-soft">Photoreal images of the views you choose, from the model exactly as designed.</p>
      <div className="mt-3 space-y-3">
        <StylePicker value={style} onChange={setStyle} />
        <div>
          <div className="flex items-baseline justify-between">
            <p className="text-xs font-semibold text-ink-soft">Camera views</p>
            <span className="space-x-2 text-[11px] font-semibold">
              <button type="button" onClick={() => setPicked(views.map((v) => v.id))} className="text-olive hover:underline" data-testid="views-all">
                Select all
              </button>
              <button type="button" onClick={() => setPicked([])} className="text-ink-soft hover:underline">
                None
              </button>
            </span>
          </div>
          <div className="mt-1 max-h-48 space-y-1 overflow-y-auto pr-1" data-testid="output-views">
            {views.map((v) => (
              <label key={v.id} className="flex items-center gap-2 text-xs text-ink">
                <input type="checkbox" checked={picked.includes(v.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, v.id] : p.filter((x) => x !== v.id)))} className="accent-[#434b1e]" />
                {v.title}
              </label>
            ))}
          </div>
        </div>
        <button type="button" disabled={busy || picked.length === 0} onClick={() => onRun({ style: styleObj, viewIds: views.filter((v) => picked.includes(v.id)).map((v) => v.id) })} className="w-full rounded-sm bg-bronze px-3 py-2 text-xs font-semibold text-ivory hover:bg-bronze-deep disabled:opacity-50" data-testid="output-run">
          Render {picked.length} image{picked.length === 1 ? "" : "s"}
        </button>
        <p className="text-[11px] leading-snug text-ink-soft">Traced light, soft shadows and reflections. About a minute per image on a laptop with a graphics card.</p>
        <div className="flex gap-2 border-t border-ink/8 pt-2">
          <button type="button" onClick={onSnapshot} disabled={busy} className="flex-1 rounded-sm px-2 py-1.5 text-[11px] font-semibold text-olive ring-1 ring-olive/30 hover:bg-linen disabled:opacity-50" data-testid="capture-view">
            Quick snapshot to presentation
          </button>
          <button type="button" onClick={onDownloadView} disabled={busy} className="flex-1 rounded-sm px-2 py-1.5 text-[11px] font-semibold text-olive ring-1 ring-olive/30 hover:bg-linen disabled:opacity-50">
            Download screen view
          </button>
        </div>
      </div>
      {status && (
        <p className="mt-3 text-xs text-olive" role="status" data-testid="output-status">
          {status}
        </p>
      )}
    </section>
  );
}
