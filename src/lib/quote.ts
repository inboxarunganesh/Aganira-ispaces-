/**
 * Quotation maths and building quotes from a design. Money is held in whole
 * paise (integers) so totals never drift; GST is computed on the discounted
 * subtotal and split CGST/SGST (same state) or IGST (other state).
 */
import { dist, mmPerPx, pointInPolygon, polygonAreaPx, SQFT_PER_M2, type PlanData } from "./plan";

export const quoteUnits = ["nos", "sq ft", "sq m", "rft", "lump sum", "set"] as const;

export type QuoteLineInput = {
  id?: string;
  section: string;
  sku: string | null;
  description: string;
  quantity: number;
  unit: string;
  unitPricePaise: number;
};

export const lineTotalPaise = (l: Pick<QuoteLineInput, "quantity" | "unitPricePaise">) => Math.round(l.quantity * l.unitPricePaise);

export function quoteTotals(lines: Pick<QuoteLineInput, "quantity" | "unitPricePaise">[], discountPaise: number, gstPercent: number, gstMode: "intra" | "inter") {
  const subtotal = lines.reduce((s, l) => s + lineTotalPaise(l), 0);
  const discount = Math.min(Math.max(0, discountPaise), subtotal);
  const taxable = subtotal - discount;
  const gst = Math.round((taxable * gstPercent) / 100);
  const half = Math.round(gst / 2);
  return {
    subtotal,
    discount,
    taxable,
    gst,
    cgst: gstMode === "intra" ? half : 0,
    sgst: gstMode === "intra" ? gst - half : 0,
    igst: gstMode === "inter" ? gst : 0,
    total: taxable + gst,
  };
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** ₹1,23,456.00 */
export const formatPaise = (paise: number) => inr.format(paise / 100);
/** ₹1,23,456 (for compact summaries) */
export const formatRupees = (paise: number) => inrWhole.format(Math.round(paise / 100));

/** Parses "1,25,000", "₹ 4500.50" or "85.5" into paise; null if not a number. */
export function parseRupeesToPaise(input: string): number | null {
  const clean = input.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(parseFloat(clean) * 100);
}

const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowThousand(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts = [];
  if (h) parts.push(`${ones[h]} Hundred`);
  if (r) parts.push(r < 20 ? ones[r] : `${tens[Math.floor(r / 10)]}${r % 10 ? ` ${ones[r % 10]}` : ""}`);
  return parts.join(" ");
}

/** Indian-system words: 12,34,567.50 → "Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Fifty Paise Only". */
export function amountInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  const crore = Math.floor(rupees / 10_000_000);
  const lakh = Math.floor((rupees % 10_000_000) / 100_000);
  const thousand = Math.floor((rupees % 100_000) / 1000);
  const rest = rupees % 1000;
  const parts = [];
  if (crore) parts.push(`${crore >= 1000 ? amountInWords(crore * 100).replace(/^Rupees | Only$/g, "") : belowThousand(crore)} Crore`);
  if (lakh) parts.push(`${belowThousand(lakh)} Lakh`);
  if (thousand) parts.push(`${belowThousand(thousand)} Thousand`);
  if (rest) parts.push(belowThousand(rest));
  const words = parts.join(" ") || "Zero";
  return `Rupees ${words}${p ? ` and ${belowThousand(p)} Paise` : ""} Only`;
}

/* ------------------------------------------------------ from the design */

export type DesignOptions = { flooring: boolean; painting: boolean };
type PlanInput = { name: string; data: PlanData };
type PriceLookup = Map<string, { name: string; pricePaise: number | null }>;

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Turns the furniture placed across a project's floors into quote lines,
 * one section per room ("Floor · Room"), counting identical pieces together.
 */
export function linesFromDesign(plans: PlanInput[], prices: PriceLookup, options: DesignOptions): QuoteLineInput[] {
  const lines: QuoteLineInput[] = [];
  const multiFloor = plans.length > 1;
  for (const plan of plans) {
    const { data } = plan;
    const mmPx = mmPerPx(data);
    const sectionFor = (roomName: string) => (multiFloor ? `${plan.name} · ${roomName}` : roomName);

    // Furniture grouped by room, then by SKU.
    const groups = new Map<string, Map<string, { name: string; count: number }>>();
    const roomOrder = [...data.rooms.map((r) => r.name), "Other items"];
    for (const item of data.items) {
      const room = data.rooms.find((r) => pointInPolygon(item, r.points));
      const section = room?.name ?? "Other items";
      const bySku = groups.get(section) ?? new Map();
      const g = bySku.get(item.sku) ?? { name: item.name, count: 0 };
      g.count += 1;
      bySku.set(item.sku, g);
      groups.set(section, bySku);
    }
    for (const section of roomOrder) {
      const bySku = groups.get(section);
      if (!bySku) continue;
      for (const [sku, g] of bySku) {
        const known = prices.get(sku);
        lines.push({ section: sectionFor(section), sku, description: known?.name ?? g.name, quantity: g.count, unit: "nos", unitPricePaise: known?.pricePaise ?? 0 });
      }
    }

    // Area-based estimates need a calibrated plan.
    if (!mmPx) continue;
    const ceilingM = data.design.ceilingMm / 1000;
    for (const room of data.rooms) {
      const areaM2 = (polygonAreaPx(room.points) * mmPx * mmPx) / 1_000_000;
      if (options.flooring && areaM2 > 0.5)
        lines.push({ section: sectionFor(room.name), sku: null, description: "Flooring (supply and lay)", quantity: round1(areaM2 * SQFT_PER_M2), unit: "sq ft", unitPricePaise: 0 });
      if (options.painting) {
        let perimeterM = 0;
        for (let i = 0; i < room.points.length; i++) perimeterM += (dist(room.points[i], room.points[(i + 1) % room.points.length]) * mmPx) / 1000;
        const wallM2 = perimeterM * ceilingM;
        if (wallM2 > 1)
          lines.push({ section: sectionFor(room.name), sku: null, description: "Wall painting, approx. (before deducting openings)", quantity: round1(wallM2 * SQFT_PER_M2), unit: "sq ft", unitPricePaise: 0 });
      }
    }
  }
  return lines;
}

export const defaultTerms = [
  "Prices are valid until the date shown and include material, fabrication and installation unless stated otherwise.",
  "50% advance on confirmation, 40% before installation and 10% on handover.",
  "Civil, electrical and plumbing work not listed here will be quoted separately.",
  "Final dimensions are confirmed after the site measurement.",
].join("\n");
