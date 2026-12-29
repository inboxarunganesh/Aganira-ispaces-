/**
 * Shared helpers for the PDFs Aganira sends clients (design presentation,
 * quotation), built with pdf-lib using its standard fonts.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";

export const brand = {
  olive: rgb(0x43 / 255, 0x4b / 255, 0x1e / 255),
  oliveSoft: rgb(0x6b / 255, 0x74 / 255, 0x44 / 255),
  bronze: rgb(0xad / 255, 0x7e / 255, 0x36 / 255),
  ink: rgb(0x1f / 255, 0x22 / 255, 0x10 / 255),
  inkSoft: rgb(0x4b / 255, 0x4e / 255, 0x3c / 255),
  linen: rgb(0xf1 / 255, 0xed / 255, 0xe3 / 255),
  rule: rgb(0.85, 0.83, 0.78),
  white: rgb(1, 1, 1),
};

export function hexColour(hex: string): RGB {
  const h = hex.replace("#", "");
  return rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
}

/** The standard PDF fonts only cover Windows-1252; swap the few characters we use that it lacks. */
export function pdfText(s: string) {
  return s
    .replace(/[′’‘]/g, "'")
    .replace(/[″“”]/g, '"')
    .replace(/₹/g, "Rs. ")
    .replace(/²/g, "2")
    .replace(/[^\x20-\x7E -ÿ–—•€\n]/g, "");
}

/** Splits text into lines that fit `width` at `size`. */
export function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const para of pdfText(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

export async function logoPng() {
  return readFile(join(process.cwd(), "public", "brand", "logo.png"));
}

/** Aganira's slide frame: an olive band down the left edge and bronze sweeping lines, echoing the brand. */
export function slideFrame(page: PDFPage) {
  const { height } = page.getSize();
  page.drawRectangle({ x: 0, y: 0, width: 14, height, color: brand.olive });
  // SVG paths run top-down from the page's top edge; these rise from the bottom-left corner.
  // They stay inside the left margin so they never cross the content.
  const curves = [
    `M 16 ${height} C 24 ${height - 160}, 30 ${height - 300}, 36 ${height - 410}`,
    `M 19 ${height} C 24 ${height - 140}, 34 ${height - 250}, 48 ${height - 330}`,
    `M 23 ${height} C 30 ${height - 100}, 40 ${height - 190}, 52 ${height - 240}`,
  ];
  curves.forEach((d, i) => page.drawSvgPath(d, { x: 0, y: height, borderColor: i === 1 ? brand.bronze : brand.oliveSoft, borderWidth: i === 1 ? 1.4 : 1, borderOpacity: 0.85 }));
}

export const filenameSafe = (s: string) => s.replace(/[^A-Za-z0-9 _-]+/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "aganira";
