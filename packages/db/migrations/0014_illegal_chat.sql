CREATE TABLE "council_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"purpose" text NOT NULL,
	"approved_amount_cents" bigint NOT NULL,
	"approved_on" date,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "grant_id" uuid;--> statement-breakpoint
ALTER TABLE "council_grants" ADD CONSTRAINT "council_grants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "council_grants_org_year_idx" ON "council_grants" USING btree ("organization_id","year");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_grant_id_council_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."council_grants"("id") ON DELETE no action ON UPDATE no action;