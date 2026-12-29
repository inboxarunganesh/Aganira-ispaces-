import { relations, sql } from "drizzle-orm";
import { bigint, boolean, customType, date, doublePrecision, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { ThemePalette } from "@/lib/catalog-seed";
import { furnitureModels, type PlanData } from "@/lib/plan";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/* ---------------------------------------------------------------- staff */

export const staffRole = pgEnum("staff_role", ["admin", "designer"]);

/** Aganira staff. There is no public sign-up: admins create every account. */
export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: staffRole("role").notNull().default("designer"),
  active: boolean("active").notNull().default(true),
  /** Set for new accounts and admin resets; the user must choose a new password at next sign-in. */
  mustChangePassword: boolean("must_change_password").notNull().default(true),
  /** Bumped on password change, reset or deactivation to sign the user out everywhere. */
  sessionVersion: integer("session_version").notNull().default(1),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ------------------------------------------------------------ enquiries */

export const enquiryStatus = pgEnum("enquiry_status", ["new", "contacted", "converted", "closed"]);

export const projectTypes = ["full-home", "kitchen-wardrobe", "living-bedroom", "heritage-restoration", "home-renovation", "commercial", "other"] as const;
export const projectType = pgEnum("project_type", projectTypes);

/** Consultation requests from the public website. */
export const enquiries = pgTable(
  "enquiries",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    city: text("city"),
    projectType: projectType("project_type").notNull(),
    message: text("message").notNull(),
    status: enquiryStatus("status").notNull().default("new"),
    assignedTo: uuid("assigned_to").references(() => users.id, { onDelete: "set null" }),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("enquiries_status_created_idx").on(t.status, t.createdAt)],
);

/* ------------------------------------------------- clients and projects */

