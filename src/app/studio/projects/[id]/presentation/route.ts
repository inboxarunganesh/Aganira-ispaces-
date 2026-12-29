import { asc, eq, inArray } from "drizzle-orm";
import { PDFDocument, StandardFonts, type PDFImage } from "pdf-lib";
import { z } from "zod";
import { db } from "@/db";
import { clients, designViews, files, floorPlans, projects } from "@/db/schema";
import { companyDetails } from "@/lib/company";
import { planSchedule } from "@/lib/finish-schedule";
import { brand, filenameSafe, hexColour, logoPng, pdfText, slideFrame, wrap } from "@/lib/pdf";
import { normalisePlan } from "@/lib/plan";
import { currentStaff } from "@/lib/session";

const W = 960;
const H = 540;

/**
 * The client design presentation (16:9 PDF): a cover, one slide per captured
 * 3D view in the designer's order, the materials and finishes for each room,
 * and a closing slide with Aganira's contact details.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentStaff())) return new Response("Not signed in", { status: 401 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return new Response("Not found", { status: 404 });

  const [row] = await db.select({ p: projects, client: clients }).from(projects).innerJoin(clients, eq(projects.clientId, clients.id)).where(eq(projects.id, id));
  if (!row) return new Response("Not found", { status: 404 });
  const views = await db.select().from(designViews).where(eq(designViews.projectId, id)).orderBy(asc(designViews.sortOrder));
  const images = views.length ? await db.select({ id: files.id, mime: files.mime, bytes: files.bytes }).from(files).where(inArray(files.id, views.map((v) => v.fileId))) : [];
  const plans = await db.select().from(floorPlans).where(eq(floorPlans.projectId, id)).orderBy(asc(floorPlans.sortOrder));
  const company = companyDetails();

  const pdf = await PDFDocument.create();
  pdf.setTitle(`${row.p.name}: Interior design`);
  pdf.setAuthor(company.name);
  pdf.setCreator("Aganira Design Studio");
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const sansBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(await logoPng());

  const centred = (page: ReturnType<typeof pdf.addPage>, text: string, y: number, size: number, font = serif, colour = brand.ink) => {
    const t = pdfText(text);
    page.drawText(t, { x: (W - font.widthOfTextAtSize(t, size)) / 2 + 7, y, size, font, color: colour });
  };

  // Cover
  {
    const page = pdf.addPage([W, H]);
    slideFrame(page);
    const lw = 300;
    const lh = (logo.height / logo.width) * lw;
    page.drawImage(logo, { x: (W - lw) / 2 + 7, y: H - 70 - lh, width: lw, height: lh });
    centred(page, "INTERIOR DESIGN", 270, 38);
    page.drawRectangle({ x: W / 2 - 30 + 7, y: 250, width: 60, height: 1.2, color: brand.bronze });
    centred(page, row.p.name, 210, 20, serif, brand.inkSoft);
    centred(page, `Prepared for ${row.client.name}`, 182, 13, sans, brand.inkSoft);
    centred(page, new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }), 162, 11, sans, brand.inkSoft);
  }

  // One slide per view: title on the left, the image as large as it fits on the right.
  const embedded = new Map<string, PDFImage>();
  for (const v of views) {
    const file = images.find((f) => f.id === v.fileId);
    if (!file) continue;
    let img = embedded.get(file.id);
    if (!img) {
      img = file.mime === "image/png" ? await pdf.embedPng(file.bytes) : await pdf.embedJpg(file.bytes);
      embedded.set(file.id, img);
    }
    const page = pdf.addPage([W, H]);
    slideFrame(page);
    const boxX = 300;
    const boxW = W - boxX - 20;
    const boxH = H - 40;
    const s = Math.min(boxW / img.width, boxH / img.height);
    const iw = img.width * s;
    const ih = img.height * s;
    page.drawImage(img, { x: boxX + (boxW - iw) / 2, y: (H - ih) / 2, width: iw, height: ih });
    let y = H - 90;
    for (const line of wrap(v.title, serif, 22, 230)) {
      page.drawText(line, { x: 60, y, size: 22, font: serif, color: brand.ink });
      y -= 28;
    }
    page.drawRectangle({ x: 60, y: y + 10, width: 40, height: 1.2, color: brand.bronze });
    y -= 14;
    for (const line of wrap(v.caption, sans, 11, 220)) {
      page.drawText(line, { x: 60, y, size: 11, font: sans, color: brand.inkSoft });
      y -= 16;
    }
  }

  // Materials and finishes: two rooms per slide, each finish with its colour chip.
  // Finishes for the floors shown in the presentation (all floors if no view names one).
  const shown = new Set(views.map((v) => v.planId).filter(Boolean));
  const scheduled = shown.size ? plans.filter((p) => shown.has(p.id)) : plans;
  const rooms = scheduled.flatMap((p) => planSchedule(p.name, normalisePlan(p.data)).map((r) => ({ ...r, floor: scheduled.length > 1 ? p.name : "" })));
  for (let i = 0; i < rooms.length; i += 2) {
    const page = pdf.addPage([W, H]);
    slideFrame(page);
    page.drawText("Materials and finishes", { x: 60, y: H - 60, size: 24, font: serif, color: brand.ink });
    page.drawRectangle({ x: 60, y: H - 72, width: 40, height: 1.2, color: brand.bronze });
    rooms.slice(i, i + 2).forEach((r, k) => {
      const x0 = 60 + k * 440;
      let y = H - 110;
      page.drawText(pdfText([r.floor, r.room].filter(Boolean).join(" · ")), { x: x0, y, size: 15, font: serif, color: brand.ink });
      y -= 16;
      const meta = [r.size, r.areaSqft ? `${r.areaSqft} sq ft` : null].filter(Boolean).join(" · ");
      if (meta) page.drawText(pdfText(meta), { x: x0, y, size: 9.5, font: sans, color: brand.inkSoft });
      y -= 22;
      for (const f of r.rows) {
        if (f.colour) page.drawRectangle({ x: x0, y: y - 3, width: 14, height: 14, color: hexColour(f.colour), borderColor: brand.rule, borderWidth: 0.5 });
        page.drawText(pdfText(f.item), { x: x0 + 22, y, size: 9.5, font: sansBold, color: brand.ink });
        const lines = wrap(f.finish, sans, 9.5, 260);
        lines.forEach((line, n) => page.drawText(line, { x: x0 + 140, y: y - n * 12, size: 9.5, font: sans, color: brand.inkSoft }));
        y -= Math.max(1, lines.length) * 12 + 9;
      }
      if (r.notes) {
        for (const line of wrap(`Notes: ${r.notes}`, sans, 9, 400)) {
          page.drawText(line, { x: x0, y, size: 9, font: sans, color: brand.inkSoft });
          y -= 12;
        }
      }
    });
  }

  // Closing slide
  {
    const page = pdf.addPage([W, H]);
    slideFrame(page);
    centred(page, "THANK YOU", 300, 34);
    page.drawRectangle({ x: W / 2 - 30 + 7, y: 282, width: 60, height: 1.2, color: brand.bronze });
    const contact = [company.name, company.address, [company.phone, company.email].filter(Boolean).join("  ·  "), company.website].filter(Boolean) as string[];
    contact.forEach((line, n) => centred(page, line, 240 - n * 18, n === 0 ? 14 : 11, n === 0 ? serif : sans, brand.inkSoft));
  }

  const bytes = await pdf.save();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filenameSafe(row.p.name)}-interior-design.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
