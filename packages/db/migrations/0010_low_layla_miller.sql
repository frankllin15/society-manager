CREATE TYPE "public"."fee_model" AS ENUM('monthly', 'annual', 'none');--> statement-breakpoint
ALTER TABLE "social_years" ADD COLUMN "fee_model" "fee_model" DEFAULT 'monthly' NOT NULL;