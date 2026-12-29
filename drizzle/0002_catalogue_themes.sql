CREATE TYPE "public"."furniture_model" AS ENUM('sofa', 'sofa-l', 'armchair', 'coffee-table', 'side-table', 'tv-unit', 'dining-table', 'chair', 'bed', 'bedside', 'wardrobe', 'dresser', 'desk', 'bookshelf', 'kitchen-base', 'kitchen-tall', 'fridge', 'pooja', 'swing', 'shoe-rack', 'vanity', 'plant', 'rug');--> statement-breakpoint
CREATE TABLE "catalog_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"model" "furniture_model" NOT NULL,
	"width_mm" integer NOT NULL,
	"depth_mm" integer NOT NULL,
	"height_mm" integer NOT NULL,
	"clearance_mm" integer DEFAULT 0 NOT NULL,
	"price_inr" integer,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_items_sku_unique" UNIQUE("sku")
);
--> statement-breakpoint
CREATE TABLE "themes" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"palette" jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "catalog_category_idx" ON "catalog_items" USING btree ("category","sort_order");