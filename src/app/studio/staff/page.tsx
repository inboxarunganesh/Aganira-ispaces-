import type { Metadata } from "next";
import { asc, desc } from "drizzle-orm";
import { Badge, Card, formatDateTime, PageHeader } from "@/components/studio/ui";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { CreateStaffForm, StaffRowActions } from "./StaffForms";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const me = await requireAdmin();
  const staff = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      active: users.active,
      mustChangePassword: users.mustChangePassword,
      lockedUntil: users.lockedUntil,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .orderBy(desc(users.active), asc(users.name));
  const now = new Date();

  return (
    <>
      <PageHeader eyebrow="Admin" title="Staff accounts" />
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <ul className="divide-y divide-ink/8 rounded-sm bg-white ring-1 ring-ink/8">
          {staff.map((s) => (
            <li key={s.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[1fr_auto] sm:items-start">
              <div>
                <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                  {s.name} <Badge value={s.role} />
                  {!s.active && <Badge value="inactive" />}
                  {s.lockedUntil && s.lockedUntil > now && <Badge value="inactive" label="Locked" />}
                </p>
                <p className="text-sm text-ink-soft">{s.email}</p>
                <p className="mt-1 text-xs text-ink-soft">
                  {s.mustChangePassword ? "Waiting for first sign-in" : `Last sign-in ${formatDateTime(s.lastLoginAt)}`}
                </p>
              </div>
              <StaffRowActions id={s.id} active={s.active} role={s.role} isSelf={s.id === me.id} />
            </li>
          ))}
        </ul>
        <Card title="Add a staff member">
          <p className="mb-4 text-sm text-ink-soft">
            Only Aganira staff can use the design studio. New accounts get a one-time password and must choose their own at first sign-in.
          </p>
          <CreateStaffForm />
        </Card>
      </div>
    </>
  );
}
