CREATE TABLE "fee_coverages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"month" smallint NOT NULL,
	CONSTRAINT "fee_coverages_person_id_year_month_unique" UNIQUE("person_id","year","month")
);
--> statement-breakpoint
ALTER TABLE "fee_coverages" ADD CONSTRAINT "fee_coverages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_coverages" ADD CONSTRAINT "fee_coverages_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_coverages" ADD CONSTRAINT "fee_coverages_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fee_coverages_org_year_idx" ON "fee_coverages" USING btree ("organization_id","year");--> statement-breakpoint
CREATE INDEX "fee_coverages_transaction_idx" ON "fee_coverages" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "audit_logs_org_entity_idx" ON "audit_logs" USING btree ("organization_id","entity","entity_id");--> statement-breakpoint
CREATE INDEX "memberships_org_person_idx" ON "memberships" USING btree ("organization_id","person_id");--> statement-breakpoint
CREATE INDEX "people_org_name_idx" ON "people" USING btree ("organization_id","full_name");--> statement-breakpoint
CREATE INDEX "transactions_org_date_idx" ON "transactions" USING btree ("organization_id","date");