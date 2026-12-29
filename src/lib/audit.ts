import "server-only";
import { db } from "@/db";
import { auditLog } from "@/db/schema";

export async function audit(userId: string | null, action: string, entity: string, entityId?: string | null, meta: Record<string, unknown> = {}) {
  try {
    await db.insert(auditLog).values({ userId, action, entity, entityId: entityId ?? null, meta });
  } catch (err) {
    // Never fail the user's action because the audit write failed.
    console.error("[audit] failed", action, err);
  }
}
