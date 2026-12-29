"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { files, floorPlans, projects } from "@/db/schema";
import { audit } from "@/lib/audit";
import { DEFAULT_WALL_MM, emptyPlan, newId, parseLengthToMm, planDataSchema, type PlanData } from "@/lib/plan";
import { requireStaff } from "@/lib/session";
import type { ActionState } from "../actions";

const uuid = z.string().uuid();
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024;

/** Identifies a file by its first bytes rather than trusting the browser's MIME type. */
function sniff(buf: Buffer): "image/png" | "image/jpeg" | "image/webp" | "application/pdf" | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG") return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buf.toString("ascii", 0, 5) === "%PDF-") return "application/pdf";
  return null;
}

const uploadMeta = z.object({
  name: z.string().trim().min(1, "Name the floor, e.g. Ground floor.").max(60),
  imageWidth: z.coerce.number().int().min(100).max(12000),
  imageHeight: z.coerce.number().int().min(100).max(12000),
});

/** Uploads a plan image (and, for PDFs, the original document) and creates an empty floor plan for tracing. */
export async function createFloorPlan(projectId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireStaff();
  const pid = uuid.parse(projectId);
  const meta = uploadMeta.safeParse({ name: fd.get("name"), imageWidth: fd.get("imageWidth"), imageHeight: fd.get("imageHeight") });
  if (!meta.success) return { status: "error", message: meta.error.issues[0]?.message ?? "Please check the form." };

  const image = fd.get("image");
  if (!(image instanceof File) || image.size === 0) return { status: "error", message: "Choose a plan file to upload." };
  if (image.size > MAX_IMAGE_BYTES) return { status: "error", message: "That plan image is too large (15 MB maximum)." };
  const imageBytes = Buffer.from(await image.arrayBuffer());
  const imageMime = sniff(imageBytes);
  if (!imageMime || imageMime === "application/pdf") return { status: "error", message: "Upload a JPG, PNG, WebP or PDF plan." };

  const original = fd.get("original");
  let originalBytes: Buffer | null = null;
  if (original instanceof File && original.size > 0) {
    if (original.size > MAX_ORIGINAL_BYTES) return { status: "error", message: "That PDF is too large (25 MB maximum)." };
    originalBytes = Buffer.from(await original.arrayBuffer());
    if (sniff(originalBytes) !== "application/pdf") return { status: "error", message: "The original file isn't a valid PDF." };
  }

  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, pid));
  if (!project) return { status: "error", message: "Project not found." };

  const planId = await db.transaction(async (tx) => {
    const [img] = await tx
      .insert(files)
      .values({ projectId: pid, name: image.name.slice(0, 200) || "plan", mime: imageMime, size: imageBytes.length, bytes: imageBytes, uploadedBy: me.id })
      .returning({ id: files.id });
    let originalId: string | null = null;
    if (originalBytes && original instanceof File) {
      const [orig] = await tx
        .insert(files)
        .values({ projectId: pid, name: original.name.slice(0, 200) || "plan.pdf", mime: "application/pdf", size: originalBytes.length, bytes: originalBytes, uploadedBy: me.id })
        .returning({ id: files.id });
      originalId = orig.id;
    }
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${floorPlans.sortOrder}), -1)::int + 1` })
      .from(floorPlans)
      .where(eq(floorPlans.projectId, pid));
    const [plan] = await tx
      .insert(floorPlans)
      .values({
        projectId: pid,
        name: meta.data.name,
        sortOrder: next,
        imageFileId: img.id,
        imageWidth: meta.data.imageWidth,
        imageHeight: meta.data.imageHeight,
        originalFileId: originalId,
        data: emptyPlan(),
        createdBy: me.id,
        updatedBy: me.id,
      })
      .returning({ id: floorPlans.id });
    return plan.id;
  });

  await audit(me.id, "plan.created", "floor_plan", planId, { projectId: pid });
  redirect(`/studio/projects/${pid}/plans/${planId}`);
}

const DRAW_MM_PX = 5; // drawn plans: 5 mm per pixel
const DRAW_MARGIN_MM = 2000;

/** Creates a floor plan to draw from scratch: a blank grid sized to the plot, optionally with its outer walls. */
export async function createDrawnFloorPlan(projectId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireStaff();
  const pid = uuid.parse(projectId);
  const name = z.string().trim().min(1, "Name the floor, e.g. Ground floor.").max(60).safeParse(fd.get("name"));
  if (!name.success) return { status: "error", message: name.error.issues[0]?.message ?? "Name the floor." };
  const widthMm = parseLengthToMm(String(fd.get("width") ?? ""));
  const depthMm = parseLengthToMm(String(fd.get("depth") ?? ""));
  if (!widthMm || !depthMm || widthMm < 2000 || depthMm < 2000 || widthMm > 50000 || depthMm > 50000)
    return { status: "error", message: "Give the plot's width and depth between 2 m and 50 m, e.g. 30' and 40', or 9 m and 12 m." };

  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, pid));
  if (!project) return { status: "error", message: "Project not found." };

  const px = (mm: number) => mm / DRAW_MM_PX;
  const m = px(DRAW_MARGIN_MM);
  const imageWidth = Math.round(px(widthMm + DRAW_MARGIN_MM * 2));
  const imageHeight = Math.round(px(depthMm + DRAW_MARGIN_MM * 2));
  const data = emptyPlan();
  data.calibration = { a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, lengthMm: 1000 * DRAW_MM_PX, source: "manual" };
  if (fd.get("outline")) {
    // Wall centre lines sit half a wall inside the plot line.
    const h = px(DEFAULT_WALL_MM / 2);
    const x0 = m + h;
    const y0 = m + h;
    const x1 = m + px(widthMm) - h;
    const y1 = m + px(depthMm) - h;
    const corners = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    data.walls = corners.map((a, i) => ({ id: newId(), a, b: corners[(i + 1) % 4], thicknessMm: DEFAULT_WALL_MM }));
  }

  const planId = await db.transaction(async (tx) => {
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${floorPlans.sortOrder}), -1)::int + 1` })
      .from(floorPlans)
      .where(eq(floorPlans.projectId, pid));
    const [plan] = await tx
      .insert(floorPlans)
      .values({ projectId: pid, name: name.data, sortOrder: next, imageFileId: null, imageWidth, imageHeight, data, createdBy: me.id, updatedBy: me.id })
      .returning({ id: floorPlans.id });
    return plan.id;
  });

  await audit(me.id, "plan.created", "floor_plan", planId, { projectId: pid, drawn: true });
  redirect(`/studio/projects/${pid}/plans/${planId}`);
}

