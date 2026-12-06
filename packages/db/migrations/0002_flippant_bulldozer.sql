ALTER TYPE "public"."mandate_role" ADD VALUE 'counselor';--> statement-breakpoint
ALTER TABLE "mandates" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "mandates" ADD COLUMN "person_id" uuid;--> statement-breakpoint
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_organization_id_person_id_year_unique" UNIQUE("organization_id","person_id","year");--> statement-breakpoint
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_holder" CHECK ("mandates"."user_id" is not null or "mandates"."person_id" is not null);--> statement-breakpoint
-- Mandatos que já existem: liga à pessoa do cadastro da mesma conta.
UPDATE "mandates" m SET "person_id" = p."id" FROM "people" p WHERE p."user_id" = m."user_id" AND p."organization_id" = m."organization_id";
