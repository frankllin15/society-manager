CREATE TYPE "public"."education_level" AS ENUM('elementary', 'high_school', 'technical', 'undergraduate', 'postgraduate');--> statement-breakpoint
CREATE TYPE "public"."marital_status" AS ENUM('single', 'married', 'divorced', 'widowed');--> statement-breakpoint
CREATE TYPE "public"."sex" AS ENUM('female', 'male');--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "sex" "sex";--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "marital_status" "marital_status";--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "education" "education_level";--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "has_children" boolean;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "disability" text;