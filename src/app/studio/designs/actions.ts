"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, gt, lt, desc, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { designViews, files, floorPlans } from "@/db/schema";
import { audit } from "@/lib/audit";
import { requireStaff } from "@/lib/session";

const uuid = z.string().uuid();
const MAX_BYTES = 12 * 1024 * 1024;

/** Saves a captured 3D view (a JPEG data URL from the browser) to the project's design presentation. */
export async function addDesignView(planId: string, title: string, dataUrl: string, roomId: string | null) {
  const me = await requireStaff();
  const pid = uuid.parse(planId);
  const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new Error("Not an image.");
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > MAX_BYTES) throw new Error("Image too large.");
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const png = bytes[0] === 0x89 && bytes.toString("ascii", 1, 4) === "PNG";
  if (!jpeg && !png) throw new Error("Not an image.");
  const [plan] = await db.select({ projectId: floorPlans.projectId }).from(floorPlans).where(eq(floorPlans.id, pid));
  if (!plan) throw new Error("Plan not found.");
  const cleanTitle = title.trim().slice(0, 120) || "Design view";

  const id = await db.transaction(async (tx) => {
    const [file] = await tx
      .insert(files)
      .values({ projectId: plan.projectId, name: `${cleanTitle}.${jpeg ? "jpg" : "png"}`, mime: jpeg ? "image/jpeg" : "image/png", size: bytes.length, bytes, uploadedBy: me.id })
      .returning({ id: files.id });
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${designViews.sortOrder}), -1) + 1` })
      .from(designViews)
      .where(eq(designViews.projectId, plan.projectId));
    const [view] = await tx
      .insert(designViews)
      .values({ projectId: plan.projectId, planId: pid, roomId: roomId?.slice(0, 40) ?? null, title: cleanTitle, fileId: file.id, sortOrder: Number(next), createdBy: me.id })
      .returning({ id: designViews.id });
    return view.id;
  });
  await audit(me.id, "design_view.add", "design_view", id, { title: cleanTitle });
  revalidatePath(`/studio/projects/${plan.projectId}`);
  return { id };
}

const editSchema = z.object({ title: z.string().trim().min(1).max(120), caption: z.string().trim().max(300) });

export async function updateDesignView(id: string, fd: FormData) {
  await requireStaff();
  const vid = uuid.parse(id);
  const v = editSchema.parse({ title: fd.get("title"), caption: fd.get("caption") ?? "" });
  const [row] = await db.update(designViews).set(v).where(eq(designViews.id, vid)).returning({ projectId: designViews.projectId });
  if (row) revalidatePath(`/studio/projects/${row.projectId}`);
}

/** Swaps a view with its neighbour in the presentation order. */
export async function moveDesignView(id: string, direction: "up" | "down") {
  await requireStaff();
  const vid = uuid.parse(id);
  const [view] = await db.select().from(designViews).where(eq(designViews.id, vid));
  if (!view) return;
  const [other] = await db
    .select()
    .from(designViews)
    .where(and(eq(designViews.projectId, view.projectId), direction === "up" ? lt(designViews.sortOrder, view.sortOrder) : gt(designViews.sortOrder, view.sortOrder)))
    .orderBy(direction === "up" ? desc(designViews.sortOrder) : asc(designViews.sortOrder))
    .limit(1);
  if (!other) return;
  await db.transaction(async (tx) => {
    await tx.update(designViews).set({ sortOrder: other.sortOrder }).where(eq(designViews.id, view.id));
    await tx.update(designViews).set({ sortOrder: view.sortOrder }).where(eq(designViews.id, other.id));
  });
  revalidatePath(`/studio/projects/${view.projectId}`);
}

export async function deleteDesignView(id: string) {
  const me = await requireStaff();
  const vid = uuid.parse(id);
  const [view] = await db.select().from(designViews).where(eq(designViews.id, vid));
  if (!view) return;
  // The image file goes too (the view row is removed with it by the foreign key).
  await db.delete(files).where(eq(files.id, view.fileId));
  await audit(me.id, "design_view.delete", "design_view", vid, { title: view.title });
  revalidatePath(`/studio/projects/${view.projectId}`);
}
