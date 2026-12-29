import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { LogoMark } from "@/components/brand/Logo";
import { db } from "@/db";
import { clients, projects, quotationLines, quotations } from "@/db/schema";
import { companyDetails } from "@/lib/company";
import { amountInWords, formatPaise, lineTotalPaise, quoteTotals } from "@/lib/quote";
import { currentStaff } from "@/lib/session";
import { PrintButton } from "./PrintButton";

export const metadata: Metadata = { title: "Quotation", robots: { index: false, follow: false } };

const date = (d: Date | string | null) => (d ? new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date(d)) : "—");
const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toLocaleString("en-IN", { maximumFractionDigits: 2 }));

/** A4 quotation for printing or "Save as PDF". */
export default async function PrintQuote({ params }: { params: Promise<{ quoteId: string }> }) {
  if (!(await currentStaff())) redirect("/staff");
  const { quoteId } = await params;
  if (!z.string().uuid().safeParse(quoteId).success) notFound();
  const [row] = await db
    .select({ q: quotations, project: projects, client: clients })
    .from(quotations)
    .innerJoin(projects, eq(quotations.projectId, projects.id))
    .innerJoin(clients, eq(projects.clientId, clients.id))
    .where(eq(quotations.id, quoteId));
  if (!row) notFound();
  const { q, project, client } = row;
  const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id)).orderBy(asc(quotationLines.sortOrder));
  const totals = quoteTotals(lines, q.discountPaise, q.gstPercent, q.gstMode);
  const sections = [...new Set(lines.map((l) => l.section))];
  const company = companyDetails();
  let n = 0;

  return (
    <main className="min-h-svh bg-linen py-8 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 14mm 12mm; } @media print { .no-print { display: none !important; } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] justify-end gap-3 px-4">
        <PrintButton />
      </div>
      <article className="mx-auto max-w-[210mm] bg-white px-10 py-10 text-[12.5px] leading-relaxed text-ink shadow-sm print:max-w-none print:px-0 print:py-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-2 border-olive pb-5">
          <div className="flex items-center gap-3">
            <LogoMark className="h-12 w-auto" />
            <div>
              <p className="font-display text-lg tracking-[0.3em]">
                <span className="text-olive">AGANIRA</span> <span className="text-bronze">iSPACES</span>
              </p>
              {company.address && <p className="whitespace-pre-line text-xs text-ink-soft">{company.address}</p>}
              <p className="text-xs text-ink-soft">{[company.phone, company.email].filter(Boolean).join(" · ")}</p>
              {company.gstin && <p className="text-xs text-ink-soft">GSTIN {company.gstin}</p>}
            </div>
          </div>
          <div className="text-right">
            <p className="font-display text-2xl text-olive">Quotation</p>
            <p className="font-semibold">
              {q.number}
              {q.version > 1 ? ` (v${q.version})` : ""}
            </p>
            <p className="text-xs text-ink-soft">Date {date(q.sentAt ?? q.createdAt)}</p>
            {q.validUntil && <p className="text-xs text-ink-soft">Valid until {date(q.validUntil)}</p>}
            {q.status === "draft" && <p className="mt-1 text-xs font-semibold text-bronze-deep">DRAFT</p>}
          </div>
        </header>

        <section className="mt-5 grid grid-cols-2 gap-6">
          <div>
            <p className="eyebrow text-[0.6rem] text-bronze">Prepared for</p>
            <p className="mt-1 font-semibold">{client.name}</p>
            {client.address && <p className="text-xs text-ink-soft">{client.address}</p>}
            <p className="text-xs text-ink-soft">{[client.city, client.phone, client.email].filter(Boolean).join(" · ")}</p>
          </div>
          <div>
            <p className="eyebrow text-[0.6rem] text-bronze">Project</p>
            <p className="mt-1 font-semibold">{q.title}</p>
            {project.siteAddress && <p className="text-xs text-ink-soft">Site: {project.siteAddress}</p>}
          </div>
        </section>

        <table className="mt-6 w-full border-collapse">
          <thead>
            <tr className="border-b border-ink/30 text-left text-[0.65rem] tracking-wider text-ink-soft uppercase">
              <th className="w-8 py-2 pr-2">#</th>
              <th className="py-2 pr-2">Description</th>
              <th className="w-16 py-2 pr-2 text-right">Qty</th>
              <th className="w-16 py-2 pr-2">Unit</th>
              <th className="w-28 py-2 pr-2 text-right">Rate</th>
              <th className="w-32 py-2 text-right">Amount</th>
            </tr>
          </thead>
          {sections.map((section) => {
            const ls = lines.filter((l) => l.section === section);
            return (
              <tbody key={section} className="break-inside-avoid-page">
                <tr>
                  <td colSpan={6} className="pt-4 pb-1 font-semibold text-olive">
                    {section}
                  </td>
                </tr>
                {ls.map((l) => (
                  <tr key={l.id} className="border-b border-ink/8 align-top">
                    <td className="py-1.5 pr-2 text-ink-soft">{++n}</td>
                    <td className="py-1.5 pr-2">{l.description}</td>
                    <td className="py-1.5 pr-2 text-right">{qty(l.quantity)}</td>
                    <td className="py-1.5 pr-2">{l.unit}</td>
                    <td className="py-1.5 pr-2 text-right">{l.unitPricePaise ? formatPaise(l.unitPricePaise) : "—"}</td>
                    <td className="py-1.5 text-right">{formatPaise(lineTotalPaise(l))}</td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>

        <section className="mt-6 flex justify-end break-inside-avoid">
          <dl className="w-72 space-y-1">
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd>{formatPaise(totals.subtotal)}</dd>
            </div>
            {totals.discount > 0 && (
              <div className="flex justify-between">
                <dt>Discount</dt>
                <dd>− {formatPaise(totals.discount)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt>Taxable value</dt>
              <dd>{formatPaise(totals.taxable)}</dd>
            </div>
            {q.gstMode === "intra" ? (
              <>
                <div className="flex justify-between">
                  <dt>CGST {q.gstPercent / 2}%</dt>
                  <dd>{formatPaise(totals.cgst)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>SGST {q.gstPercent / 2}%</dt>
                  <dd>{formatPaise(totals.sgst)}</dd>
                </div>
              </>
            ) : (
              <div className="flex justify-between">
                <dt>IGST {q.gstPercent}%</dt>
                <dd>{formatPaise(totals.igst)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t-2 border-olive pt-1.5 text-base font-semibold">
              <dt>Total</dt>
              <dd>{formatPaise(totals.total)}</dd>
            </div>
          </dl>
        </section>
        <p className="mt-2 text-right text-xs text-ink-soft italic">{amountInWords(totals.total)}</p>

        {(q.notes || q.terms) && (
          <section className="mt-8 grid grid-cols-2 gap-6 break-inside-avoid text-xs">
            {q.notes && (
              <div>
                <p className="eyebrow text-[0.6rem] text-bronze">Notes</p>
                <p className="mt-1 whitespace-pre-line text-ink-soft">{q.notes}</p>
              </div>
            )}
            {q.terms && (
              <div>
                <p className="eyebrow text-[0.6rem] text-bronze">Terms</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink-soft">
                  {q.terms.split("\n").filter(Boolean).map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        <footer className="mt-12 flex items-end justify-between break-inside-avoid border-t border-ink/10 pt-4 text-xs text-ink-soft">
          <p>Thank you for the opportunity to design your home.</p>
          <div className="text-right">
            <div className="mb-1 h-10" />
            <p className="border-t border-ink/30 pt-1">For {company.name}</p>
          </div>
        </footer>
      </article>
    </main>
  );
}
