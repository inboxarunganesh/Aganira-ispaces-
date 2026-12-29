"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { roomColours } from "./PlanLayers";
import { roomTypes, type PlanData, type Pt, type RoomType } from "@/lib/plan";
import { buildPlan, feetInches, stairsFrom, labelsFromText, parseWrittenSize, roomTypeFor, rowAt, rowsFromLabels, solveRows, wallMask, type ReadRow, type SolvedRow, type WallMask } from "@/lib/plan-read";

type State =
  | { phase: "idle" }
  | { phase: "running"; message: string; fraction: number }
  | { phase: "review"; rows: ReadRow[] }
  | { phase: "error"; message: string };

/**
 * Reading sizes off the plan: runs the reader, keeps the review list, and turns
 * the accepted rooms into walls, doors and rooms. The editor shows the overlay
 * and passes canvas clicks in while reviewing.
 */
/** Room labels from a PDF's own text layer (exact and instant), or null if it has none (a scanned PDF). */
async function labelsFromPdf(pdfUrl: string, imageWidth: number) {
  const res = await fetch(pdfUrl);
  if (!res.ok) return null;
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const { pdfTextLines } = await import("@/lib/plan-pdf-text");
  const lines = await pdfTextLines(pdfjs as never, new Uint8Array(await res.arrayBuffer()), imageWidth);
  const labels = labelsFromText(lines);
  // A stair's "UP" (or "DN") mark tells which end of the flights is the bottom.
  const mark = lines.find((l) => /^(UP|DN|DOWN)$/i.test(l.text.trim()));
  const stairMark = mark ? { at: { x: (mark.box.x0 + mark.box.x1) / 2, y: (mark.box.y0 + mark.box.y1) / 2 }, down: !/^UP$/i.test(mark.text.trim()) } : null;
  return { labels: labels.some((l) => l.size) ? labels : null, stairMark };
}

export function usePlanReader({ imageUrl, imageWidth, imageHeight, pdfUrl }: { imageUrl: string; imageWidth: number; imageHeight: number; pdfUrl?: string | null }) {
  const [state, setState] = useState<State>({ phase: "idle" });
  const [useWritten, setUseWritten] = useState(true);
  const mask = useRef<WallMask | null>(null);
  const stairMark = useRef<{ at: Pt; down: boolean } | null>(null);

  const getMask = useCallback(async () => {
    if (mask.current) return mask.current;
    const { loadImage, imagePixels } = await import("@/lib/plan-ocr");
    const img = await loadImage(imageUrl);
    mask.current = wallMask(imagePixels(img, imageWidth, imageHeight));
    return mask.current;
  }, [imageUrl, imageWidth, imageHeight]);

  const run = useCallback(async () => {
    setState({ phase: "running", message: "Loading the plan reader…", fraction: 0 });
    try {
      const { loadImage, imagePixels, readLabels } = await import("@/lib/plan-ocr");
      const img = await loadImage(imageUrl);
      // A plan uploaded as a CAD or exported PDF carries its text: read that first, it is exact.
      let labels = null;
      if (pdfUrl) {
        setState({ phase: "running", message: "Reading the room names and sizes from the PDF…", fraction: 0.1 });
        const fromPdf = await labelsFromPdf(pdfUrl, imageWidth).catch(() => null);
        labels = fromPdf?.labels ?? null;
        stairMark.current = fromPdf?.stairMark ?? null;
      }
      setState({ phase: "running", message: "Finding the walls…", fraction: labels ? 0.5 : 0.05 });
      await new Promise((r) => setTimeout(r, 30)); // let the progress message paint before the heavy step
      mask.current = wallMask(imagePixels(img, imageWidth, imageHeight));
      if (!labels) labels = await readLabels(img, imageWidth, imageHeight, (message, fraction) => setState({ phase: "running", message, fraction }));
      setState({ phase: "review", rows: rowsFromLabels(labels, mask.current) });
    } catch (e) {
      setState({ phase: "error", message: e instanceof Error ? e.message : "The plan couldn't be read." });
    }
  }, [imageUrl, imageWidth, imageHeight, pdfUrl]);

  /** Starts an empty review, for plans whose labels can't be read: the designer clicks each room and types its size. */
  const manual = useCallback(async () => {
    await getMask();
    setState({ phase: "review", rows: [] });
  }, [getMask]);

  const rows = state.phase === "review" ? state.rows : null;
  const solved = useMemo(() => (rows ? solveRows(rows, useWritten) : null), [rows, useWritten]);

  const setRows = (fn: (rows: ReadRow[]) => ReadRow[]) => setState((s) => (s.phase === "review" ? { phase: "review", rows: fn(s.rows) } : s));

  const addAt = (p: Pt) => {
    if (!mask.current) return null;
    const row = rowAt(mask.current, p, (rows?.length ?? 0) + 1);
    setRows((r) => [...r, row]);
    return row.id;
  };

  const apply = (base: PlanData): PlanData | null => {
    if (!solved?.mmPerPx || !mask.current) return null;
    const mark = stairMark.current;
    const next = buildPlan(solved.rows, solved.mmPerPx, mask.current, base, mark?.down ? null : (mark?.at ?? null));
    // "DN" marks the top of the stair: climb from the other end.
    if (mark?.down) next.stairs = stairsFrom(mask.current.flights, solved.mmPerPx, mark.at).reverse().map((f) => ({ ...f, a: f.b, b: f.a }));
    setState({ phase: "idle" });
    return next;
  };

  const stairFlights = solved?.mmPerPx && mask.current ? stairsFrom(mask.current.flights, solved.mmPerPx).length : 0;
  /** Takes a row out of the list altogether (not just unticked). */
  const remove = (id: string) => setRows((r) => r.filter((x) => x.id !== id));

  return { state, solved, run, manual, setRows, addAt, apply, remove, stairFlights, useWritten, setUseWritten, close: () => setState({ phase: "idle" }) };
}

