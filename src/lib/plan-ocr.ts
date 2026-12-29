/**
 * Reads room labels ("BEDROOM-1 / 12'0"X11'0"") from a floor-plan image in the
 * browser with tesseract.js, served from /ocr on our own site (see
 * scripts/copy-ocr-assets.mjs). Nothing leaves the designer's computer.
 *
 * Three passes: the whole drawing to find where labels are, the drawing turned
 * a quarter-turn for labels written vertically, then each label cut out,
 * enlarged and read again on its own, which is far more accurate for small text.
 */
import { createWorker, PSM, type Worker } from "tesseract.js";
import { parseWrittenSize, roomWord, type Box, type Label, type Pixels } from "./plan-read";

export type Progress = (message: string, fraction: number) => void;

export function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The plan image could not be loaded."));
    img.src = url;
  });
}

/** The plan image's pixels at its stored size (the coordinate system of the plan). */
export function imagePixels(img: HTMLImageElement, width: number, height: number): Pixels {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}

/** Draws (part of) the image enlarged, optionally a quarter-turn clockwise, in greyscale. */
function render(img: HTMLImageElement, w: number, h: number, scale: number, opts: { rotate?: boolean; crop?: Box; threshold?: boolean } = {}) {
  const crop = opts.crop ?? { x0: 0, y0: 0, x1: w, y1: h };
  const cw = crop.x1 - crop.x0;
  const ch = crop.y1 - crop.y0;
  const c = document.createElement("canvas");
  c.width = Math.round((opts.rotate ? ch : cw) * scale);
  c.height = Math.round((opts.rotate ? cw : ch) * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  if (opts.rotate) {
    ctx.translate(c.width, 0);
    ctx.rotate(Math.PI / 2);
  }
  const sx = img.naturalWidth / w;
  const sy = img.naturalHeight / h;
  ctx.drawImage(img, crop.x0 * sx, crop.y0 * sy, cw * sx, ch * sy, 0, 0, cw * scale, ch * scale);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  // Greyscale, stretched to full contrast; optionally black-and-white for small crops.
  const lum = new Float32Array(c.width * c.height);
  let lo = 255;
  let hi = 0;
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
    lum[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
    lo = Math.min(lo, lum[i]);
    hi = Math.max(hi, lum[i]);
  }
  const span = Math.max(1, hi - lo);
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
    let v = ((lum[i] - lo) / span) * 255;
    if (opts.threshold) v = v > 140 ? 255 : 0;
    d[p] = d[p + 1] = d[p + 2] = v;
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

type Line = { text: string; box: Box; rotated: boolean };

async function lines(worker: Worker, canvas: HTMLCanvasElement, scale: number, rotated: boolean, h: number): Promise<Line[]> {
  const { data } = await worker.recognize(canvas, {}, { blocks: true });
  const out: Line[] = [];
  for (const b of data.blocks ?? [])
    for (const p of b.paragraphs)
      for (const l of p.lines) {
        const bb = l.bbox;
        // Back to plan coordinates; a quarter-turn clockwise maps (x, y) to (h - y, x).
        const box = rotated
          ? { x0: bb.y0 / scale, x1: bb.y1 / scale, y0: h - bb.x1 / scale, y1: h - bb.x0 / scale }
          : { x0: bb.x0 / scale, x1: bb.x1 / scale, y0: bb.y0 / scale, y1: bb.y1 / scale };
        out.push({ text: l.text.trim(), box, rotated });
      }
  return out;
}

/** A line that is (part of) a room label: a room word, or something shaped like a size. */
const isLabelLine = (t: string) => {
  const u = t.toUpperCase();
  return roomWord.test(u) || /\d\s*['’′]?\s*\d*\s*["”″]?\s*[X×]\s*\d/.test(u);
};

const isNameLine = (t: string) => roomWord.test(t.toUpperCase());

/**
 * Drops stray characters the reader picks up from textures beside a label
 * ("FOYER pa EEE" → "FOYER") and shrinks the line's box to match.
 */
function trimLine(l: Line): Line {
  const words = l.text.split(/\s+/);
  let keep = words.length;
  while (keep > 1 && !/[A-Za-z]{3}|\d/.test(words[keep - 1]) ) keep--;
  // Also drop trailing all-caps junk that follows a room name and isn't a room word itself.
  while (keep > 1 && isNameLine(words.slice(0, keep - 1).join(" ")) && !isNameLine(words[keep - 1]) && !/\d/.test(words[keep - 1])) keep--;
  if (keep === words.length) return l;
  const text = words.slice(0, keep).join(" ");
  const frac = Math.min(1, (text.length + 1) / l.text.length);
  const box = l.rotated ? { ...l.box, y1: l.box.y0 + (l.box.y1 - l.box.y0) * frac } : { ...l.box, x1: l.box.x0 + (l.box.x1 - l.box.x0) * frac };
  // A sideways label reads bottom to top, so its text starts at the bottom of the box.
  if (l.rotated) {
    const len = (l.box.y1 - l.box.y0) * frac;
    box.y0 = l.box.y1 - len;
    box.y1 = l.box.y1;
  }
  return { ...l, text, box };
}

/** Groups a room name with the size written under it: one name per group. */
function group(found: Line[]): Line[][] {
  const groups: Line[][] = [];
  // Lines run down the page; sideways labels (read after a quarter-turn) run left to right.
  for (const l of [...found].sort((a, b) => (a.rotated ? a.box.x0 : a.box.y0) - (b.rotated ? b.box.x0 : b.box.y0))) {
    const g = groups.find((gr) => {
      if (gr[0].rotated !== l.rotated) return false;
      // A second room name starts a new label; a group takes one size.
      if (isNameLine(l.text) && gr.some((x) => isNameLine(x.text))) return false;
      if (!isNameLine(l.text) && gr.some((x) => !isNameLine(x.text))) return false;
      const last = gr[gr.length - 1].box;
      const lh = l.rotated ? last.x1 - last.x0 : last.y1 - last.y0;
      if (l.rotated) {
        const overlap = Math.min(last.y1, l.box.y1) - Math.max(last.y0, l.box.y0);
        return overlap > 0 && l.box.x0 - last.x1 < 1.6 * lh && l.box.x0 >= last.x0;
      }
      const overlap = Math.min(last.x1, l.box.x1) - Math.max(last.x0, l.box.x0);
      return overlap > 0 && l.box.y0 - last.y1 < 1.6 * lh && l.box.y0 >= last.y0;
    });
    if (g) g.push(l);
    else groups.push([l]);
  }
  return groups;
}

const union = (boxes: Box[]): Box => ({
  x0: Math.min(...boxes.map((b) => b.x0)),
  y0: Math.min(...boxes.map((b) => b.y0)),
  x1: Math.max(...boxes.map((b) => b.x1)),
  y1: Math.max(...boxes.map((b) => b.y1)),
});

/**
 * Finds room labels on the plan. Returns each label's name, written size (if
 * any) and position in plan pixels.
 */
export async function readLabels(img: HTMLImageElement, w: number, h: number, progress: Progress): Promise<Label[]> {
  progress("Loading the plan reader…", 0.02);
  const worker = await createWorker("eng", 1, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/core",
    langPath: "/ocr/lang",
    gzip: true,
    logger: (m) => {
      if (m.status === "loading language traineddata") progress("Loading the plan reader…", 0.02 + 0.08 * (m.progress ?? 0));
    },
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    // Enlarge small drawings so their labels are big enough to read, within the browser's canvas limits.
    const scale = Math.min(2.5, Math.max(1, 3200 / Math.max(w, h)));
    progress("Reading the labels…", 0.12);
    const flat = await lines(worker, render(img, w, h, scale), scale, false, h);
    progress("Reading labels written sideways…", 0.4);
    const turned = await lines(worker, render(img, w, h, scale, { rotate: true }), scale, true, h);
    const candidates = [...flat, ...turned].filter((l) => l.text && isLabelLine(l.text)).map(trimLine);

    // Read each label again, cut out and enlarged, with only the characters a label uses.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ-./0123456789'\"xX " });
    const groups = group(candidates);
    const labels: Label[] = [];
    for (let i = 0; i < groups.length; i++) {
      progress(`Reading room ${i + 1} of ${groups.length}…`, 0.68 + (0.3 * i) / groups.length);
      const g = groups[i];
      const rotated = g[0].rotated;
      const lh = rotated ? Math.min(...g.map((l) => l.box.x1 - l.box.x0)) : Math.min(...g.map((l) => l.box.y1 - l.box.y0));
      // Texture beside a label can make a line's box much taller than its text; keep one line's height (text sits at the bottom).
      const clamped = g.map((l) => ({ ...l, box: rotated ? { ...l.box, x0: Math.max(l.box.x0, l.box.x1 - lh * 1.3) } : { ...l.box, y0: Math.max(l.box.y0, l.box.y1 - lh * 1.3) } }));
      const box = union(clamped.map((l) => l.box));
      // The size line is read more reliably than the name; when there is one, it fixes where the label is.
      const sizeLine = clamped.find((l) => !isNameLine(l.text));
      const at = sizeLine ? (rotated ? { ...box, y0: sizeLine.box.y0, y1: sizeLine.box.y1 } : { ...box, x0: sizeLine.box.x0, x1: sizeLine.box.x1 }) : box;
      // Include a line's height around the group, in case the first pass missed the size line.
      const crop = {
        x0: Math.max(0, box.x0 - (rotated ? lh * 1.5 : lh)),
        x1: Math.min(w, box.x1 + (rotated ? lh * 0.5 : lh)),
        y0: Math.max(0, box.y0 - (rotated ? lh : lh * 0.5)),
        y1: Math.min(h, box.y1 + (rotated ? lh : lh * 1.5)),
      };
      const cropScale = Math.min(6, Math.max(2, 60 / Math.max(4, lh)));
      const { data } = await worker.recognize(render(img, w, h, cropScale, { crop, rotate: rotated, threshold: true }));
      const text = data.text;
      const first = g.map((l) => l.text).join("\n");
      // Prefer the reading with explicit feet and inch marks, from the close-up or the first pass.
      const sure = (z: ReturnType<typeof parseWrittenSize>) => (z ? Number(z.a.some((r) => r.sure)) + Number(z.b.some((r) => r.sure)) : -1);
      const close = parseWrittenSize(text);
      const wide = parseWrittenSize(first);
      const size = sure(wide) > sure(close) ? wide : (close ?? wide);
      const nameLine =
        text
          .split("\n")
          .map((t) => t.trim())
          .find((t) => roomWord.test(t.toUpperCase()) && /[A-Z]{3}/i.test(t)) ??
        g.map((l) => l.text).find((t) => roomWord.test(t.toUpperCase()));
      if (!nameLine && !size) continue;
      labels.push({ name: (nameLine ?? "Room").replace(/[^A-Za-z0-9 ./-]/g, "").trim() || "Room", size, box: at });
    }
    progress("Finding the rooms…", 0.98);
    return labels;
  } finally {
    await worker.terminate();
  }
}
