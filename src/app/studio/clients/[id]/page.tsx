import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { Badge, Card, EmptyState, formatDate, PageHeader, projectTypeLabels } from "@/components/studio/ui";
import { db } from "@/db";
import { clients, projects, users } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { createProject, updateClient } from "../../actions";
import { ClientForm, ProjectForm } from "../../forms";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();

  const [[client], clientProjects, staff] = await Promise.all([
    db.select().from(clients).where(eq(clients.id, id)),
    db.select().from(projects).where(eq(projects.clientId, id)).orderBy(desc(projects.createdAt)),
    db.select({ id: users.id, name: users.name }).from(users).where(eq(users.active, true)).orderBy(asc(users.name)),
  ]);
  if (!client) notFound();

  return (
    <>
      <PageHeader
        eyebrow="Client"
        title={client.name}
        actions={
          client.sourceEnquiryId ? (
            <Link href={`/studio/enquiries/${client.sourceEnquiryId}`} className="text-sm font-semibold text-olive hover:underline">
              View original enquiry
            </Link>
          ) : null
        }
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <Card title="Projects">
            {clientProjects.length === 0 ? (
              <EmptyState>No projects yet.</EmptyState>
            ) : (
              <ul className="divide-y divide-ink/8">
                {clientProjects.map((p) => (
                  <li key={p.id}>
                    <Link href={`/studio/projects/${p.id}`} className="flex items-center justify-between gap-4 py-3 hover:text-olive">
                      <span>
                        <span className="block font-semibold text-ink">{p.name}</span>
                        <span className="text-xs text-ink-soft">
                          {projectTypeLabels[p.type]} · started {formatDate(p.createdAt)}
                        </span>
                      </span>
                      <Badge value={p.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="New project">
            <ProjectForm action={createProject.bind(null, client.id)} staff={staff} initial={{ designerId: me.id }} submitLabel="Create project" />
          </Card>
        </div>
        <Card title="Client details">
          <ClientForm action={updateClient.bind(null, client.id)} initial={client} submitLabel="Save changes" />
        </Card>
      </div>
    </>
  );
}