export type PlanReaderApi = ReturnType<typeof usePlanReader>;

const statusText: Record<SolvedRow["status"], string> = {
  ok: "Matches the drawing",
  check: "Check: drawn size differs",
  nosize: "No size: type it in",
  notfound: "Walls not found",
};

/** Side-panel review list. */
export function PlanReaderPanel({ reader, selectedId, onSelect, onApply, hasTracing }: { reader: PlanReaderApi; selectedId: string | null; onSelect: (id: string | null) => void; onApply: () => void; hasTracing: boolean }) {
  const { state, solved } = reader;

  if (state.phase === "running")
    return (
      <section className="rounded-sm bg-white p-4 ring-1 ring-ink/8" aria-live="polite">
        <h2 className="text-base font-semibold text-ink">Reading the plan</h2>
        <p className="mt-2 text-sm text-ink-soft">{state.message}</p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-linen">
          <div className="h-full bg-olive transition-[width] duration-300" style={{ width: `${Math.round(state.fraction * 100)}%` }} />
        </div>
        <p className="mt-3 text-xs text-ink-soft">This runs in your browser; the plan isn&apos;t sent anywhere. It takes 10–30 seconds.</p>
      </section>
    );

  if (state.phase !== "review" || !solved) return null;
  const included = solved.rows.filter((r) => r.include);
  const ready = solved.mmPerPx && included.some((r) => r.box);

  return (
    <section className="rounded-sm bg-white p-4 ring-1 ring-olive/30" data-testid="reader-panel">
      <h2 className="text-base font-semibold text-ink">Rooms read from the plan</h2>
      <p className="mt-1 text-sm text-ink-soft">
        {solved.mmPerPx ? (
          <>
            Scale worked out from {solved.fitted} room size{solved.fitted === 1 ? "" : "s"}: 1 px = {solved.mmPerPx.toFixed(1)} mm.
          </>
        ) : (
          <>No scale yet: give at least one room its size as written on the plan.</>
        )}
      </p>
      <label className="mt-3 flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" checked={reader.useWritten} onChange={(e) => reader.setUseWritten(e.target.checked)} className="mt-1 accent-[#434b1e]" data-testid="reader-use-written" />
        <span>
          Make rooms exactly the sizes written on the plan
          <span className="block text-xs text-ink-soft">Recommended: brochure drawings are rarely exactly to scale. Untick to follow the drawing instead.</span>
        </span>
      </label>
      <p className="mt-2 text-xs text-ink-soft">Missed a room? Click inside it on the plan to add it, then type its name and size. Remove a wrong one with ✕.</p>
      {reader.stairFlights > 0 && (
        <p className="mt-2 rounded-sm bg-linen px-2 py-1.5 text-xs text-ink" data-testid="reader-stairs">
          Staircase found: {reader.stairFlights} flight{reader.stairFlights === 1 ? "" : "s"}, added with the rooms (edit them with the Stairs tool).
        </p>
      )}

      <ul className="mt-3 space-y-2" data-testid="reader-rows">
        {solved.rows.map((r) => (
          <ReaderRow key={r.id} row={r} selected={r.id === selectedId} onSelect={() => onSelect(r.id)} reader={reader} />
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!ready}
          onClick={() => {
            if (hasTracing && !window.confirm("Replace the walls and rooms already traced on this plan? Placed furniture is kept.")) return;
            onApply();
          }}
          className="rounded-sm bg-olive px-4 py-2 text-sm font-semibold text-ivory disabled:opacity-40"
          data-testid="reader-apply"
        >
          Create {included.filter((r) => r.box).length} rooms with walls and doors
        </button>
        <button type="button" onClick={reader.close} className="rounded-sm px-3 py-2 text-sm font-semibold text-ink-soft ring-1 ring-ink/15">
          Cancel
        </button>
      </div>
    </section>
  );
}

function ReaderRow({ row, selected, onSelect, reader }: { row: SolvedRow; selected: boolean; onSelect: () => void; reader: PlanReaderApi }) {
  const update = (patch: Partial<ReadRow>) => reader.setRows((rows) => rows.map((r) => (r.id === row.id ? { ...r, ...patch } : r)));
  const tone = row.status === "ok" ? "text-olive" : row.status === "check" ? "text-bronze-deep" : "text-[#8a2a1c]";
  return (
    <li
      className={`rounded-sm p-2.5 ring-1 transition ${selected ? "bg-linen ring-bronze" : "ring-ink/10"} ${row.include ? "" : "opacity-55"}`}
      onClick={onSelect}
      data-testid="reader-row"
      data-status={row.status}
    >
      <div className="flex items-center gap-2">
        <input type="checkbox" checked={row.include} onChange={(e) => update({ include: e.target.checked })} aria-label={`Include ${row.name}`} className="accent-[#434b1e]" />
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: roomColours[row.type] }} aria-hidden />
        <input
          value={row.name}
          maxLength={60}
          onChange={(e) => update({ name: e.target.value || " ", type: roomTypeFor(e.target.value) === "other" ? row.type : roomTypeFor(e.target.value) })}
          className="min-w-0 flex-1 rounded-sm border border-transparent px-1 py-0.5 text-sm font-semibold text-ink hover:border-ink/15 focus:border-olive focus:outline-none"
          aria-label="Room name"
        />
        <select value={row.type} onChange={(e) => update({ type: e.target.value as RoomType })} className="rounded-sm border border-ink/10 px-1 py-0.5 text-xs capitalize" aria-label="Room type">
          {roomTypes.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            reader.remove(row.id);
          }}
          title="Remove this room"
          aria-label={`Remove ${row.name}`}
          className="rounded-sm px-1.5 py-0.5 text-xs font-semibold text-[#8a2a1c] hover:bg-[#8a2a1c]/10"
          data-testid="reader-remove"
        >
          ✕
        </button>
      </div>
      <div className="mt-1.5 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 pl-6 text-xs">
        <span className="text-ink-soft">On plan</span>
        <SizeInput value={row.sizeText} onChange={(text) => update({ sizeText: text, size: parseWrittenSize(text.replace(/×/g, "X")) })} />
        {row.drawnMm && (
          <>
            <span className="text-ink-soft">Drawn</span>
            <span className="text-ink">
              {feetInches(row.drawnMm.x)} × {feetInches(row.drawnMm.y)}
            </span>
          </>
        )}
      </div>
      <p className={`mt-1 pl-6 text-xs font-semibold ${tone}`}>
        {row.status === "ok" ? "✓ " : "⚠ "}
        {statusText[row.status]}
        {row.err !== null && row.status !== "ok" && ` (${Math.round(row.err * 100)}%)`}
        {row.open && " · one side is open, placed from the written size"}
      </p>
    </li>
  );
}

function SizeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    setPrev(value);
    setDraft(value);
  }
  return (
    <input
      value={draft}
      placeholder={`e.g. 12'0" x 10'6"`}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== value && onChange(draft)}
      onKeyDown={(e) => e.key === "Enter" && draft !== value && onChange(draft)}
      className="w-full rounded-sm border border-ink/15 px-1.5 py-0.5 text-xs"
      aria-label="Size as written on the plan"
      data-testid="reader-size"
    />
  );
}

/** Proposed rooms drawn over the plan while reviewing. */
export function ReaderOverlay({ rows, selectedId, k }: { rows: SolvedRow[]; selectedId: string | null; k: number }) {
  return (
    <g data-testid="reader-overlay">
      {rows.map((r) => {
        if (!r.box) return null;
        const colour = !r.include ? "#9a8476" : r.status === "ok" ? "#434b1e" : "#ad7e36";
        const sel = r.id === selectedId;
        return (
          <g key={r.id} opacity={r.include ? 1 : 0.45}>
            <rect
              x={r.box.x0}
              y={r.box.y0}
              width={r.box.x1 - r.box.x0}
              height={r.box.y1 - r.box.y0}
              fill={colour}
              fillOpacity={sel ? 0.28 : 0.14}
              stroke={colour}
              strokeWidth={(sel ? 3 : 2) * k}
              strokeDasharray={r.include ? undefined : `${6 * k} ${4 * k}`}
            />
            <text x={r.box.x0 + 6 * k} y={r.box.y0 + 16 * k} fontSize={13 * k} fontWeight={700} fill={colour} style={{ paintOrder: "stroke", stroke: "#fff", strokeWidth: 3 * k }}>
              {r.name}
            </text>
          </g>
        );
      })}
    </g>
  );
}
