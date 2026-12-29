/**
 * Applies pending SQL migrations from ./drizzle. Runs as part of `npm run build`,
 * so every Render deploy brings the schema up to date before the new code goes live.
 * Prefers DIRECT_DATABASE_URL (Neon's non-pooled endpoint), which suits DDL.
 * With --if-configured it skips quietly when no database is configured.
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!url) {
  if (process.argv.includes("--if-configured")) {
    console.warn("No database configured; skipping migrations.");
    process.exit(0);
  }
  console.error("DATABASE_URL is not set; cannot run migrations.");
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false });
await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
await sql.end();
console.log("Migrations applied.");
