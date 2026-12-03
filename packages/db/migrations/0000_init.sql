CREATE TYPE "public"."account_kind" AS ENUM('bank', 'cash');--> statement-breakpoint
CREATE TYPE "public"."aci_status" AS ENUM('confirmed', 'undone');--> statement-breakpoint
CREATE TYPE "public"."attachment_provider" AS ENUM('local', 'drive', 'link');--> statement-breakpoint
CREATE TYPE "public"."attendance_role" AS ENUM('participant', 'speaker', 'organizer');--> statement-breakpoint
CREATE TYPE "public"."audit_action" AS ENUM('create', 'update', 'delete');--> statement-breakpoint
CREATE TYPE "public"."candidacy_status" AS ENUM('pending', 'accepted', 'declined');--> statement-breakpoint
CREATE TYPE "public"."church_officer" AS ENUM('elder', 'deacon');--> statement-breakpoint
CREATE TYPE "public"."donation_kind" AS ENUM('blood', 'marrow', 'platelets', 'clothes', 'food', 'hygiene', 'literature', 'hair', 'money');--> statement-breakpoint
CREATE TYPE "public"."donor_registry" AS ENUM('blood', 'marrow', 'organs');--> statement-breakpoint
CREATE TYPE "public"."dues_basis" AS ENUM('contributors', 'allActive');--> statement-breakpoint
CREATE TYPE "public"."education_level" AS ENUM('elementary_incomplete', 'elementary', 'high_school_incomplete', 'high_school', 'technical', 'undergraduate_incomplete', 'undergraduate', 'postgraduate', 'masters', 'doctorate', 'postdoc');--> statement-breakpoint
CREATE TYPE "public"."election_event_kind" AS ENUM('voting', 'registry', 'check_in');--> statement-breakpoint
CREATE TYPE "public"."election_rule" AS ENUM('absolute', 'simple');--> statement-breakpoint
CREATE TYPE "public"."entry_category" AS ENUM('monthly_fee', 'registration', 'donation', 'council_grant', 'sale', 'interest', 'other_in', 'event_expense', 'purchase', 'reimbursement', 'federation_dues', 'council_refund', 'third_party_payout', 'other_out', 'transfer_out', 'transfer_in');--> statement-breakpoint
CREATE TYPE "public"."entry_direction" AS ENUM('in', 'out');--> statement-breakpoint
CREATE TYPE "public"."entry_origin" AS ENUM('manual', 'transfer', 'monthly_fee', 'aci');--> statement-breakpoint
CREATE TYPE "public"."fee_model" AS ENUM('monthly', 'annual', 'none');--> statement-breakpoint
CREATE TYPE "public"."mandate_role" AS ENUM('president', 'vice_president', 'first_secretary', 'second_secretary', 'treasurer');--> statement-breakpoint
CREATE TYPE "public"."marital_status" AS ENUM('single', 'married', 'divorced', 'widowed');--> statement-breakpoint
CREATE TYPE "public"."membership_type" AS ENUM('active', 'cooperating');--> statement-breakpoint
CREATE TYPE "public"."nomination_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TYPE "public"."registration_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."sex" AS ENUM('female', 'male');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "account_kind" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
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
	"entry_id" uuid NOT NULL,
	"status" "aci_status" DEFAULT 'confirmed' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_by" text,
	"undone_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"title" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"location" text,
	"emphasis" text,
	"partners" text,
	"description" text,
	"recurring" boolean DEFAULT false NOT NULL,
	"guests_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "activity_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"activity_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"role" "attendance_role" DEFAULT 'participant' NOT NULL,
	CONSTRAINT "activity_attendance_activity_id_person_id_unique" UNIQUE("activity_id","person_id")
);
--> statement-breakpoint
CREATE TABLE "annual_report_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"goals" text,
	"closing" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "annual_report_texts_organization_id_year_unique" UNIQUE("organization_id","year")
);
--> statement-breakpoint
CREATE TABLE "attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"provider" "attachment_provider" NOT NULL,
	"ref" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text,
	"size" integer,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text NOT NULL,
	"action" "audit_action" NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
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
CREATE TABLE "drive_connections" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"refresh_token" text NOT NULL,
	"folder_id" text NOT NULL,
	"account_email" text,
	"upload_to_drive" boolean DEFAULT true NOT NULL,
	"connected_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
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
CREATE TABLE "entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"date" date NOT NULL,
	"direction" "entry_direction" NOT NULL,
	"category" "entry_category" NOT NULL,
	"origin" "entry_origin" DEFAULT 'manual' NOT NULL,
	"amount_cents" bigint NOT NULL,
	"description" text NOT NULL,
	"person_id" uuid,
	"third_party" boolean DEFAULT false NOT NULL,
	"transfer_id" uuid,
	"activity_id" uuid,
	"grant_id" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fee_coverages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"month" smallint NOT NULL,
	CONSTRAINT "fee_coverages_person_id_year_month_unique" UNIQUE("person_id","year","month")
);
--> statement-breakpoint
CREATE TABLE "mandates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" "mandate_role" NOT NULL,
	"year" integer NOT NULL,
	CONSTRAINT "mandates_organization_id_user_id_year_unique" UNIQUE("organization_id","user_id","year")
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"type" "membership_type" NOT NULL,
	"enrolled_at" date NOT NULL,
	"left_at" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "month_closings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"month" smallint NOT NULL,
	"closed_by" text NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "month_closings_organization_id_year_month_unique" UNIQUE("organization_id","year","month")
);
--> statement-breakpoint
CREATE TABLE "org_setup_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"organization_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_setup_invites_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"registration_token" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_registration_token_unique" UNIQUE("registration_token")
);
--> statement-breakpoint
CREATE TABLE "people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"email" text,
	"phone" text,
	"birth_date" date,
	"sex" "sex",
	"marital_status" "marital_status",
	"education" "education_level",
	"has_children" boolean,
	"children_count" smallint,
	"disability" text,
	"address" text,
	"profession" text,
	"church" text,
	"church_role" text,
	"ump_role" text,
	"church_officer" "church_officer",
	"registered_donor" "donor_registry"[] DEFAULT '{}' NOT NULL,
	"user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_organization_id_user_id_unique" UNIQUE("organization_id","user_id")
);
--> statement-breakpoint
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
CREATE TABLE "registration_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "registration_status" DEFAULT 'pending' NOT NULL,
	"person_id" uuid,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "social_years" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"fee_model" "fee_model" DEFAULT 'monthly' NOT NULL,
	"monthly_fee_cents" bigint NOT NULL,
	"minimum_wage_cents" bigint NOT NULL,
	"dues_rate_bps" integer NOT NULL,
	"opening_balance_cents" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_years_organization_id_year_unique" UNIQUE("organization_id","year")
);
--> statement-breakpoint
CREATE TABLE "auth_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"signed_in_with_link" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "auth_users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"username" text,
	"display_username" text,
	"must_change_password" boolean DEFAULT false NOT NULL,
	"temp_password_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_users_email_unique" UNIQUE("email"),
	CONSTRAINT "auth_users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE "auth_verifications" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aci_payments" ADD CONSTRAINT "aci_payments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aci_payments" ADD CONSTRAINT "aci_payments_entry_id_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aci_payments" ADD CONSTRAINT "aci_payments_created_by_auth_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aci_payments" ADD CONSTRAINT "aci_payments_undone_by_auth_users_id_fk" FOREIGN KEY ("undone_by") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_attendance" ADD CONSTRAINT "activity_attendance_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_attendance" ADD CONSTRAINT "activity_attendance_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_attendance" ADD CONSTRAINT "activity_attendance_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "annual_report_texts" ADD CONSTRAINT "annual_report_texts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_entry_id_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_created_by_auth_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "council_grants" ADD CONSTRAINT "council_grants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_connections" ADD CONSTRAINT "drive_connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_connections" ADD CONSTRAINT "drive_connections_connected_by_auth_users_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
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
ALTER TABLE "entries" ADD CONSTRAINT "entries_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_grant_id_council_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."council_grants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_coverages" ADD CONSTRAINT "fee_coverages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_coverages" ADD CONSTRAINT "fee_coverages_entry_id_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_coverages" ADD CONSTRAINT "fee_coverages_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_closings" ADD CONSTRAINT "month_closings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_closings" ADD CONSTRAINT "month_closings_closed_by_auth_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_setup_invites" ADD CONSTRAINT "org_setup_invites_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_donations" ADD CONSTRAINT "person_donations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_donations" ADD CONSTRAINT "person_donations_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_requests" ADD CONSTRAINT "registration_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_requests" ADD CONSTRAINT "registration_requests_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_requests" ADD CONSTRAINT "registration_requests_reviewed_by_auth_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_years" ADD CONSTRAINT "social_years_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_accounts" ADD CONSTRAINT "auth_accounts_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "aci_payments_one_confirmed_idx" ON "aci_payments" USING btree ("organization_id","year") WHERE status = 'confirmed';--> statement-breakpoint
CREATE INDEX "activities_org_date_idx" ON "activities" USING btree ("organization_id","start_date");--> statement-breakpoint
CREATE INDEX "attachments_entry_idx" ON "attachments" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "audit_logs_org_entity_idx" ON "audit_logs" USING btree ("organization_id","entity","entity_id");--> statement-breakpoint
CREATE INDEX "audit_logs_org_created_idx" ON "audit_logs" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "council_grants_org_year_idx" ON "council_grants" USING btree ("organization_id","year");--> statement-breakpoint
CREATE INDEX "election_events_election_idx" ON "election_events" USING btree ("election_id","at");--> statement-breakpoint
CREATE INDEX "election_offices_election_idx" ON "election_offices" USING btree ("election_id");--> statement-breakpoint
CREATE UNIQUE INDEX "election_offices_one_open_nomination_idx" ON "election_offices" USING btree ("election_id") WHERE nomination_status = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "election_rounds_one_open_idx" ON "election_rounds" USING btree ("election_id") WHERE open;--> statement-breakpoint
CREATE INDEX "election_voters_election_idx" ON "election_voters" USING btree ("election_id");--> statement-breakpoint
CREATE INDEX "election_votes_round_idx" ON "election_votes" USING btree ("round_id");--> statement-breakpoint
CREATE INDEX "elections_org_idx" ON "elections" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "entries_org_date_idx" ON "entries" USING btree ("organization_id","date");--> statement-breakpoint
CREATE INDEX "fee_coverages_org_year_idx" ON "fee_coverages" USING btree ("organization_id","year");--> statement-breakpoint
CREATE INDEX "fee_coverages_entry_idx" ON "fee_coverages" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "memberships_org_person_idx" ON "memberships" USING btree ("organization_id","person_id");--> statement-breakpoint
CREATE INDEX "people_org_name_idx" ON "people" USING btree ("organization_id","full_name");--> statement-breakpoint
CREATE INDEX "registration_requests_org_status_idx" ON "registration_requests" USING btree ("organization_id","status");