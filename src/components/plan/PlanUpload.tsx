"use client";

import { useActionState, useState, useTransition } from "react";
import { Button, FormMessage, inputClass, labelClass } from "@/components/studio/ui";
import type { ActionState } from "@/app/studio/actions";

type Prepared = { image: Blob; imageName: string; width: number; height: number; original?: File; preview: string };

/** Longest edge of the tracing image. Large enough for small text on A1 drawings, small enough to stay responsive. */
const MAX_EDGE = 5000;
const PDF_TARGET_EDGE = 3600;

function canvasToBlob(canvas: HTMLCanvasElement, type = "image/png", quality?: number) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), type, quality));
}

/** Renders the first page of a PDF to a PNG in the browser. */
async function rasterisePdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const scale = PDF_TARGET_EDGE / Math.max(base.width, base.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  const pages = doc.numPages;
  await task.destroy();
  return { blob: await canvasToBlob(canvas), width: canvas.width, height: canvas.height, pages };
}

async function prepareImage(file: File) {
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  if (scale === 1) {
    bitmap.close();
    return { blob: file as Blob, width, height };
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = file.type === "image/png" ? "image/png" : "image/jpeg";
  return { blob: await canvasToBlob(canvas, type, 0.92), width: canvas.width, height: canvas.height };
}

export function PlanUpload({ action, defaultName }: { action: (prev: ActionState, fd: FormData) => Promise<ActionState>; defaultName: string }) {
  const [state, formAction, submitting] = useActionState(action, { status: "idle" } as ActionState);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [, startTransition] = useTransition();

  async function onFile(file: File | undefined) {
    setPrepared(null);
    setError(null);
    setNote(null);
    if (!file) return;
    setPreparing(true);
    try {
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const r = await rasterisePdf(file);
        setPrepared({ image: r.blob, imageName: file.name.replace(/\.pdf$/i, "") + ".png", width: r.width, height: r.height, original: file, preview: URL.createObjectURL(r.blob) });
        if (r.pages > 1) setNote(`This PDF has ${r.pages} pages; page 1 will be used. Upload other floors as separate plans.`);
      } else if (/^image\/(png|jpe?g|webp)$/.test(file.type)) {
        const r = await prepareImage(file);
        setPrepared({ image: r.blob, imageName: file.name, width: r.width, height: r.height, preview: URL.createObjectURL(r.blob) });
      } else {
        setError("Choose a JPG, PNG, WebP or PDF file.");
      }
    } catch (e) {
      console.error(e);
      setError("We couldn't read that file. If it's a PDF, try exporting the plan as an image.");
    } finally {
      setPreparing(false);
    }
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!prepared) {
      setError("Choose a plan file first.");
      return;
    }
    const fd = new FormData();
    fd.set("name", String(new FormData(e.currentTarget).get("name") ?? ""));
    fd.set("image", new File([prepared.image], prepared.imageName, { type: prepared.image.type }));
    fd.set("imageWidth", String(prepared.width));
    fd.set("imageHeight", String(prepared.height));
    if (prepared.original) fd.set("original", prepared.original);
    startTransition(() => formAction(fd));
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className={labelClass}>
        Floor name
        <input name="name" required maxLength={60} defaultValue={defaultName} className={inputClass} />
      </label>
      <label className={labelClass}>
        Plan file
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          onChange={(e) => onFile(e.target.files?.[0])}
          className={`${inputClass} file:mr-3 file:rounded-sm file:border-0 file:bg-linen file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-ink`}
        />
        <span className="mt-1 block text-xs font-normal text-ink-soft">JPG, PNG, WebP or PDF (first page). Scans and phone photos work; straighter is better.</span>
      </label>
      {preparing && <p className="text-sm text-ink-soft">Preparing the plan…</p>}
      {prepared && (
        <div className="flex items-center gap-3 rounded-sm bg-linen/60 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
          <img src={prepared.preview} alt="Plan preview" className="h-16 w-24 rounded-sm bg-white object-contain" />
          <p className="text-xs text-ink-soft">
            {prepared.width} × {prepared.height} px{prepared.original ? " · from PDF" : ""}
          </p>
        </div>
      )}
      {note && <p className="text-xs text-bronze-deep">{note}</p>}
      {error && (
        <p role="alert" className="text-sm text-[#8a2a1c]">
          {error}
        </p>
      )}
      <FormMessage state={state} />
      <Button type="submit" disabled={!prepared || preparing || submitting}>
        {submitting ? "Uploading…" : "Upload and start tracing"}
      </Button>
    </form>
  );
}

/** Starts a plan drawn from scratch on a blank, scaled grid (no client drawing to trace). */
export function PlanDraw({ action, defaultName }: { action: (prev: ActionState, fd: FormData) => Promise<ActionState>; defaultName: string }) {
  const [state, formAction, submitting] = useActionState(action, { status: "idle" } as ActionState);
  return (
    <form action={formAction} className="space-y-4" data-testid="plan-draw-form">
      <label className={labelClass}>
        Floor name
        <input name="name" required maxLength={60} defaultValue={defaultName} className={inputClass} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>
          Plot width
          <input name="width" required defaultValue="30'" placeholder={`30' or 9.1 m`} className={inputClass} data-testid="draw-width" />
        </label>
        <label className={labelClass}>
          Plot depth
          <input name="depth" required defaultValue="40'" placeholder={`40' or 12.2 m`} className={inputClass} data-testid="draw-depth" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" name="outline" defaultChecked className="accent-[#434b1e]" /> Start with the outer walls (9″) around the plot
      </label>
      <p className="text-xs text-ink-soft">Opens a blank grid at true scale. Draw walls, doors, windows, stairs and rooms with the same tools as tracing.</p>
      <FormMessage state={state} />
      <Button type="submit" disabled={submitting}>
        {submitting ? "Creating…" : "Start drawing"}
      </Button>
    </form>
  );
}
