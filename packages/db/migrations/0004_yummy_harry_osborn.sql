CREATE TABLE "activity_meetings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"activity_id" uuid NOT NULL,
	"date" date NOT NULL,
	"attendees" integer NOT NULL,
	CONSTRAINT "activity_meetings_activity_id_date_unique" UNIQUE("activity_id","date")
);
--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "start_time" text;--> statement-breakpoint
ALTER TABLE "activity_meetings" ADD CONSTRAINT "activity_meetings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_meetings" ADD CONSTRAINT "activity_meetings_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE no action ON UPDATE no action;