import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { PlanDraw, PlanUpload } from "@/components/plan/PlanUpload";
import { CreateQuoteForm } from "@/components/quote/CreateQuoteForm";
import { Badge, Card, EmptyState, formatDateTime, PageHeader } from "@/components/studio/ui";
import { db } from "@/db";
import { clients, designViews, floorPlans, projects, quotationLines, quotations, users } from "@/db/schema";
import { formatArea, mmPerPx, normalisePlan, roomAreaM2 } from "@/lib/plan";
import { formatRupees, quoteTotals } from "@/lib/quote";
import { requireStaff } from "@/lib/session";
import { updateProject } from "../../actions";
import { ProjectForm } from "../../forms";
import { deleteDesignView, moveDesignView, updateDesignView } from "../../designs/actions";
import { createDrawnFloorPlan, createFloorPlan } from "../../plans/actions";
import { createQuoteFromDesign } from "../../quotes/actions";

const floorNames = ["Ground floor", "First floor", "Second floor", "Third floor", "Terrace"];

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();

  const [[row], staff, plans, quotes, quoteLines, views] = await Promise.all([
    db.select({ p: projects, client: clients }).from(projects).innerJoin(clients, eq(projects.clientId, clients.id)).where(eq(projects.id, id)),
    db.select({ id: users.id, name: users.name }).from(users).where(eq(users.active, true)).orderBy(asc(users.name)),
    db
      .select({ id: floorPlans.id, name: floorPlans.name, imageFileId: floorPlans.imageFileId, data: floorPlans.data, updatedAt: floorPlans.updatedAt })
      .from(floorPlans)
      .where(eq(floorPlans.projectId, id))
      .orderBy(asc(floorPlans.sortOrder)),
    db.select().from(quotations).where(eq(quotations.projectId, id)).orderBy(desc(quotations.createdAt)),
    db
      .select({ quotationId: quotationLines.quotationId, quantity: quotationLines.quantity, unitPricePaise: quotationLines.unitPricePaise })
      .from(quotationLines)
      .innerJoin(quotations, eq(quotationLines.quotationId, quotations.id))
      .where(eq(quotations.projectId, id)),
    db.select().from(designViews).where(eq(designViews.projectId, id)).orderBy(asc(designViews.sortOrder)),
  ]);
  const pieces = plans.reduce((n, plan) => n + normalisePlan(plan.data).items.length, 0);
  if (!row) notFound();
  const { p, client } = row;

  return (
    <>
      <PageHeader
        eyebrow="Project"
        title={p.name}
        actions={
          <div className="flex items-center gap-3">
            <Badge value={p.status} />
            <Link href={`/studio/clients/${client.id}`} className="text-sm font-semibold text-olive hover:underline">
              {client.name}
            </Link>
          </div>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card title="Project details">
          <ProjectForm action={updateProject.bind(null, p.id)} staff={staff} initial={p} submitLabel="Save changes" withStatus />
        </Card>
        <div className="space-y-6">
          <Card title="Floor plans">
            {plans.length === 0 ? (
              <EmptyState>Upload the client&apos;s plan to trace it, or draw one from scratch on a scaled grid.</EmptyState>
            ) : (
              <ul className="space-y-2" data-testid="plan-list">
                {plans.map((plan) => {
                  const scale = mmPerPx(plan.data);
                  const area = scale ? plan.data.rooms.reduce((sum, r) => sum + (roomAreaM2(r, scale) ?? 0), 0) : null;
                  return (
                    <li key={plan.id}>
                      <Link href={`/studio/projects/${p.id}/plans/${plan.id}`} className="flex items-center gap-3 rounded-sm p-2 ring-1 ring-ink/8 transition hover:ring-olive/40">
                        {plan.imageFileId ? (
                          // eslint-disable-next-line @next/next/no-img-element -- private, auth-gated file
                          <img src={`/studio/files/${plan.imageFileId}`} alt="" className="h-14 w-20 shrink-0 rounded-sm bg-linen object-contain" loading="lazy" />
                        ) : (
                          <span className="flex h-14 w-20 shrink-0 items-center justify-center rounded-sm bg-linen text-xs font-semibold text-ink-soft" style={{ backgroundImage: "linear-gradient(#d9d1c3 1px, transparent 1px), linear-gradient(90deg, #d9d1c3 1px, transparent 1px)", backgroundSize: "10px 10px" }}>
                            Drawn
                          </span>
                        )}
                        <span className="min-w-0">
                          <span className="block font-semibold text-ink">{plan.name}</span>
                          <span className="block text-xs text-ink-soft">
                            {plan.data.rooms.length} rooms{area ? ` · ${formatArea(area)}` : scale ? "" : " · scale not set"} · edited {formatDateTime(plan.updatedAt)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <details className="group rounded-sm p-3 ring-1 ring-ink/10 open:sm:col-span-2" open={plans.length === 0}>
                <summary className="cursor-pointer text-sm font-semibold text-olive">Upload a floor plan</summary>
                <div className="mt-4">
                  <PlanUpload action={createFloorPlan.bind(null, p.id)} defaultName={floorNames[plans.length] ?? `Floor ${plans.length + 1}`} />
                </div>
              </details>
              <details className="group rounded-sm p-3 ring-1 ring-ink/10 open:sm:col-span-2" data-testid="draw-plan">
                <summary className="cursor-pointer text-sm font-semibold text-olive">Draw a floor plan</summary>
                <div className="mt-4">
                  <PlanDraw action={createDrawnFloorPlan.bind(null, p.id)} defaultName={floorNames[plans.length] ?? `Floor ${plans.length + 1}`} />
                </div>
              </details>
            </div>
            <p className="mt-4 text-xs text-ink-soft">Open a plan to trace it, furnish it and see it in 3D.</p>
          </Card>
          <Card title="Design presentation">
            {views.length === 0 ? (
              <EmptyState>Open a plan&apos;s 3D view, choose a room and its finishes, and use &ldquo;Add this view to the presentation&rdquo;.</EmptyState>
            ) : (
              <ol className="space-y-3" data-testid="view-list">
                {views.map((v, i) => (
                  <li key={v.id} className="flex gap-3 rounded-sm p-2 ring-1 ring-ink/8">
                    {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-gated file */}
                    <img src={`/studio/files/${v.fileId}`} alt="" className="h-16 w-24 shrink-0 rounded-sm bg-linen object-cover" loading="lazy" />
                    <div className="min-w-0 flex-1">
                      <form action={updateDesignView.bind(null, v.id)} className="space-y-1">
                        <input name="title" defaultValue={v.title} maxLength={120} required className="w-full rounded-sm border border-transparent px-1 text-sm font-semibold text-ink hover:border-ink/15 focus:border-olive focus:outline-none" aria-label="Title" />
                        <input name="caption" defaultValue={v.caption} maxLength={300} placeholder="Caption (optional)" className="w-full rounded-sm border border-transparent px-1 text-xs text-ink-soft hover:border-ink/15 focus:border-olive focus:outline-none" aria-label="Caption" />
                        <button type="submit" className="px-1 text-xs font-semibold text-olive hover:underline">
                          Save
                        </button>
                      </form>
                    </div>
                    <div className="flex shrink-0 flex-col gap-1 text-xs">
                      <form action={moveDesignView.bind(null, v.id, "up")}>
                        <button type="submit" disabled={i === 0} className="font-semibold text-ink-soft hover:text-olive disabled:opacity-30" aria-label="Move up">
                          ↑
                        </button>
                      </form>
                      <form action={moveDesignView.bind(null, v.id, "down")}>
                        <button type="submit" disabled={i === views.length - 1} className="font-semibold text-ink-soft hover:text-olive disabled:opacity-30" aria-label="Move down">
                          ↓
                        </button>
                      </form>
                      <form action={deleteDesignView.bind(null, v.id)}>
                        <button type="submit" className="font-semibold text-[#8a2a1c] hover:underline" aria-label="Remove view">
                          ✕
                        </button>
                      </form>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {views.length > 0 && (
                <a href={`/studio/projects/${p.id}/presentation`} className="rounded-sm bg-olive px-3 py-2 text-xs font-semibold text-ivory hover:bg-olive-deep" data-testid="presentation-pdf">
                  Download presentation (PDF)
                </a>
              )}
              {plans.length > 0 && (
                <a href={`/studio/projects/${p.id}/finishes`} className="rounded-sm px-3 py-2 text-xs font-semibold text-olive ring-1 ring-olive/40 hover:bg-linen" data-testid="finish-schedule">
                  Finish schedule (Excel)
                </a>
              )}
            </div>
          </Card>
          <Card title="Quotations">
            {quotes.length > 0 && (
              <ul className="mb-4 divide-y divide-ink/8" data-testid="quote-list">
                {quotes.map((q) => {
                  const t = quoteTotals(
                    quoteLines.filter((l) => l.quotationId === q.id),
                    q.discountPaise,
                    q.gstPercent,
                    q.gstMode,
                  );
                  return (
                    <li key={q.id}>
                      <Link href={`/studio/projects/${p.id}/quotes/${q.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-olive">
                        <span>
                          <span className="block font-semibold text-ink">
                            {q.number}
                            {q.version > 1 ? ` v${q.version}` : ""}
                          </span>
                          <span className="text-xs text-ink-soft">{formatDateTime(q.createdAt)}</span>
                        </span>
                        <span className="text-right">
                          <span className="block text-sm font-semibold text-ink">{formatRupees(t.total)}</span>
                          <Badge value={q.status} />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            <details open={quotes.length === 0}>
              <summary className="cursor-pointer text-sm font-semibold text-olive">New quotation from the design</summary>
              <div className="mt-3">
                <CreateQuoteForm action={createQuoteFromDesign.bind(null, p.id)} pieces={pieces} />
              </div>
            </details>
          </Card>
          <Card title="Client contact">
            <p className="font-semibold text-ink">{client.name}</p>
            <p className="mt-1 text-sm text-ink-soft">{[client.phone, client.email, client.city].filter(Boolean).join(" · ") || "No contact details"}</p>
            <p className="mt-4 text-xs text-ink-soft">
              Created {formatDateTime(p.createdAt)} · updated {formatDateTime(p.updatedAt)}
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
