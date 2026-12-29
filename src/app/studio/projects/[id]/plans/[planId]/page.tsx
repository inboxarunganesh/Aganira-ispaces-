import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { FurnishEditor } from "@/components/plan/FurnishEditor";
import { PlanEditor } from "@/components/plan/PlanEditor";
import { Plan3DLoader } from "@/components/plan/three/Plan3DLoader";
import { db } from "@/db";
import { catalogItems, floorPlans, projects, themes } from "@/db/schema";
import { normalisePlan } from "@/lib/plan";
import { requireStaff } from "@/lib/session";
import { deleteFloorPlan } from "../../../../plans/actions";
import { DeletePlanButton, PlanTitle } from "./PlanTitle";

export const metadata: Metadata = { title: "Floor plan" };

const views = [
  { id: "trace", label: "Trace" },
  { id: "furnish", label: "Furnish" },
  { id: "3d", label: "3D" },
] as const;

export default async function PlanPage({ params, searchParams }: { params: Promise<{ id: string; planId: string }>; searchParams: Promise<{ view?: string }> }) {
  await requireStaff();
  const { id, planId } = await params;
  const requested = (await searchParams).view;
  const view = views.some((v) => v.id === requested) ? (requested as (typeof views)[number]["id"]) : "trace";
  const uuid = z.string().uuid();
  if (!uuid.safeParse(id).success || !uuid.safeParse(planId).success) notFound();

  const [row] = await db
    .select({ plan: floorPlans, projectName: projects.name })
    .from(floorPlans)
    .innerJoin(projects, eq(floorPlans.projectId, projects.id))
    .where(and(eq(floorPlans.id, planId), eq(floorPlans.projectId, id)));
  if (!row) notFound();
  const { plan } = row;
  const data = normalisePlan(plan.data);
  const themeRows = view === "trace" ? [] : await db.select().from(themes).where(eq(themes.active, true)).orderBy(asc(themes.sortOrder));
  const catalog =
    view === "furnish"
      ? await db
          .select({
            sku: catalogItems.sku,
            name: catalogItems.name,
            category: catalogItems.category,
            model: catalogItems.model,
            widthMm: catalogItems.widthMm,
            depthMm: catalogItems.depthMm,
            heightMm: catalogItems.heightMm,
            clearanceMm: catalogItems.clearanceMm,
          })
          .from(catalogItems)
          .where(eq(catalogItems.active, true))
          .orderBy(asc(catalogItems.sortOrder))
      : [];
  // A plan drawn from scratch has no image: the editors show a scaled grid instead.
  const imageUrl = plan.imageFileId ? `/studio/files/${plan.imageFileId}` : null;

  return (
    <div className="flex h-[calc(100svh-4rem)] min-h-[640px] flex-col lg:h-[calc(100svh-5rem)]">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-ink-soft">
            <Link href="/studio/projects" className="hover:text-olive">
              Projects
            </Link>{" "}
            /{" "}
            <Link href={`/studio/projects/${id}`} className="hover:text-olive">
              {row.projectName}
            </Link>
          </p>
          <PlanTitle planId={plan.id} name={plan.name} />
        </div>
        <nav aria-label="Plan views" className="flex rounded-sm bg-white p-1 ring-1 ring-ink/10">
          {views.map((v) => (
            <Link
              key={v.id}
              href={`/studio/projects/${id}/plans/${plan.id}${v.id === "trace" ? "" : `?view=${v.id}`}`}
              aria-current={view === v.id ? "page" : undefined}
              className={`rounded-sm px-4 py-1.5 text-sm font-semibold transition ${view === v.id ? "bg-olive text-ivory" : "text-ink-soft hover:bg-linen"}`}
            >
              {v.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-4 text-xs font-semibold">
          {plan.originalFileId && (
            <a href={`/studio/files/${plan.originalFileId}`} target="_blank" rel="noopener" className="text-olive hover:underline">
              Original PDF
            </a>
          )}
          <form action={deleteFloorPlan.bind(null, plan.id)}>
            <DeletePlanButton />
          </form>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {view === "trace" && (
          <PlanEditor planId={plan.id} pdfUrl={plan.originalFileId ? `/studio/files/${plan.originalFileId}` : null} imageUrl={imageUrl} imageWidth={plan.imageWidth} imageHeight={plan.imageHeight} initialData={data} initialRevision={plan.revision} />
        )}
        {view === "furnish" && (
          <FurnishEditor
            planId={plan.id}
            imageUrl={imageUrl}
            imageWidth={plan.imageWidth}
            imageHeight={plan.imageHeight}
            initialData={data}
            initialRevision={plan.revision}
            catalog={catalog}
            themes={themeRows.map((t) => ({
              slug: t.slug,
              name: t.name,
              note: t.note,
              swatch: [t.palette.floor.base, t.palette.wall, t.palette.wood, t.palette.fabric, t.palette.accent],
            }))}
          />
        )}
        {view === "3d" && (
          <Plan3DLoader planId={plan.id} initialData={data} initialRevision={plan.revision} themes={themeRows.map((t) => ({ slug: t.slug, name: t.name, palette: t.palette }))} />
        )}
      </div>
    </div>
  );
}
