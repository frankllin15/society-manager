CREATE TYPE "public"."aci_status" AS ENUM('confirmed', 'undone');--> statement-breakpoint
CREATE TYPE "public"."dues_basis" AS ENUM('contributors', 'allActive');--> statement-breakpoint
CREATE TABLE "aci_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"basis" "dues_basis" NOT NULL,
	"reference_date" date NOT NULL,
	"member_count" integer NOT NULL,
	"minimum_wage_cents" bigint NOT NULL,
	"rate_bps" integer NOT NULL,
	"per_member_cents" bigint NOT NULL,
	"total_cents" bigint NOT NULL,
	"transaction_id" uuid NOT NULL,
	"status" "aci_status" DEFAULT 'confirmed' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_by" text,
	"undone_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "aci_payments" ADD CONSTRAINT "aci_payments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aci_payments" ADD CONSTRAINT "aci_payments_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aci_payments" ADD CONSTRAINT "aci_payments_created_by_auth_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aci_payments" ADD CONSTRAINT "aci_payments_undone_by_auth_users_id_fk" FOREIGN KEY ("undone_by") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "aci_payments_one_confirmed_idx" ON "aci_payments" USING btree ("organization_id","year") WHERE status = 'confirmed';