export type SaveResult = { ok: true; revision: number; savedAt: string } | { ok: false; reason: "conflict" | "invalid" | "missing"; message: string };

/** Saves traced geometry. Rejects the save if someone else saved since `baseRevision`. */
export async function savePlanData(planId: string, baseRevision: number, data: PlanData): Promise<SaveResult> {
  const me = await requireStaff();
  const parsed = planDataSchema.safeParse(data);
  if (!parsed.success) return { ok: false, reason: "invalid", message: "The plan contains invalid geometry and wasn't saved." };

  const [row] = await db
    .update(floorPlans)
    .set({ data: parsed.data, revision: sql`${floorPlans.revision} + 1`, updatedBy: me.id })
    .where(and(eq(floorPlans.id, uuid.parse(planId)), eq(floorPlans.revision, baseRevision)))
    .returning({ revision: floorPlans.revision, updatedAt: floorPlans.updatedAt });

  if (!row) {
    const [exists] = await db.select({ id: floorPlans.id }).from(floorPlans).where(eq(floorPlans.id, planId));
    return exists
      ? { ok: false, reason: "conflict", message: "Someone else saved this plan since you opened it. Reload to see their changes." }
      : { ok: false, reason: "missing", message: "This plan no longer exists." };
  }
  return { ok: true, revision: row.revision, savedAt: row.updatedAt.toISOString() };
}

export async function renameFloorPlan(planId: string, name: string): Promise<ActionState> {
  const me = await requireStaff();
  const clean = z.string().trim().min(1).max(60).safeParse(name);
  if (!clean.success) return { status: "error", message: "Enter a name up to 60 characters." };
  const [row] = await db
    .update(floorPlans)
    .set({ name: clean.data })
    .where(eq(floorPlans.id, uuid.parse(planId)))
    .returning({ projectId: floorPlans.projectId });
  if (row) {
    await audit(me.id, "plan.renamed", "floor_plan", planId);
    revalidatePath(`/studio/projects/${row.projectId}`);
  }
  return { status: "success", message: "Renamed." };
}

export async function deleteFloorPlan(planId: string) {
  const me = await requireStaff();
  const pid = uuid.parse(planId);
  const [plan] = await db.select().from(floorPlans).where(eq(floorPlans.id, pid));
  if (!plan) redirect("/studio/projects");
  await db.transaction(async (tx) => {
    await tx.delete(floorPlans).where(eq(floorPlans.id, pid));
    for (const fid of [plan.imageFileId, plan.originalFileId]) if (fid) await tx.delete(files).where(eq(files.id, fid));
  });
  await audit(me.id, "plan.deleted", "floor_plan", pid, { projectId: plan.projectId, name: plan.name });
  redirect(`/studio/projects/${plan.projectId}`);
}
