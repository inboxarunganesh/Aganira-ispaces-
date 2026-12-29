/**
 * Reads the text layer of a CAD or exported PDF plan (room names, sizes) with
 * exact positions, in the same pixel coordinates as the plan image rendered
 * from it. Much faster and more reliable than reading text from pixels; scanned
 * PDFs have no text layer and fall back to text recognition.
 */
import type { TextLine } from "./plan-read";

type PdfJs = {
  getDocument: (src: { data: Uint8Array }) => { promise: Promise<PdfDoc>; destroy: () => Promise<void> };
  Util: { transform: (a: number[], b: number[]) => number[] };
};
type PdfDoc = { getPage: (n: number) => Promise<PdfPage> };
type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number; transform: number[] };
  getTextContent: () => Promise<{ items: unknown[] }>;
};
type Item = { str: string; transform: number[]; width: number };

/** Text lines from page 1, scaled so the page is `imageWidth` pixels wide (as the uploaded plan image). */
export async function pdfTextLines(pdfjs: PdfJs, data: Uint8Array, imageWidth: number): Promise<TextLine[]> {
  const task = pdfjs.getDocument({ data });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: imageWidth / base.width });
    const scale = imageWidth / base.width;
    const { items } = await page.getTextContent();
    const pieces: { text: string; x0: number; x1: number; base: number; h: number; vertical: boolean; box: TextLine["box"] }[] = [];
    for (const raw of items) {
      const it = raw as Item;
      if (typeof it.str !== "string" || !it.str.trim()) continue;
      const tx = pdfjs.Util.transform(viewport.transform, it.transform);
      const h = Math.hypot(tx[2], tx[3]);
      const len = it.width * scale;
      const vertical = Math.abs(tx[1]) > Math.abs(tx[0]);
      const box = vertical
        ? tx[1] < 0
          ? { x0: tx[4] - h, x1: tx[4] + h * 0.2, y0: tx[5] - len, y1: tx[5] } // reads bottom to top
          : { x0: tx[4] - h * 0.2, x1: tx[4] + h, y0: tx[5], y1: tx[5] + len }
        : { x0: tx[4], x1: tx[4] + len, y0: tx[5] - h, y1: tx[5] + h * 0.2 };
      pieces.push({ text: it.str, x0: vertical ? box.y0 : box.x0, x1: vertical ? box.y1 : box.x1, base: vertical ? tx[4] : tx[5], h, vertical, box });
    }
    // Join pieces on the same baseline that follow each other into lines.
    pieces.sort((a, b) => Number(a.vertical) - Number(b.vertical) || a.base - b.base || a.x0 - b.x0);
    const lines: TextLine[] = [];
    let cur: (typeof pieces)[number] | null = null;
    for (const p of pieces) {
      if (cur && cur.vertical === p.vertical && Math.abs(cur.base - p.base) < p.h * 0.5 && p.x0 - cur.x1 < p.h * 1.2 && p.x0 >= cur.x0) {
        cur.text += (p.x0 - cur.x1 > p.h * 0.15 ? " " : "") + p.text;
        cur.x1 = Math.max(cur.x1, p.x1);
        cur.box = { x0: Math.min(cur.box.x0, p.box.x0), y0: Math.min(cur.box.y0, p.box.y0), x1: Math.max(cur.box.x1, p.box.x1), y1: Math.max(cur.box.y1, p.box.y1) };
        continue;
      }
      if (cur) lines.push({ text: cur.text.replace(/\s+/g, " ").trim(), box: cur.box });
      cur = { ...p };
    }
    if (cur) lines.push({ text: cur.text.replace(/\s+/g, " ").trim(), box: cur.box });
    return lines;
  } finally {
    await task.destroy();
  }
}
