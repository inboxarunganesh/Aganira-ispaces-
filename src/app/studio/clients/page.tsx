import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, ilike, or, sql } from "drizzle-orm";
import { Card, EmptyState, formatDate, inputClass, PageHeader } from "@/components/studio/ui";
import { db } from "@/db";
import { clients, projects } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { createClient } from "../actions";
import { ClientForm } from "../forms";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireStaff();
  const { q = "" } = await searchParams;
  const term = q.trim().slice(0, 80);
  const like = `%${term.replace(/[%_\\]/g, "\\$&")}%`;

  const rows = await db
    .select({ c: clients, projectCount: sql<number>`count(${projects.id})::int` })
    .from(clients)
    .leftJoin(projects, eq(projects.clientId, clients.id))
    .where(term ? or(ilike(clients.name, like), ilike(clients.email, like), ilike(clients.phone, like), ilike(clients.city, like)) : undefined)
    .groupBy(clients.id)
    .orderBy(desc(clients.createdAt))
    .limit(200);

  return (
    <>
      <PageHeader eyebrow="Studio" title="Clients" />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div>
          <form className="mb-4">
            <input name="q" defaultValue={term} placeholder="Search by name, email, phone or city" className={inputClass} aria-label="Search clients" />
          </form>
          {rows.length === 0 ? (
            <EmptyState>{term ? "No clients match that search." : "No clients yet. Convert an enquiry or add one here."}</EmptyState>
          ) : (
            <ul className="divide-y divide-ink/8 rounded-sm bg-white ring-1 ring-ink/8">
              {rows.map(({ c, projectCount }) => (
                <li key={c.id}>
                  <Link href={`/studio/clients/${c.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-linen/50">
                    <span>
                      <span className="block font-semibold text-ink">{c.name}</span>
                      <span className="text-xs text-ink-soft">{[c.city, c.phone, c.email].filter(Boolean).join(" · ") || "No contact details"}</span>
                    </span>
                    <span className="text-right text-xs text-ink-soft">
                      {projectCount} project{projectCount === 1 ? "" : "s"}
                      <span className="block">since {formatDate(c.createdAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Card title="Add a client">
          <ClientForm action={createClient} submitLabel="Add client" />
        </Card>
      </div>
    </>
  );
}
