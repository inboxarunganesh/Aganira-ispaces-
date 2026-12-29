import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { Badge, Button, Card, formatDateTime, inputClass, labelClass, PageHeader, projectTypeLabels } from "@/components/studio/ui";
import { db } from "@/db";
import { clients, enquiries, enquiryStatus, users } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { convertEnquiry, updateEnquiry } from "../../actions";

export default async function EnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();

  const [[enq], staff, [client]] = await Promise.all([
    db.select().from(enquiries).where(eq(enquiries.id, id)),
    db.select({ id: users.id, name: users.name }).from(users).where(eq(users.active, true)).orderBy(asc(users.name)),
    db.select({ id: clients.id }).from(clients).where(eq(clients.sourceEnquiryId, id)),
  ]);
  if (!enq) notFound();

  return (
    <>
      <PageHeader eyebrow="Enquiry" title={enq.name} actions={<Badge value={enq.status} />} />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card title="Request">
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-ink-soft">Email</dt>
              <dd>
                <a href={`mailto:${enq.email}`} className="font-semibold text-olive hover:underline">
                  {enq.email}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-ink-soft">Phone</dt>
              <dd>
                {enq.phone ? (
                  <a href={`tel:${enq.phone}`} className="font-semibold text-olive hover:underline">
                    {enq.phone}
                  </a>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-ink-soft">City</dt>
              <dd className="font-semibold">{enq.city ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-ink-soft">Project type</dt>
              <dd className="font-semibold">{projectTypeLabels[enq.projectType]}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-ink-soft">Message</dt>
              <dd className="mt-1 whitespace-pre-wrap text-ink">{enq.message}</dd>
            </div>
            <div className="sm:col-span-2 text-xs text-ink-soft">Received {formatDateTime(enq.createdAt)}</div>
          </dl>
        </Card>

        <div className="space-y-6">
          <Card title="Follow-up">
            <form key={enq.updatedAt.getTime()} action={updateEnquiry.bind(null, enq.id)} className="space-y-4">
              <label className={labelClass}>
                Status
                <select name="status" defaultValue={enq.status} className={`${inputClass} capitalize`}>
                  {enquiryStatus.enumValues.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Assigned designer
                <select name="assignedTo" defaultValue={enq.assignedTo ?? ""} className={inputClass}>
                  <option value="">Unassigned</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Internal notes
                <textarea name="notes" rows={4} defaultValue={enq.notes ?? ""} className={inputClass} />
              </label>
              <Button type="submit">Save</Button>
            </form>
          </Card>
          <Card title="Next step">
            {client ? (
              <a href={`/studio/clients/${client.id}`} className="text-sm font-semibold text-olive hover:underline">
                This enquiry has been converted. Open the client →
              </a>
            ) : (
              <form action={convertEnquiry.bind(null, enq.id)} className="space-y-3">
                <p className="text-sm text-ink-soft">Create a client record and a draft project from this enquiry.</p>
                <Button type="submit" variant="accent">
                  Convert to client and project
                </Button>
              </form>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
