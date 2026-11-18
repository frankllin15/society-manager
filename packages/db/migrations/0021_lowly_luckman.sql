CREATE TYPE "public"."candidacy_status" AS ENUM('pending', 'accepted', 'declined');--> statement-breakpoint
CREATE TYPE "public"."election_event_kind" AS ENUM('voting', 'registry', 'check_in');--> statement-breakpoint
CREATE TYPE "public"."election_rule" AS ENUM('absolute', 'simple');--> statement-breakpoint
CREATE TYPE "public"."nomination_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TABLE "election_attendance" (
	"round_id" uuid NOT NULL,
	"voter_id" uuid NOT NULL,
	"voted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "election_attendance_round_id_voter_id_pk" PRIMARY KEY("round_id","voter_id")
);
--> statement-breakpoint
CREATE TABLE "election_candidacies" (
	"office_id" uuid NOT NULL,
	"voter_id" uuid NOT NULL,
	"status" "candidacy_status" DEFAULT 'pending' NOT NULL,
	CONSTRAINT "election_candidacies_office_id_voter_id_pk" PRIMARY KEY("office_id","voter_id")
);
--> statement-breakpoint
CREATE TABLE "election_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" "election_event_kind" NOT NULL,
	"text" text NOT NULL,
	"user_id" text
);
--> statement-breakpoint
CREATE TABLE "election_nominations" (
	"office_id" uuid NOT NULL,
	"nominator_id" uuid NOT NULL,
	"nominee_id" uuid NOT NULL,
	CONSTRAINT "election_nominations_office_id_nominator_id_nominee_id_pk" PRIMARY KEY("office_id","nominator_id","nominee_id")
);
--> statement-breakpoint
CREATE TABLE "election_offices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"rule" "election_rule" DEFAULT 'absolute' NOT NULL,
	"max_nominations" integer DEFAULT 3 NOT NULL,
	"nomination_status" "nomination_status",
	"elected_voter_id" uuid,
	"elected_at" timestamp with time zone,
	"mandate_role" "mandate_role",
	CONSTRAINT "election_offices_election_id_mandate_role_unique" UNIQUE("election_id","mandate_role"),
	CONSTRAINT "election_offices_election_id_elected_voter_id_unique" UNIQUE("election_id","elected_voter_id")
);
--> statement-breakpoint
CREATE TABLE "election_round_candidates" (
	"round_id" uuid NOT NULL,
	"voter_id" uuid NOT NULL,
	CONSTRAINT "election_round_candidates_round_id_voter_id_pk" PRIMARY KEY("round_id","voter_id")
);
--> statement-breakpoint
CREATE TABLE "election_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"office_id" uuid NOT NULL,
	"number" smallint NOT NULL,
	"open" boolean DEFAULT true NOT NULL,
	CONSTRAINT "election_rounds_office_id_number_unique" UNIQUE("office_id","number")
);
--> statement-breakpoint
CREATE TABLE "election_voters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"person_id" uuid,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"can_be_elected" boolean DEFAULT true NOT NULL,
	"present" boolean DEFAULT false NOT NULL,
	CONSTRAINT "election_voters_code_unique" UNIQUE("code"),
	CONSTRAINT "election_voters_election_id_person_id_unique" UNIQUE("election_id","person_id")
);
--> statement-breakpoint
CREATE TABLE "election_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid NOT NULL,
	"candidate_voter_id" uuid
);
--> statement-breakpoint
CREATE TABLE "elections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"reference_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "election_attendance" ADD CONSTRAINT "election_attendance_round_id_election_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."election_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_attendance" ADD CONSTRAINT "election_attendance_voter_id_election_voters_id_fk" FOREIGN KEY ("voter_id") REFERENCES "public"."election_voters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_candidacies" ADD CONSTRAINT "election_candidacies_office_id_election_offices_id_fk" FOREIGN KEY ("office_id") REFERENCES "public"."election_offices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_candidacies" ADD CONSTRAINT "election_candidacies_voter_id_election_voters_id_fk" FOREIGN KEY ("voter_id") REFERENCES "public"."election_voters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_events" ADD CONSTRAINT "election_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_events" ADD CONSTRAINT "election_events_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_events" ADD CONSTRAINT "election_events_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_nominations" ADD CONSTRAINT "election_nominations_office_id_election_offices_id_fk" FOREIGN KEY ("office_id") REFERENCES "public"."election_offices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_nominations" ADD CONSTRAINT "election_nominations_nominator_id_election_voters_id_fk" FOREIGN KEY ("nominator_id") REFERENCES "public"."election_voters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_nominations" ADD CONSTRAINT "election_nominations_nominee_id_election_voters_id_fk" FOREIGN KEY ("nominee_id") REFERENCES "public"."election_voters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_offices" ADD CONSTRAINT "election_offices_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_offices" ADD CONSTRAINT "election_offices_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_offices" ADD CONSTRAINT "election_offices_elected_voter_id_election_voters_id_fk" FOREIGN KEY ("elected_voter_id") REFERENCES "public"."election_voters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_round_candidates" ADD CONSTRAINT "election_round_candidates_round_id_election_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."election_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_round_candidates" ADD CONSTRAINT "election_round_candidates_voter_id_election_voters_id_fk" FOREIGN KEY ("voter_id") REFERENCES "public"."election_voters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_rounds" ADD CONSTRAINT "election_rounds_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_rounds" ADD CONSTRAINT "election_rounds_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_rounds" ADD CONSTRAINT "election_rounds_office_id_election_offices_id_fk" FOREIGN KEY ("office_id") REFERENCES "public"."election_offices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_voters" ADD CONSTRAINT "election_voters_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_voters" ADD CONSTRAINT "election_voters_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_voters" ADD CONSTRAINT "election_voters_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_votes" ADD CONSTRAINT "election_votes_round_id_election_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."election_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "election_votes" ADD CONSTRAINT "election_votes_candidate_voter_id_election_voters_id_fk" FOREIGN KEY ("candidate_voter_id") REFERENCES "public"."election_voters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elections" ADD CONSTRAINT "elections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "election_events_election_idx" ON "election_events" USING btree ("election_id","at");--> statement-breakpoint
CREATE INDEX "election_offices_election_idx" ON "election_offices" USING btree ("election_id");--> statement-breakpoint
CREATE UNIQUE INDEX "election_offices_one_open_nomination_idx" ON "election_offices" USING btree ("election_id") WHERE nomination_status = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "election_rounds_one_open_idx" ON "election_rounds" USING btree ("election_id") WHERE open;--> statement-breakpoint
CREATE INDEX "election_voters_election_idx" ON "election_voters" USING btree ("election_id");--> statement-breakpoint
CREATE INDEX "election_votes_round_idx" ON "election_votes" USING btree ("round_id");--> statement-breakpoint
CREATE INDEX "elections_org_idx" ON "elections" USING btree ("organization_id");