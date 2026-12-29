import Link from "next/link";
import { desc, eq, notInArray, sql } from "drizzle-orm";
import { Badge, Card, EmptyState, formatDate, PageHeader, projectTypeLabels } from "@/components/studio/ui";
import { db } from "@/db";
import { clients, enquiries, projects } from "@/db/schema";
import { requireStaff } from "@/lib/session";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ password?: string }> }) {
  const me = await requireStaff();
  const { password } = await searchParams;

  const count = sql<number>`count(*)::int`;
  const [[newEnquiries], [activeProjects], [clientCount], recentEnquiries, myProjects] = await Promise.all([
    db.select({ n: count }).from(enquiries).where(eq(enquiries.status, "new")),
    db.select({ n: count }).from(projects).where(notInArray(projects.status, ["completed", "cancelled"])),
    db.select({ n: count }).from(clients),
    db.select().from(enquiries).orderBy(desc(enquiries.createdAt)).limit(6),
    db
      .select({ id: projects.id, name: projects.name, status: projects.status, client: clients.name, updatedAt: projects.updatedAt })
      .from(projects)
      .innerJoin(clients, eq(projects.clientId, clients.id))
      .where(eq(projects.designerId, me.id))
      .orderBy(desc(projects.updatedAt))
      .limit(6),
  ]);

  const stats = [
    { label: "New enquiries", value: newEnquiries.n, href: "/studio/enquiries?status=new" },
    { label: "Active projects", value: activeProjects.n, href: "/studio/projects" },
    { label: "Clients", value: clientCount.n, href: "/studio/clients" },
  ];

  return (
    <>
      <PageHeader eyebrow="Design studio" title={`Welcome, ${me.name.split(" ")[0]}`} />
      {password === "changed" && <p className="mb-6 rounded-sm bg-olive/10 px-4 py-3 text-sm text-olive">Your password has been updated.</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="rounded-sm bg-white p-5 ring-1 ring-ink/8 transition hover:ring-olive/40">
            <p className="text-sm text-ink-soft">{s.label}</p>
            <p className="font-display mt-2 text-4xl text-ink">{s.value}</p>
          </Link>
        ))}
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <Card title="Latest enquiries">
          {recentEnquiries.length === 0 ? (
            <EmptyState>No enquiries yet. Requests from the website&apos;s consultation form appear here.</EmptyState>
          ) : (
            <ul className="divide-y divide-ink/8">
              {recentEnquiries.map((e) => (
                <li key={e.id}>
                  <Link href={`/studio/enquiries/${e.id}`} className="flex items-center justify-between gap-4 py-3 hover:text-olive">
                    <span>
                      <span className="block font-semibold text-ink">{e.name}</span>
                      <span className="text-xs text-ink-soft">
                        {projectTypeLabels[e.projectType]} · {formatDate(e.createdAt)}
                      </span>
                    </span>
                    <Badge value={e.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="My projects">
          {myProjects.length === 0 ? (
            <EmptyState>No projects assigned to you yet.</EmptyState>
          ) : (
            <ul className="divide-y divide-ink/8">
              {myProjects.map((p) => (
                <li key={p.id}>
                  <Link href={`/studio/projects/${p.id}`} className="flex items-center justify-between gap-4 py-3 hover:text-olive">
                    <span>
                      <span className="block font-semibold text-ink">{p.name}</span>
                      <span className="text-xs text-ink-soft">{p.client}</span>
                    </span>
                    <Badge value={p.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
