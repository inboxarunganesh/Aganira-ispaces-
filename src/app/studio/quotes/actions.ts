"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray, like, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { catalogItems, floorPlans, projects, quotationLines, quotations } from "@/db/schema";
import { audit } from "@/lib/audit";
import { normalisePlan } from "@/lib/plan";
import { defaultTerms, linesFromDesign, quoteUnits } from "@/lib/quote";
import { requireAdmin, requireStaff } from "@/lib/session";
import type { ActionState } from "../actions";

const uuid = z.string().uuid();

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Next free quotation number for this year, e.g. AG-2026-0007. */
async function nextNumber(tx: Pick<typeof db, "select">) {
  const year = new Date().getFullYear();
  const prefix = `AG-${year}-`;
  const [{ max }] = await tx
    .select({ max: sql<number | null>`max(split_part(${quotations.number}, '-', 3)::int)` })
    .from(quotations)
    .where(like(quotations.number, `${prefix}%`));
  return `${prefix}${String((max ?? 0) + 1).padStart(4, "0")}`;
}

/** Builds a draft quotation from the furniture placed in the project's floor plans. */
export async function createQuoteFromDesign(projectId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireStaff();
  const pid = uuid.parse(projectId);
  const [project] = await db.select({ id: projects.id, name: projects.name }).from(projects).where(eq(projects.id, pid));
  if (!project) return { status: "error", message: "Project not found." };

  const plans = await db.select({ name: floorPlans.name, data: floorPlans.data }).from(floorPlans).where(eq(floorPlans.projectId, pid)).orderBy(asc(floorPlans.sortOrder));
  const normalised = plans.map((p) => ({ name: p.name, data: normalisePlan(p.data) }));
  const skus = [...new Set(normalised.flatMap((p) => p.data.items.map((i) => i.sku)))];
  const catalog = skus.length
    ? await db.select({ sku: catalogItems.sku, name: catalogItems.name, priceInr: catalogItems.priceInr }).from(catalogItems).where(inArray(catalogItems.sku, skus))
    : [];
  const prices = new Map(catalog.map((c) => [c.sku, { name: c.name, pricePaise: c.priceInr === null ? null : c.priceInr * 100 }]));
  const lines = linesFromDesign(normalised, prices, { flooring: fd.get("flooring") === "on", painting: fd.get("painting") === "on" });

  const valid = new Date();
  valid.setDate(valid.getDate() + 30);

  let quoteId: string | null = null;
  for (let attempt = 0; attempt < 3 && !quoteId; attempt++) {
    try {
      quoteId = await db.transaction(async (tx) => {
        const [q] = await tx
          .insert(quotations)
          .values({ projectId: pid, number: await nextNumber(tx), title: `Interior quotation: ${project.name}`, validUntil: isoDate(valid), terms: defaultTerms, createdBy: me.id })
          .returning({ id: quotations.id });
        if (lines.length) await tx.insert(quotationLines).values(lines.map((l, i) => ({ ...l, quotationId: q.id, sortOrder: i })));
        return q.id;
      });
    } catch (err) {
      // Two quotes created at the same moment can race for a number; try the next one.
      if (attempt === 2) throw err;
    }
  }
  await audit(me.id, "quote.created", "quotation", quoteId, { projectId: pid, lines: lines.length });
  redirect(`/studio/projects/${pid}/quotes/${quoteId}`);
}

const savePayload = z.object({
  title: z.string().trim().min(1).max(160),
  discountPaise: z.number().int().min(0).max(1e13),
  gstPercent: z.number().min(0).max(28),
  gstMode: z.enum(["intra", "inter"]),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  notes: z.string().max(4000).nullable(),
  terms: z.string().max(6000).nullable(),
  lines: z
    .array(
      z.object({
        section: z.string().trim().min(1).max(120),
        sku: z.string().max(40).nullable(),
        description: z.string().trim().min(1).max(300),
        quantity: z.number().min(0).max(1e7),
        unit: z.enum(quoteUnits),
        unitPricePaise: z.number().int().min(0).max(1e12),
      }),
    )
    .max(1000),
});
export type QuotePayload = z.infer<typeof savePayload>;
export type QuoteSaveResult = { ok: true; revision: number; savedAt: string } | { ok: false; message: string; conflict?: boolean };

/** Saves a draft quotation in full. Refuses if it's no longer a draft or someone else saved first. */
export async function saveQuote(quoteId: string, baseRevision: number, payload: QuotePayload): Promise<QuoteSaveResult> {
  const me = await requireStaff();
  const parsed = savePayload.safeParse(payload);
  if (!parsed.success) return { ok: false, message: "Some lines are incomplete: each needs a description, and quantities and prices can't be negative." };
  const qid = uuid.parse(quoteId);
  const { lines, ...head } = parsed.data;

  const result = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(quotations)
      .set({ ...head, revision: sql`${quotations.revision} + 1` })
      .where(and(eq(quotations.id, qid), eq(quotations.revision, baseRevision), eq(quotations.status, "draft")))
      .returning({ revision: quotations.revision, updatedAt: quotations.updatedAt });
    if (!row) return null;
    await tx.delete(quotationLines).where(eq(quotationLines.quotationId, qid));
    if (lines.length) await tx.insert(quotationLines).values(lines.map((l, i) => ({ ...l, quotationId: qid, sortOrder: i })));
    return row;
  });

  if (!result) {
    const [q] = await db.select({ status: quotations.status }).from(quotations).where(eq(quotations.id, qid));
    if (!q) return { ok: false, message: "This quotation no longer exists." };
    if (q.status !== "draft") return { ok: false, message: "This quotation has been sent and is locked. Revise it to make changes." };
    return { ok: false, conflict: true, message: "Someone else saved this quotation since you opened it. Reload to see their changes." };
  }
  await audit(me.id, "quote.saved", "quotation", qid);
  return { ok: true, revision: result.revision, savedAt: result.updatedAt.toISOString() };
}

