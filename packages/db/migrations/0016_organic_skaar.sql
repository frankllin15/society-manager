CREATE TYPE "public"."church_officer" AS ENUM('elder', 'deacon');--> statement-breakpoint
CREATE TYPE "public"."donation_kind" AS ENUM('blood', 'marrow', 'platelets', 'clothes', 'food', 'hygiene', 'literature', 'hair', 'money');--> statement-breakpoint
CREATE TYPE "public"."donor_registry" AS ENUM('blood', 'marrow', 'organs');--> statement-breakpoint
CREATE TABLE "person_donations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"items" "donation_kind"[] DEFAULT '{}' NOT NULL,
	"other" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_donations_person_id_year_unique" UNIQUE("person_id","year")
);
--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "children_count" smallint;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "profession" text;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "church" text;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "church_role" text;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "ump_role" text;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "church_officer" "church_officer";--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "registered_donor" "donor_registry"[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "person_donations" ADD CONSTRAINT "person_donations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_donations" ADD CONSTRAINT "person_donations_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;