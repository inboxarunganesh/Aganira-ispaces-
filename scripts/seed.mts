/**
 * Seeds the starter furniture catalogue and design themes. Idempotent: existing
 * rows (which admins may have edited) are left untouched; only missing ones are added.
 * Runs as part of `npm run build`; with --if-configured it skips when no database is set.
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { seedCatalog, seedThemes } from "../src/lib/catalog-seed.ts";
import { catalogItems, themes } from "../src/db/schema.ts";

const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!url) {
  if (process.argv.includes("--if-configured")) process.exit(0);
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false });
const db = drizzle(sql);

const items = await db
  .insert(catalogItems)
  .values(seedCatalog.map((c, i) => ({ ...c, sortOrder: i })))
  .onConflictDoNothing({ target: catalogItems.sku })
  .returning({ sku: catalogItems.sku });
const added = await db
  .insert(themes)
  .values(seedThemes.map((t, i) => ({ ...t, sortOrder: i })))
  .onConflictDoNothing({ target: themes.slug })
  .returning({ slug: themes.slug });
await sql.end();
console.log(`Seed: ${items.length} catalogue items and ${added.length} themes added.`);
