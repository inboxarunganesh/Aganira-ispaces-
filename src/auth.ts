import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { authConfig } from "./auth.config";
import { db } from "./db";
import { users } from "./db/schema";
import { audit } from "./lib/audit";
import { hashPassword, LOCKOUT_MINUTES, MAX_FAILED_LOGINS, verifyPassword } from "./lib/passwords";

class AccountLocked extends CredentialsSignin {
  code = "locked";
}

const credentials = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

// Compared against when the account doesn't exist, so response time doesn't reveal which emails are staff.
let dummyHash: Promise<string> | undefined;

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const parsed = credentials.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;

        const [user] = await db.select().from(users).where(eq(users.email, email));
        if (!user || !user.active) {
          await verifyPassword(password, await (dummyHash ??= hashPassword("timing-equaliser")));
          return null;
        }
        if (user.lockedUntil && user.lockedUntil > new Date()) throw new AccountLocked();

        if (!(await verifyPassword(password, user.passwordHash))) {
          const failed = user.failedLogins + 1;
          const lock = failed >= MAX_FAILED_LOGINS;
          await db
            .update(users)
            .set({ failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : null })
            .where(eq(users.id, user.id));
          if (lock) {
            await audit(user.id, "account.locked", "user", user.id);
            throw new AccountLocked();
          }
          return null;
        }

        await db.update(users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, user.id));
        await audit(user.id, "auth.sign_in", "user", user.id);
        return { id: user.id, email: user.email, name: user.name, sessionVersion: user.sessionVersion };
      },
    }),
  ],
});
