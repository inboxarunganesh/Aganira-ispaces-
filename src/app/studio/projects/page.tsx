import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Badge, EmptyState, formatDate, PageHeader, projectTypeLabels } from "@/components/studio/ui";
import { db } from "@/db";
import { clients, projects, projectStatuses, users } from "@/db/schema";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ status?: string; mine?: string }> }) {
  const me = await requireStaff();
  const { status, mine } = await searchParams;
  const statusFilter = (projectStatuses as readonly string[]).includes(status ?? "") ? (status as (typeof projectStatuses)[number]) : undefined;
  const designer = alias(users, "designer");

  const rows = await db
    .select({ p: projects, client: clients.name, designer: designer.name })
    .from(projects)
    .innerJoin(clients, eq(projects.clientId, clients.id))
    .leftJoin(designer, eq(projects.designerId, designer.id))
    .where(and(statusFilter ? eq(projects.status, statusFilter) : undefined, mine ? eq(projects.designerId, me.id) : undefined))
    .orderBy(desc(projects.updatedAt))
    .limit(300);

  const tab = (label: string, href: string, on: boolean) => (
    <Link
      key={href}
      href={href}
      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize ring-1 ${on ? "bg-olive text-ivory ring-olive" : "bg-white text-ink-soft ring-ink/10 hover:ring-olive/40"}`}
    >
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader eyebrow="Studio" title="Projects" />
      <div className="mb-5 flex flex-wrap gap-2">
        {tab("All", "/studio/projects", !statusFilter && !mine)}
        {tab("Mine", "/studio/projects?mine=1", !statusFilter && !!mine)}
        {projectStatuses.map((s) => tab(s.replace("-", " "), `/studio/projects?status=${s}`, statusFilter === s && !mine))}
      </div>
      {rows.length === 0 ? (
        <EmptyState>No projects here. Projects are created from a client&apos;s page or by converting an enquiry.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-sm bg-white ring-1 ring-ink/8">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-ink/10 text-xs tracking-wide text-ink-soft uppercase">
              <tr>
                <th className="px-4 py-3 font-semibold">Project</th>
                <th className="px-4 py-3 font-semibold">Client</th>
                <th className="px-4 py-3 font-semibold">Designer</th>
                <th className="px-4 py-3 font-semibold">Updated</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/6">
              {rows.map(({ p, client, designer }) => (
                <tr key={p.id} className="hover:bg-linen/50">
                  <td className="px-4 py-3">
                    <Link href={`/studio/projects/${p.id}`} className="font-semibold text-ink hover:text-olive">
                      {p.name}
                    </Link>
                    <span className="block text-xs text-ink-soft">{projectTypeLabels[p.type]}</span>
                  </td>
                  <td className="px-4 py-3 text-ink-soft">{client}</td>
                  <td className="px-4 py-3 text-ink-soft">{designer ?? "—"}</td>
                  <td className="px-4 py-3 text-ink-soft">{formatDate(p.updatedAt)}</td>
                  <td className="px-4 py-3">
                    <Badge value={p.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
