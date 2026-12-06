ALTER TYPE "public"."entry_category" ADD VALUE 'bank_fee' BEFORE 'other_in';--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "archived_at" timestamp with time zone;