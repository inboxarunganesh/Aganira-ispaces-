import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { companyDetails } from "@/lib/company";
import { brand, logoPng, pdfText, wrap } from "@/lib/pdf";
import { amountInWords, formatPaise, lineTotalPaise, quoteTotals } from "@/lib/quote";
import { loadQuote, longDate, quoteFileName } from "@/lib/quote-load";
import { currentStaff } from "@/lib/session";

const A4 = { w: 595.28, h: 841.89 };
const M = 40;
const money = (p: number) => pdfText(formatPaise(p));
const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toLocaleString("en-IN", { maximumFractionDigits: 2 }));

/** The quotation as an A4 PDF, generated on the server (no print dialog needed). */
export async function GET(_req: Request, { params }: { params: Promise<{ quoteId: string }> }) {
  if (!(await currentStaff())) return new Response("Not signed in", { status: 401 });
  const data = await loadQuote((await params).quoteId);
  if (!data) return new Response("Not found", { status: 404 });
  const { q, project, client, lines } = data;
  const totals = quoteTotals(lines, q.discountPaise, q.gstPercent, q.gstMode);
  const company = companyDetails();

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Quotation ${q.number}${q.version > 1 ? ` v${q.version}` : ""}`);
  pdf.setAuthor(company.name);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const logo = await pdf.embedPng(await logoPng());

  const pages: PDFPage[] = [];
  const text = (page: PDFPage, s: string, x: number, y: number, size = 9, font: PDFFont = sans, color = brand.ink) => page.drawText(pdfText(s), { x, y, size, font, color });
  const right = (page: PDFPage, s: string, x: number, y: number, size = 9, font: PDFFont = sans, color = brand.ink) => {
    const t = pdfText(s);
    page.drawText(t, { x: x - font.widthOfTextAtSize(t, size), y, size, font, color });
  };

  // Columns: #, description, qty, unit, rate, amount (right edges for numbers).
  const col = { n: M, desc: M + 22, qty: 370, unit: 378, rate: 470, amt: A4.w - M };
  const descWidth = col.qty - 40 - col.desc;

  const newPage = (first: boolean) => {
    const page = pdf.addPage([A4.w, A4.h]);
    pages.push(page);
    let y = A4.h - M;
    if (first) {
      const lw = 150;
      const lh = (logo.height / logo.width) * lw;
      page.drawImage(logo, { x: M, y: y - lh, width: lw, height: lh });
      let cy = y - lh - 14;
      for (const line of [company.address, [company.phone, company.email].filter(Boolean).join("  ·  "), company.gstin ? `GSTIN ${company.gstin}` : null].filter(Boolean) as string[]) {
        for (const l of wrap(line, sans, 8.5, 260)) {
          text(page, l, M, cy, 8.5, sans, brand.inkSoft);
          cy -= 11;
        }
      }
      right(page, "QUOTATION", A4.w - M, y - 18, 22, serif, brand.olive);
      right(page, `${q.number}${q.version > 1 ? ` (v${q.version})` : ""}`, A4.w - M, y - 36, 11, bold);
      right(page, `Date ${longDate(q.sentAt ?? q.createdAt)}`, A4.w - M, y - 50, 8.5, sans, brand.inkSoft);
      if (q.validUntil) right(page, `Valid until ${longDate(q.validUntil)}`, A4.w - M, y - 62, 8.5, sans, brand.inkSoft);
      if (q.status === "draft") right(page, "DRAFT", A4.w - M, y - 76, 9, bold, brand.bronze);
      y = Math.min(cy, y - 84) - 6;
      page.drawRectangle({ x: M, y, width: A4.w - 2 * M, height: 1.5, color: brand.olive });
      y -= 22;
      text(page, "PREPARED FOR", M, y, 7.5, bold, brand.bronze);
      text(page, "PROJECT", 320, y, 7.5, bold, brand.bronze);
      y -= 14;
      text(page, client.name, M, y, 10.5, bold);
      text(page, q.title, 320, y, 10.5, bold);
      y -= 12;
      const cl = [client.address, [client.city, client.phone, client.email].filter(Boolean).join(" · ")].filter(Boolean) as string[];
      const pl = project.siteAddress ? [`Site: ${project.siteAddress}`] : [];
      let ly = y;
      for (const l of cl.flatMap((s) => wrap(s, sans, 8.5, 250))) {
        text(page, l, M, ly, 8.5, sans, brand.inkSoft);
        ly -= 11;
      }
      let ry = y;
      for (const l of pl.flatMap((s) => wrap(s, sans, 8.5, 230))) {
        text(page, l, 320, ry, 8.5, sans, brand.inkSoft);
        ry -= 11;
      }
      y = Math.min(ly, ry) - 14;
    } else {
      text(page, `Quotation ${q.number}${q.version > 1 ? ` (v${q.version})` : ""} · ${client.name}`, M, y - 8, 8.5, sans, brand.inkSoft);
      y -= 28;
    }
    // Column headings
    page.drawRectangle({ x: M, y: y - 5, width: A4.w - 2 * M, height: 18, color: brand.linen });
    text(page, "#", col.n + 2, y, 7.5, bold, brand.inkSoft);
    text(page, "DESCRIPTION", col.desc, y, 7.5, bold, brand.inkSoft);
    right(page, "QTY", col.qty, y, 7.5, bold, brand.inkSoft);
    text(page, "UNIT", col.unit, y, 7.5, bold, brand.inkSoft);
    right(page, "RATE", col.rate, y, 7.5, bold, brand.inkSoft);
    right(page, "AMOUNT", col.amt, y, 7.5, bold, brand.inkSoft);
    return { page, y: y - 20 };
  };

  let { page, y } = newPage(true);
  const need = (h: number) => {
    if (y - h < M + 30) ({ page, y } = newPage(false));
  };

  let n = 0;
  for (const section of [...new Set(lines.map((l) => l.section))]) {
    need(32);
    y -= 4;
    text(page, section, col.desc, y, 9.5, bold, brand.olive);
    y -= 14;
    for (const l of lines.filter((x) => x.section === section)) {
      const desc = wrap(l.description, sans, 9, descWidth);
      need(desc.length * 11 + 6);
      text(page, String(++n), col.n + 2, y, 8.5, sans, brand.inkSoft);
      desc.forEach((d, i) => text(page, d, col.desc, y - i * 11, 9));
      right(page, qty(l.quantity), col.qty, y, 9);
      text(page, l.unit, col.unit, y, 9);
      right(page, l.unitPricePaise ? money(l.unitPricePaise) : "-", col.rate, y, 9);
      right(page, money(lineTotalPaise(l)), col.amt, y, 9);
      // A hairline midway between this row's last line and the next row.
      page.drawRectangle({ x: col.desc, y: y - desc.length * 11 + 3.5, width: col.amt - col.desc, height: 0.4, color: brand.rule });
      y -= desc.length * 11 + 9;
    }
  }

  // Totals
  const rows: [string, number, boolean?][] = [["Subtotal", totals.subtotal]];
  if (totals.discount > 0) rows.push(["Discount", -totals.discount]);
  rows.push(["Taxable value", totals.taxable]);
  if (q.gstMode === "intra") rows.push([`CGST ${q.gstPercent / 2}%`, totals.cgst], [`SGST ${q.gstPercent / 2}%`, totals.sgst]);
  else rows.push([`IGST ${q.gstPercent}%`, totals.igst]);
  need(rows.length * 15 + 60);
  y -= 8;
  for (const [label, value] of rows) {
    text(page, label, 360, y, 9.5);
    right(page, value < 0 ? `- ${money(-value)}` : money(value), col.amt, y, 9.5);
    y -= 15;
  }
  page.drawRectangle({ x: 360, y: y + 9, width: col.amt - 360, height: 1.2, color: brand.olive });
  y -= 4;
  text(page, "Total", 360, y, 11.5, bold);
  right(page, money(totals.total), col.amt, y, 11.5, bold);
  y -= 22;
  for (const l of wrap(amountInWords(totals.total), sans, 8.5, A4.w - 2 * M)) {
    need(12);
    text(page, l, M, y, 8.5, sans, brand.inkSoft);
    y -= 11;
  }

  const block = (title: string, body: string | null) => {
    if (!body?.trim()) return;
    const ls = wrap(body, sans, 8.5, A4.w - 2 * M);
    need(26 + Math.min(ls.length, 4) * 11);
    y -= 10;
    text(page, title.toUpperCase(), M, y, 7.5, bold, brand.bronze);
    y -= 13;
    for (const l of ls) {
      need(12);
      text(page, l, M, y, 8.5, sans, brand.inkSoft);
      y -= 11;
    }
  };
  block("Notes", q.notes);
  block("Terms", q.terms);

  need(60);
  y -= 30;
  right(page, `For ${company.name}`, col.amt, y, 9.5, bold);
  y -= 30;
  page.drawRectangle({ x: col.amt - 150, y: y + 10, width: 150, height: 0.6, color: brand.inkSoft });
  right(page, "Authorised signatory", col.amt, y, 8.5, sans, brand.inkSoft);

  pages.forEach((p, i) => {
    text(p, `Page ${i + 1} of ${pages.length}`, M, 22, 7.5, sans, brand.inkSoft);
    right(p, company.website ?? company.name, A4.w - M, 22, 7.5, sans, brand.inkSoft);
  });

  const bytes = await pdf.save();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${quoteFileName(q.number, q.version)}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
