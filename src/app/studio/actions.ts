"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { db } from "@/db";
import { clients, enquiries, enquiryStatus, projects, projectStatuses, projectTypes, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { hashPassword, passwordProblem, temporaryPassword, verifyPassword } from "@/lib/passwords";
import { requireAdmin, requireStaff } from "@/lib/session";

/** `savedAt` lets edit forms remount with the freshly saved values (uncontrolled selects otherwise keep their first value). */
export type ActionState = { status: "idle" | "success" | "error"; message?: string; secret?: string; savedAt?: number };

const uuid = z.string().uuid();
const optional = z
  .string()
  .trim()
  .max(500)
  .transform((v) => v || null)
  .nullable()
  .optional();
const fields = (fd: FormData) => Object.fromEntries(fd) as Record<string, string>;
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Please check the form.";

/* --------------------------------------------------------------- account */

export async function signOutAction() {
  await signOut({ redirectTo: "/staff" });
}

export async function changePassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireStaff({ allowPendingPasswordChange: true });
  const { current, next, confirm } = fields(fd);
  if (!(await verifyPassword(current ?? "", me.passwordHash))) return { status: "error", message: "Your current password isn't right." };
  const problem = passwordProblem(next ?? "", me.email);
  if (problem) return { status: "error", message: problem };
  if (next !== confirm) return { status: "error", message: "The new passwords don't match." };
  if (next === current) return { status: "error", message: "Choose a password different from the current one." };

  // Bumping the session version signs out every other device; then sign this one back in.
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(next), mustChangePassword: false, sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, me.id));
  await audit(me.id, "auth.password_changed", "user", me.id);
  await signIn("credentials", { email: me.email, password: next, redirectTo: "/studio?password=changed" });
  return { status: "success" };
}

/* ------------------------------------------------------------- enquiries */

const enquiryUpdate = z.object({
  status: z.enum(enquiryStatus.enumValues),
  assignedTo: z.union([uuid, z.literal("")]).transform((v) => v || null),
  notes: z.string().trim().max(4000).transform((v) => v || null),
});

export async function updateEnquiry(id: string, fd: FormData) {
  const me = await requireStaff();
  const data = enquiryUpdate.parse(fields(fd));
  await db.update(enquiries).set(data).where(eq(enquiries.id, uuid.parse(id)));
  await audit(me.id, "enquiry.updated", "enquiry", id, { status: data.status });
  revalidatePath(`/studio/enquiries/${id}`);
  revalidatePath("/studio/enquiries");
}

/** Creates a client and a draft project from an enquiry, then opens the project. */
export async function convertEnquiry(id: string) {
  const me = await requireStaff();
  const [enq] = await db.select().from(enquiries).where(eq(enquiries.id, uuid.parse(id)));
  if (!enq) redirect("/studio/enquiries");

  const projectId = await db.transaction(async (tx) => {
    const [client] = await tx
      .insert(clients)
      .values({ name: enq.name, email: enq.email, phone: enq.phone, city: enq.city, notes: enq.message, sourceEnquiryId: enq.id, createdBy: me.id })
      .returning({ id: clients.id });
    const [project] = await tx
      .insert(projects)
      .values({ clientId: client.id, name: `${enq.name.split(" ")[0]}'s ${enq.city ? `${enq.city} ` : ""}home`, type: enq.projectType, designerId: enq.assignedTo ?? me.id })
      .returning({ id: projects.id });
    await tx.update(enquiries).set({ status: "converted" }).where(eq(enquiries.id, enq.id));
    return project.id;
  });
  await audit(me.id, "enquiry.converted", "enquiry", id, { projectId });
  redirect(`/studio/projects/${projectId}`);
}

/* --------------------------------------------------------------- clients */

const clientInput = z.object({
  name: z.string().trim().min(2, "Enter the client's name.").max(120),
  email: z.union([z.string().trim().email("Enter a valid email address."), z.literal("")]).transform((v) => v || null),
  phone: optional,
  city: optional,
  address: optional,
  notes: z.string().trim().max(4000).transform((v) => v || null).optional(),
});

export async function createClient(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireStaff();
  const parsed = clientInput.safeParse(fields(fd));
  if (!parsed.success) return { status: "error", message: firstIssue(parsed.error) };
  const [client] = await db.insert(clients).values({ ...parsed.data, createdBy: me.id }).returning({ id: clients.id });
  await audit(me.id, "client.created", "client", client.id);
  redirect(`/studio/clients/${client.id}`);
}

export async function updateClient(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireStaff();
  const parsed = clientInput.safeParse(fields(fd));
  if (!parsed.success) return { status: "error", message: firstIssue(parsed.error) };
  await db.update(clients).set(parsed.data).where(eq(clients.id, uuid.parse(id)));
  await audit(me.id, "client.updated", "client", id);
  revalidatePath(`/studio/clients/${id}`);
  return { status: "success", message: "Saved.", savedAt: Date.now() };
}

