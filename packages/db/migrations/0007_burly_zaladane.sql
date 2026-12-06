CREATE TABLE "custom_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" "entry_category" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "custom_categories_org_name" UNIQUE("organization_id","name")
);
--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "custom_category_id" uuid;--> statement-breakpoint
ALTER TABLE "custom_categories" ADD CONSTRAINT "custom_categories_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_custom_category_id_custom_categories_id_fk" FOREIGN KEY ("custom_category_id") REFERENCES "public"."custom_categories"("id") ON DELETE no action ON UPDATE no action;