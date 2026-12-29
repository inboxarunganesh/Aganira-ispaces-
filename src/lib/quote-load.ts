import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clients, projects, quotationLines, quotations } from "@/db/schema";

/** A quotation with its project, client and lines, for the PDF and Excel downloads. */
export async function loadQuote(quoteId: string) {
  if (!z.string().uuid().safeParse(quoteId).success) return null;
  const [row] = await db
    .select({ q: quotations, project: projects, client: clients })
    .from(quotations)
    .innerJoin(projects, eq(quotations.projectId, projects.id))
    .innerJoin(clients, eq(projects.clientId, clients.id))
    .where(eq(quotations.id, quoteId));
  if (!row) return null;
  const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, row.q.id)).orderBy(asc(quotationLines.sortOrder));
  return { ...row, lines };
}

export const quoteFileName = (number: string, version: number) => `Aganira-${number}${version > 1 ? `-v${version}` : ""}`;
export const longDate = (d: Date | string | null) => (d ? new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date(d)) : "");