export const clients = pgTable("clients", {
  id: id(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  city: text("city"),
  address: text("address"),
  notes: text("notes"),
  sourceEnquiryId: uuid("source_enquiry_id").references(() => enquiries.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const projectStatuses = ["draft", "design", "quoted", "approved", "in-progress", "completed", "cancelled"] as const;
export const projectStatus = pgEnum("project_status", projectStatuses);

/** A client's design project. Floor plans, rooms and quotations attach to this in later phases. */
export const projects = pgTable(
  "projects",
  {
    id: id(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    type: projectType("type").notNull().default("full-home"),
    status: projectStatus("status").notNull().default("draft"),
    siteAddress: text("site_address"),
    designerId: uuid("designer_id").references(() => users.id, { onDelete: "set null" }),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("projects_client_idx").on(t.clientId), index("projects_status_idx").on(t.status)],
);

/* ---------------------------------------------------------- floor plans */

/** One traced floor of a project (e.g. "Ground floor"). The traced geometry lives in `data`. */
export const floorPlans = pgTable(
  "floor_plans",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    /** The image the plan is traced over (a PDF's first page is rasterised in the browser). */
    imageFileId: uuid("image_file_id"),
    imageWidth: integer("image_width").notNull(),
    imageHeight: integer("image_height").notNull(),
    /** The file as uploaded, when it differs from the tracing image (e.g. a PDF). */
    originalFileId: uuid("original_file_id"),
    data: jsonb("data").$type<PlanData>().notNull(),
    /** Incremented on every save; used to detect two people editing at once. */
    revision: integer("revision").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("floor_plans_project_idx").on(t.projectId)],
);

/**
 * Uploaded files, stored in the database for now because Render's free disk is
 * wiped on every deploy. Served only to signed-in staff via /studio/files/[id].
 */
export const files = pgTable("files", {
  id: id(),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  bytes: bytea("bytes").notNull(),
  uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/* ------------------------------------------------- catalogue and themes */

export const furnitureModel = pgEnum("furniture_model", furnitureModels);

/** Furniture and fixtures that can be placed in a plan (and, later, quoted). */
export const catalogItems = pgTable(
  "catalog_items",
  {
    id: id(),
    sku: text("sku").notNull().unique(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    model: furnitureModel("model").notNull(),
    widthMm: integer("width_mm").notNull(),
    depthMm: integer("depth_mm").notNull(),
    heightMm: integer("height_mm").notNull(),
    /** Free space needed in front of the piece. */
    clearanceMm: integer("clearance_mm").notNull().default(0),
    /** Set by Aganira in the admin panel; used by quotations. */
    priceInr: integer("price_inr"),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("catalog_category_idx").on(t.category, t.sortOrder)],
);

export const themes = pgTable("themes", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  note: text("note").notNull().default(""),
  palette: jsonb("palette").$type<ThemePalette>().notNull(),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ----------------------------------------------------------- quotations */

export const quoteStatuses = ["draft", "sent", "accepted", "rejected", "superseded"] as const;
export const quoteStatus = pgEnum("quote_status", quoteStatuses);
export const gstModes = ["intra", "inter"] as const;
export const gstMode = pgEnum("gst_mode", gstModes);

/** An itemised quotation for a project. Revisions share a number and increase `version`. */
export const quotations = pgTable(
  "quotations",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** e.g. AG-2026-0001 */
    number: text("number").notNull(),
    version: integer("version").notNull().default(1),
    title: text("title").notNull(),
    status: quoteStatus("status").notNull().default("draft"),
    /** Discount on the subtotal, in paise. */
    discountPaise: bigint("discount_paise", { mode: "number" }).notNull().default(0),
    gstPercent: doublePrecision("gst_percent").notNull().default(18),
    /** intra: CGST + SGST (client in the same state); inter: IGST. */
    gstMode: gstMode("gst_mode").notNull().default("intra"),
    validUntil: date("valid_until"),
    notes: text("notes"),
    terms: text("terms"),
    /** Incremented on every save, to stop two people overwriting each other. */
    revision: integer("revision").notNull().default(1),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("quotations_number_version_idx").on(t.number, t.version), index("quotations_project_idx").on(t.projectId)],
);


export const quotationLines = pgTable(
  "quotation_lines",
  {
    id: id(),
    quotationId: uuid("quotation_id")
      .notNull()
      .references(() => quotations.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    /** Grouping heading, usually the room name. */
    section: text("section").notNull().default("General"),
    sku: text("sku"),
    description: text("description").notNull(),
    quantity: doublePrecision("quantity").notNull().default(1),
    unit: text("unit").notNull().default("nos"),
    unitPricePaise: bigint("unit_price_paise", { mode: "number" }).notNull().default(0),
  },
  (t) => [index("quotation_lines_quote_idx").on(t.quotationId, t.sortOrder)],
);

/* --------------------------------------------------------- design views */

/** A captured 3D view for the client presentation (the design draft). The image is kept in `files`. */
export const designViews = pgTable(
  "design_views",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    planId: uuid("plan_id").references(() => floorPlans.id, { onDelete: "set null" }),
    roomId: text("room_id"),
    title: text("title").notNull(),
    caption: text("caption").notNull().default(""),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("design_views_project_idx").on(t.projectId, t.sortOrder)],
);

/* ------------------------------------------------------------ audit log */

/** Who did what, for staff accountability. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    meta: jsonb("meta").$type<Record<string, unknown>>().default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt)],
);

/* ------------------------------------------------------------ relations */

export const clientsRelations = relations(clients, ({ many, one }) => ({
  projects: many(projects),
  sourceEnquiry: one(enquiries, { fields: [clients.sourceEnquiryId], references: [enquiries.id] }),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  client: one(clients, { fields: [projects.clientId], references: [clients.id] }),
  designer: one(users, { fields: [projects.designerId], references: [users.id] }),
  floorPlans: many(floorPlans),
}));

export const quotationsRelations = relations(quotations, ({ one, many }) => ({
  project: one(projects, { fields: [quotations.projectId], references: [projects.id] }),
  lines: many(quotationLines),
}));

export const quotationLinesRelations = relations(quotationLines, ({ one }) => ({
  quotation: one(quotations, { fields: [quotationLines.quotationId], references: [quotations.id] }),
}));

export const floorPlansRelations = relations(floorPlans, ({ one }) => ({
  project: one(projects, { fields: [floorPlans.projectId], references: [projects.id] }),
}));

export const enquiriesRelations = relations(enquiries, ({ one }) => ({
  assignee: one(users, { fields: [enquiries.assignedTo], references: [users.id] }),
}));

export type User = typeof users.$inferSelect;
export type Enquiry = typeof enquiries.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type FloorPlan = typeof floorPlans.$inferSelect;
export type CatalogItem = typeof catalogItems.$inferSelect;
export type Theme = typeof themes.$inferSelect;
export type Quotation = typeof quotations.$inferSelect;
export type QuotationLine = typeof quotationLines.$inferSelect;
export type DesignView = typeof designViews.$inferSelect;
