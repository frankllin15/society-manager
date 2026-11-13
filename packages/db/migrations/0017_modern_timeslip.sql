ALTER TYPE "public"."education_level" ADD VALUE 'elementary_incomplete' BEFORE 'elementary';--> statement-breakpoint
ALTER TYPE "public"."education_level" ADD VALUE 'high_school_incomplete' BEFORE 'high_school';--> statement-breakpoint
ALTER TYPE "public"."education_level" ADD VALUE 'undergraduate_incomplete' BEFORE 'undergraduate';--> statement-breakpoint
ALTER TYPE "public"."education_level" ADD VALUE 'masters';--> statement-breakpoint
ALTER TYPE "public"."education_level" ADD VALUE 'doctorate';--> statement-breakpoint
ALTER TYPE "public"."education_level" ADD VALUE 'postdoc';