/* -------------------------------------------------------------- projects */

const projectInput = z.object({
  name: z.string().trim().min(2, "Give the project a name.").max(120),
  type: z.enum(projectTypes),
  siteAddress: optional,
  designerId: z.union([uuid, z.literal("")]).transform((v) => v || null),
});

export async function createProject(clientId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireStaff();
  const parsed = projectInput.safeParse(fields(fd));
  if (!parsed.success) return { status: "error", message: firstIssue(parsed.error) };
  const [project] = await db
    .insert(projects)
    .values({ ...parsed.data, clientId: uuid.parse(clientId) })
    .returning({ id: projects.id });
  await audit(me.id, "project.created", "project", project.id);
  redirect(`/studio/projects/${project.id}`);
}

const projectUpdate = projectInput.extend({
  status: z.enum(projectStatuses),
  notes: z.string().trim().max(8000).transform((v) => v || null),
});

export async function updateProject(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireStaff();
  const parsed = projectUpdate.safeParse(fields(fd));
  if (!parsed.success) return { status: "error", message: firstIssue(parsed.error) };
  await db.update(projects).set(parsed.data).where(eq(projects.id, uuid.parse(id)));
  await audit(me.id, "project.updated", "project", id, { status: parsed.data.status });
  revalidatePath(`/studio/projects/${id}`);
  return { status: "success", message: "Saved.", savedAt: Date.now() };
}

/* ----------------------------------------------------------- staff (admin) */

const staffInput = z.object({
  name: z.string().trim().min(2, "Enter their full name.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  role: z.enum(["admin", "designer"]),
});

export async function createStaff(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = staffInput.safeParse(fields(fd));
  if (!parsed.success) return { status: "error", message: firstIssue(parsed.error) };
  const exists = await db.select({ id: users.id }).from(users).where(eq(users.email, parsed.data.email));
  if (exists.length) return { status: "error", message: "There is already a staff account with that email." };

  const password = temporaryPassword();
  const [user] = await db
    .insert(users)
    .values({ ...parsed.data, passwordHash: await hashPassword(password), mustChangePassword: true })
    .returning({ id: users.id });
  await audit(admin.id, "staff.created", "user", user.id, { role: parsed.data.role });
  revalidatePath("/studio/staff");
  return {
    status: "success",
    message: `Account created for ${parsed.data.email}. Share this one-time password with them privately; they'll choose their own at first sign-in.`,
    secret: password,
  };
}

/** Refuses changes that would leave nobody able to administer the studio. */
async function assertOtherActiveAdmin(excludingId: string) {
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.active, true), ne(users.id, excludingId)));
  return count > 0;
}

export async function setStaffActive(id: string, active: boolean): Promise<ActionState> {
  const admin = await requireAdmin();
  const target = uuid.parse(id);
  if (target === admin.id) return { status: "error", message: "You can't deactivate your own account." };
  if (!active && !(await assertOtherActiveAdmin(target))) return { status: "error", message: "Keep at least one active admin." };
  await db
    .update(users)
    .set({ active, sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, target));
  await audit(admin.id, active ? "staff.reactivated" : "staff.deactivated", "user", target);
  revalidatePath("/studio/staff");
  return { status: "success", message: active ? "Account reactivated." : "Account deactivated and signed out." };
}

export async function setStaffRole(id: string, role: "admin" | "designer"): Promise<ActionState> {
  const admin = await requireAdmin();
  const target = uuid.parse(id);
  if (target === admin.id) return { status: "error", message: "Ask another admin to change your own role." };
  if (role === "designer" && !(await assertOtherActiveAdmin(target))) return { status: "error", message: "Keep at least one active admin." };
  await db.update(users).set({ role }).where(eq(users.id, target));
  await audit(admin.id, "staff.role_changed", "user", target, { role });
  revalidatePath("/studio/staff");
  return { status: "success", message: `Role changed to ${role}.` };
}

export async function resetStaffPassword(id: string): Promise<ActionState> {
  const admin = await requireAdmin();
  const target = uuid.parse(id);
  const password = temporaryPassword();
  const [user] = await db
    .update(users)
    .set({
      passwordHash: await hashPassword(password),
      mustChangePassword: true,
      failedLogins: 0,
      lockedUntil: null,
      sessionVersion: sql`${users.sessionVersion} + 1`,
    })
    .where(eq(users.id, target))
    .returning({ email: users.email });
  await audit(admin.id, "staff.password_reset", "user", target);
  revalidatePath("/studio/staff");
  return {
    status: "success",
    message: `Password reset for ${user?.email}. They've been signed out everywhere; share this one-time password privately.`,
    secret: password,
  };
}