const transitions: Record<string, string[]> = { draft: ["sent"], sent: ["accepted", "rejected"] };

export async function setQuoteStatus(quoteId: string, status: "sent" | "accepted" | "rejected") {
  const me = await requireStaff();
  const qid = uuid.parse(quoteId);
  const [q] = await db.select().from(quotations).where(eq(quotations.id, qid));
  if (!q || !transitions[q.status]?.includes(status)) redirect(q ? `/studio/projects/${q.projectId}/quotes/${qid}` : "/studio/projects");
  await db
    .update(quotations)
    .set({ status, ...(status === "sent" ? { sentAt: new Date() } : {}) })
    .where(eq(quotations.id, qid));
  await audit(me.id, `quote.${status}`, "quotation", qid, { number: q.number, version: q.version });
  revalidatePath(`/studio/projects/${q.projectId}`);
  revalidatePath(`/studio/projects/${q.projectId}/quotes/${qid}`);
}

/** Copies a quotation into a new draft version (v2, v3…), marking a sent or accepted original as superseded. */
export async function reviseQuote(quoteId: string) {
  const me = await requireStaff();
  const qid = uuid.parse(quoteId);
  const [q] = await db.select().from(quotations).where(eq(quotations.id, qid));
  if (!q) redirect("/studio/projects");
  const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, qid)).orderBy(asc(quotationLines.sortOrder));

  const newId = await db.transaction(async (tx) => {
    const [{ max }] = await tx.select({ max: sql<number>`max(${quotations.version})::int` }).from(quotations).where(eq(quotations.number, q.number));
    const [copy] = await tx
      .insert(quotations)
      .values({
        projectId: q.projectId,
        number: q.number,
        version: max + 1,
        title: q.title,
        discountPaise: q.discountPaise,
        gstPercent: q.gstPercent,
        gstMode: q.gstMode,
        validUntil: q.validUntil,
        notes: q.notes,
        terms: q.terms,
        createdBy: me.id,
      })
      .returning({ id: quotations.id });
    if (lines.length)
      await tx.insert(quotationLines).values(
        lines.map((l) => ({ quotationId: copy.id, sortOrder: l.sortOrder, section: l.section, sku: l.sku, description: l.description, quantity: l.quantity, unit: l.unit, unitPricePaise: l.unitPricePaise })),
      );
    if (q.status === "sent" || q.status === "accepted") await tx.update(quotations).set({ status: "superseded" }).where(eq(quotations.id, qid));
    return copy.id;
  });
  await audit(me.id, "quote.revised", "quotation", newId, { from: qid });
  redirect(`/studio/projects/${q.projectId}/quotes/${newId}`);
}

export async function deleteDraftQuote(quoteId: string) {
  const me = await requireStaff();
  const qid = uuid.parse(quoteId);
  const [q] = await db.select().from(quotations).where(eq(quotations.id, qid));
  if (!q) redirect("/studio/projects");
  if (q.status === "draft") {
    await db.delete(quotations).where(eq(quotations.id, qid));
    await audit(me.id, "quote.deleted", "quotation", qid, { number: q.number, version: q.version });
  }
  redirect(`/studio/projects/${q.projectId}`);
}

/** Admins can save a quoted price back to the catalogue so future quotes start from it. */
export async function setCatalogPrice(sku: string, pricePaise: number): Promise<ActionState> {
  const me = await requireAdmin();
  const s = z.string().min(1).max(40).parse(sku);
  const rupees = Math.round(z.number().int().min(0).max(1e12).parse(pricePaise) / 100);
  const [row] = await db.update(catalogItems).set({ priceInr: rupees }).where(eq(catalogItems.sku, s)).returning({ name: catalogItems.name });
  if (!row) return { status: "error", message: "That item isn't in the catalogue." };
  await audit(me.id, "catalog.price_set", "catalog_item", s, { priceInr: rupees });
  return { status: "success", message: `Saved ₹${rupees.toLocaleString("en-IN")} as the catalogue price for ${row.name}.` };
}

/** Catalogue search for adding lines by hand. */
export async function searchCatalog(query: string) {
  await requireStaff();
  const q = `%${query.trim().slice(0, 60).replace(/[%_\\]/g, "\\$&")}%`;
  return db
    .select({ sku: catalogItems.sku, name: catalogItems.name, category: catalogItems.category, priceInr: catalogItems.priceInr })
    .from(catalogItems)
    .where(and(eq(catalogItems.active, true), sql`(${catalogItems.name} ilike ${q} or ${catalogItems.sku} ilike ${q} or ${catalogItems.category} ilike ${q})`))
    .orderBy(desc(sql`${catalogItems.priceInr} is not null`), asc(catalogItems.sortOrder))
    .limit(12);
}
