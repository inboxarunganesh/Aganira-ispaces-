/**
 * Creates a staff account and prints a one-time password.
 * Usage: npm run staff:create -- <email> "<Full name>" [admin|designer]
 * Used to bootstrap the first admin; after that, admins add staff in the studio.
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { users } from "../src/db/schema.ts";
import { hashPassword, temporaryPassword } from "../src/lib/passwords.ts";

const [emailArg, name, role = "designer"] = process.argv.slice(2);
if (!emailArg || !name || !["admin", "designer"].includes(role)) {
  console.error('Usage: npm run staff:create -- <email> "<Full name>" [admin|designer]');
  process.exit(1);
}
const email = emailArg.trim().toLowerCase();

const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
const db = drizzle(sql);

const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
if (existing.length) {
  console.error(`A staff account for ${email} already exists.`);
  await sql.end();
  process.exit(1);
}

const password = temporaryPassword();
await db.insert(users).values({
  email,
  name,
  role: role as "admin" | "designer",
  passwordHash: await hashPassword(password),
  mustChangePassword: true,
});
await sql.end();

console.log(`Created ${role} ${email}`);
console.log(`One-time password: ${password}`);
console.log("They will be asked to choose a new password at first sign-in.");
