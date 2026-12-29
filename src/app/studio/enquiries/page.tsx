import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Badge, EmptyState, formatDate, PageHeader, projectTypeLabels } from "@/components/studio/ui";
import { db } from "@/db";
import { enquiries, enquiryStatus, users } from "@/db/schema";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Enquiries" };

const filters = ["all", ...enquiryStatus.enumValues] as const;

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaff();
  const { status = "all" } = await searchParams;
  const active = (filters as readonly string[]).includes(status) ? status : "all";

  const rows = await db
    .select({ e: enquiries, assignee: users.name })
    .from(enquiries)
    .leftJoin(users, eq(enquiries.assignedTo, users.id))
    .where(active === "all" ? undefined : eq(enquiries.status, active as (typeof enquiryStatus.enumValues)[number]))
    .orderBy(desc(enquiries.createdAt))
    .limit(200);

  return (
    <>
      <PageHeader eyebrow="Website" title="Enquiries" />
      <div className="mb-5 flex flex-wrap gap-2">
        {filters.map((f) => (
          <Link
            key={f}
            href={f === "all" ? "/studio/enquiries" : `/studio/enquiries?status=${f}`}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize ring-1 ${active === f ? "bg-olive text-ivory ring-olive" : "bg-white text-ink-soft ring-ink/10 hover:ring-olive/40"}`}
          >
            {f}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState>No enquiries here yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-sm bg-white ring-1 ring-ink/8">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-ink/10 text-xs tracking-wide text-ink-soft uppercase">
              <tr>
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Project</th>
                <th className="px-4 py-3 font-semibold">City</th>
                <th className="px-4 py-3 font-semibold">Assigned</th>
                <th className="px-4 py-3 font-semibold">Received</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/6">
              {rows.map(({ e, assignee }) => (
                <tr key={e.id} className="hover:bg-linen/50">
                  <td className="px-4 py-3">
                    <Link href={`/studio/enquiries/${e.id}`} className="font-semibold text-ink hover:text-olive">
                      {e.name}
                    </Link>
                    <span className="block text-xs text-ink-soft">{e.email}</span>
                  </td>
                  <td className="px-4 py-3 text-ink-soft">{projectTypeLabels[e.projectType]}</td>
                  <td className="px-4 py-3 text-ink-soft">{e.city ?? "—"}</td>
                  <td className="px-4 py-3 text-ink-soft">{assignee ?? "—"}</td>
                  <td className="px-4 py-3 text-ink-soft">{formatDate(e.createdAt)}</td>
                  <td className="px-4 py-3">
                    <Badge value={e.status} />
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
