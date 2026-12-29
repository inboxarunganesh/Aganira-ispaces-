import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/db";
import { users, type User } from "@/db/schema";

/** The signed-in staff member, re-read from the database on every request; null if signed out, deactivated or signed out remotely. */
export const currentStaff = cache(async (): Promise<User | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (!user || !user.active || user.sessionVersion !== session.user.sessionVersion) return null;
  return user;
});

/** Use at the top of every staff page and server action. */
export async function requireStaff({ allowPendingPasswordChange = false } = {}) {
  const user = await currentStaff();
  if (!user) redirect("/staff");
  if (user.mustChangePassword && !allowPendingPasswordChange) redirect("/studio/account/password");
  return user;
}

export async function requireAdmin() {
  const user = await requireStaff();
  if (user.role !== "admin") notFound();
  return user;
}
