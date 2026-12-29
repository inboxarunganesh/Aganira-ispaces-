import { asc, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { z } from "zod";
import { db } from "@/db";
import { clients, floorPlans, projects } from "@/db/schema";
import { companyDetails } from "@/lib/company";
import { planSchedule } from "@/lib/finish-schedule";
import { filenameSafe } from "@/lib/pdf";
import { normalisePlan } from "@/lib/plan";
import { currentStaff } from "@/lib/session";

/** The finish schedule as a spreadsheet for the site team and suppliers: every room's materials, with colour swatches. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentStaff())) return new Response("Not signed in", { status: 401 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return new Response("Not found", { status: 404 });
  const [row] = await db.select({ p: projects, client: clients }).from(projects).innerJoin(clients, eq(projects.clientId, clients.id)).where(eq(projects.id, id));
  if (!row) return new Response("Not found", { status: 404 });
  const plans = await db.select().from(floorPlans).where(eq(floorPlans.projectId, id)).orderBy(asc(floorPlans.sortOrder));

  const wb = new ExcelJS.Workbook();
  wb.creator = companyDetails().name;
  wb.created = new Date();
  const ws = wb.addWorksheet("Finish schedule", { views: [{ state: "frozen", ySplit: 4 }], pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = [
    { key: "floor", width: 16 },
    { key: "room", width: 22 },
    { key: "size", width: 18 },
    { key: "area", width: 10 },
    { key: "item", width: 26 },
    { key: "finish", width: 58 },
    { key: "colour", width: 10 },
    { key: "notes", width: 40 },
  ];
  ws.mergeCells("A1:H1");
  ws.getCell("A1").value = `${companyDetails().name}: finish schedule`;
  ws.getCell("A1").font = { name: "Calibri", size: 16, bold: true, color: { argb: "FF434B1E" } };
  ws.mergeCells("A2:H2");
  ws.getCell("A2").value = `${row.p.name} · ${row.client.name} · ${new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`;
  ws.getCell("A2").font = { size: 11, color: { argb: "FF4B4E3C" } };
  const head = ws.getRow(4);
  head.values = ["Floor", "Room", "Size", "Area (sq ft)", "Item", "Finish", "Colour", "Notes"];
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF434B1E" } };
    c.alignment = { vertical: "middle" };
  });
  head.height = 20;

  let r = 5;
  for (const plan of plans) {
    for (const room of planSchedule(plan.name, normalisePlan(plan.data))) {
      const first = r;
      room.rows.forEach((f, i) => {
        const x = ws.getRow(r);
        x.values = [i === 0 ? room.floor : "", i === 0 ? room.room : "", i === 0 ? (room.size ?? "") : "", i === 0 ? (room.areaSqft ?? "") : "", f.item, f.finish, "", i === 0 ? room.notes : ""];
        if (f.colour) x.getCell(7).fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${f.colour.replace("#", "").toUpperCase()}` } };
        x.getCell(6).alignment = { wrapText: true, vertical: "top" };
        x.getCell(8).alignment = { wrapText: true, vertical: "top" };
        r++;
      });
      ws.getRow(first).font = { bold: false };
      ws.getCell(`B${first}`).font = { bold: true };
      // A rule between rooms.
      for (let c = 1; c <= 8; c++) ws.getRow(r - 1).getCell(c).border = { bottom: { style: "thin", color: { argb: "FFD9D4C7" } } };
    }
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filenameSafe(row.p.name)}-finish-schedule.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
