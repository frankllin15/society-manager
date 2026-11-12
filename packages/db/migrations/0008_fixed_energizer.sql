ALTER TYPE "public"."transaction_category" ADD VALUE 'transfer_out';--> statement-breakpoint
ALTER TYPE "public"."transaction_category" ADD VALUE 'transfer_in';--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "transfer_id" uuid;