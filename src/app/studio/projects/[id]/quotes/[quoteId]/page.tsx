import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { QuoteEditor } from "@/components/quote/QuoteEditor";
import { QuoteStatusButton } from "@/components/quote/QuoteStatusButton";
import { Badge, formatDateTime } from "@/components/studio/ui";
import { db } from "@/db";
import { clients, floorPlans, projects, quotationLines, quotations } from "@/db/schema";
import { checkFit } from "@/lib/fit";
import { mmPerPx, normalisePlan } from "@/lib/plan";
import { requireStaff } from "@/lib/session";
import { deleteDraftQuote, reviseQuote, setQuoteStatus, type QuotePayload } from "../../../../quotes/actions";

export const metadata: Metadata = { title: "Quotation" };

export default async function QuotePage({ params }: { params: Promise<{ id: string; quoteId: string }> }) {
  const me = await requireStaff();
  const { id, quoteId } = await params;
  const uuid = z.string().uuid();
  if (!uuid.safeParse(id).success || !uuid.safeParse(quoteId).success) notFound();

  const [row] = await db
    .select({ q: quotations, project: projects.name, client: clients.name })
    .from(quotations)
    .innerJoin(projects, eq(quotations.projectId, projects.id))
    .innerJoin(clients, eq(projects.clientId, clients.id))
    .where(and(eq(quotations.id, quoteId), eq(quotations.projectId, id)));
  if (!row) notFound();
  const { q } = row;
  const [lines, plans] = await Promise.all([
    db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id)).orderBy(asc(quotationLines.sortOrder)),
    db.select({ data: floorPlans.data }).from(floorPlans).where(eq(floorPlans.projectId, id)),
  ]);
  const fitProblems = plans.reduce((n, p) => {
    const data = normalisePlan(p.data);
    return n + checkFit(data, mmPerPx(data)).filter((i) => i.severity === "error").length;
  }, 0);
  const unpriced = lines.filter((l) => l.unitPricePaise === 0).length;
  const locked = q.status !== "draft";
  const sendWarnings = [
    unpriced ? `${unpriced} line${unpriced === 1 ? " has" : "s have"} no price` : null,
    fitProblems ? `the design has ${fitProblems} fit problem${fitProblems === 1 ? "" : "s"}` : null,
  ].filter(Boolean) as string[];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-ink/10 pb-5">
        <div>
          <p className="text-xs text-ink-soft">
            <Link href={`/studio/projects/${id}`} className="hover:text-olive">
              {row.project}
            </Link>{" "}
            · {row.client}
          </p>
          <h1 className="font-display mt-1 flex flex-wrap items-center gap-3 text-3xl text-ink">
            {q.number}
            {q.version > 1 && <span className="text-xl text-ink-soft">v{q.version}</span>}
            <Badge value={q.status} />
          </h1>
          <p className="mt-1 text-xs text-ink-soft">
            Created {formatDateTime(q.createdAt)}
            {q.sentAt && ` · sent ${formatDateTime(q.sentAt)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/studio/quotes/${q.id}/pdf`} className="rounded-sm px-4 py-2.5 text-sm font-semibold text-ink ring-1 ring-ink/20 hover:bg-linen" data-testid="quote-pdf">
            Download PDF
          </a>
          <a href={`/studio/quotes/${q.id}/xlsx`} className="rounded-sm px-4 py-2.5 text-sm font-semibold text-ink ring-1 ring-ink/20 hover:bg-linen" data-testid="quote-xlsx">
            Download Excel
          </a>
          <a href={`/print/quotes/${q.id}`} target="_blank" rel="noopener" className="rounded-sm px-4 py-2.5 text-sm font-semibold text-ink-soft hover:text-olive hover:underline">
            Print view
          </a>
          {q.status === "draft" && (
            <>
              <QuoteStatusButton action={setQuoteStatus.bind(null, q.id, "sent")} label="Mark as sent" variant="accent" confirm={sendWarnings.length ? `Before sending: ${sendWarnings.join(" and ")}. Send anyway?` : "Mark this quotation as sent? It will be locked; you can revise it later."} />
              <QuoteStatusButton action={deleteDraftQuote.bind(null, q.id)} label="Delete draft" variant="danger" confirm="Delete this draft quotation?" />
            </>
          )}
          {q.status === "sent" && (
            <>
              <QuoteStatusButton action={setQuoteStatus.bind(null, q.id, "accepted")} label="Client accepted" variant="primary" />
              <QuoteStatusButton action={setQuoteStatus.bind(null, q.id, "rejected")} label="Client declined" variant="ghost" />
            </>
          )}
          {q.status !== "draft" && <QuoteStatusButton action={reviseQuote.bind(null, q.id)} label={`Revise (v${q.version + 1})`} variant="ghost" />}
        </div>
      </div>
      {locked && (
        <p className="mb-5 rounded-sm bg-linen px-4 py-3 text-sm text-ink-soft">
          This quotation is {q.status} and locked. Use <strong>Revise</strong> to make a new version.
        </p>
      )}
      {!locked && fitProblems > 0 && (
        <p className="mb-5 rounded-sm bg-[#8a2a1c]/10 px-4 py-3 text-sm text-[#8a2a1c]">
          The design still has {fitProblems} fit problem{fitProblems === 1 ? "" : "s"}. Check the Furnish tab before sending this quote.
        </p>
      )}
      <QuoteEditor
        quoteId={q.id}
        locked={locked}
        isAdmin={me.role === "admin"}
        initialRevision={q.revision}
        initialHead={{ title: q.title, discountPaise: q.discountPaise, gstPercent: q.gstPercent, gstMode: q.gstMode, validUntil: q.validUntil, notes: q.notes, terms: q.terms }}
        initialLines={lines.map((l) => ({ section: l.section, sku: l.sku, description: l.description, quantity: l.quantity, unit: l.unit as QuotePayload["lines"][number]["unit"], unitPricePaise: l.unitPricePaise }))}
      />
    </>
  );
}
