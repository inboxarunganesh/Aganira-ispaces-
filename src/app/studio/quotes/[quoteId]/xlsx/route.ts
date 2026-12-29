import ExcelJS from "exceljs";
import { companyDetails } from "@/lib/company";
import { amountInWords, quoteTotals } from "@/lib/quote";
import { loadQuote, longDate, quoteFileName } from "@/lib/quote-load";
import { currentStaff } from "@/lib/session";

/** Rupees with Indian digit grouping (1,23,45,678.00). */
const INR = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"#,##0.00';

/**
 * The quotation as a spreadsheet with live formulas: amounts, subtotal,
 * discount, GST and total recalculate if the team edits a quantity or rate.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ quoteId: string }> }) {
  if (!(await currentStaff())) return new Response("Not signed in", { status: 401 });
  const data = await loadQuote((await params).quoteId);
  if (!data) return new Response("Not found", { status: 404 });
  const { q, project, client, lines } = data;
  const company = companyDetails();
  const totals = quoteTotals(lines, q.discountPaise, q.gstPercent, q.gstMode);

  const wb = new ExcelJS.Workbook();
  wb.creator = company.name;
  wb.created = new Date();
  const ws = wb.addWorksheet("Quotation", { pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = [{ width: 6 }, { width: 22 }, { width: 50 }, { width: 9 }, { width: 9 }, { width: 16 }, { width: 18 }];

  const olive = "FF434B1E";
  ws.mergeCells("A1:G1");
  ws.getCell("A1").value = company.name;
  ws.getCell("A1").font = { size: 18, bold: true, color: { argb: olive } };
  const contact = [company.address, [company.phone, company.email].filter(Boolean).join(" · "), company.gstin ? `GSTIN ${company.gstin}` : null].filter(Boolean).join("  |  ");
  ws.mergeCells("A2:G2");
  ws.getCell("A2").value = contact;
  ws.getCell("A2").font = { size: 9, color: { argb: "FF4B4E3C" } };

  const info: [string, string][] = [
    ["Quotation", `${q.number}${q.version > 1 ? ` (v${q.version})` : ""}${q.status === "draft" ? " · DRAFT" : ""}`],
    ["Date", longDate(q.sentAt ?? q.createdAt)],
    ["Valid until", longDate(q.validUntil)],
    ["Client", [client.name, client.city, client.phone].filter(Boolean).join(", ")],
    ["Project", q.title + (project.siteAddress ? `, site: ${project.siteAddress}` : "")],
  ];
  info.forEach(([k, v], i) => {
    const r = ws.getRow(4 + i);
    r.getCell(1).value = k;
    r.getCell(1).font = { bold: true, color: { argb: "FFAD7E36" } };
    ws.mergeCells(4 + i, 1, 4 + i, 2);
    ws.mergeCells(4 + i, 3, 4 + i, 7);
    r.getCell(3).value = v;
  });

  const headRow = 10;
  const head = ws.getRow(headRow);
  head.values = ["#", "Section", "Description", "Qty", "Unit", "Rate", "Amount"];
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: olive } }));
  ws.views = [{ state: "frozen", ySplit: headRow }];

  let r = headRow + 1;
  lines.forEach((l, i) => {
    const row = ws.getRow(r);
    row.values = [i + 1, l.section, l.description, l.quantity, l.unit, l.unitPricePaise / 100];
    row.getCell(7).value = { formula: `D${r}*F${r}`, result: (l.quantity * l.unitPricePaise) / 100 };
    row.getCell(6).numFmt = INR;
    row.getCell(7).numFmt = INR;
    row.getCell(3).alignment = { wrapText: true, vertical: "top" };
    r++;
  });
  const first = headRow + 1;
  const last = r - 1;
  r++;

  const total = (label: string, formula: string, result: number, boldRow = false) => {
    const row = ws.getRow(r);
    ws.mergeCells(r, 3, r, 6);
    row.getCell(3).value = label;
    row.getCell(3).alignment = { horizontal: "right" };
    row.getCell(7).value = { formula, result };
    row.getCell(7).numFmt = INR;
    if (boldRow) row.font = { bold: true, size: 12 };
    return r++;
  };
  const sub = total("Subtotal", lines.length ? `SUM(G${first}:G${last})` : "0", totals.subtotal / 100);
  // The discount is an input the team can change; everything below follows from it.
  const discRow = ws.getRow(r);
  ws.mergeCells(r, 3, r, 6);
  discRow.getCell(3).value = "Discount";
  discRow.getCell(3).alignment = { horizontal: "right" };
  discRow.getCell(7).value = totals.discount / 100;
  discRow.getCell(7).numFmt = INR;
  const disc = r++;
  const taxable = total("Taxable value", `G${sub}-G${disc}`, totals.taxable / 100);
  const gstRows: number[] = [];
  if (q.gstMode === "intra") {
    gstRows.push(total(`CGST ${q.gstPercent / 2}%`, `ROUND(G${taxable}*${q.gstPercent / 2}/100,2)`, totals.cgst / 100));
    gstRows.push(total(`SGST ${q.gstPercent / 2}%`, `ROUND(G${taxable}*${q.gstPercent / 2}/100,2)`, totals.sgst / 100));
  } else gstRows.push(total(`IGST ${q.gstPercent}%`, `ROUND(G${taxable}*${q.gstPercent}/100,2)`, totals.igst / 100));
  const grand = total("Total", `G${taxable}+${gstRows.map((x) => `G${x}`).join("+")}`, totals.total / 100, true);
  ws.getRow(grand).getCell(7).border = { top: { style: "medium", color: { argb: olive } } };
  r++;
  ws.mergeCells(r, 1, r, 7);
  ws.getCell(r, 1).value = amountInWords(totals.total);
  ws.getCell(r, 1).font = { italic: true, size: 9 };
  r += 2;
  for (const [title, body] of [
    ["Notes", q.notes],
    ["Terms", q.terms],
  ] as const) {
    if (!body?.trim()) continue;
    ws.getCell(r, 1).value = title;
    ws.getCell(r, 1).font = { bold: true, color: { argb: "FFAD7E36" } };
    r++;
    for (const line of body.split("\n")) {
      ws.mergeCells(r, 1, r, 7);
      ws.getCell(r, 1).value = line;
      ws.getCell(r, 1).alignment = { wrapText: true };
      r++;
    }
    r++;
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${quoteFileName(q.number, q.version)}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
