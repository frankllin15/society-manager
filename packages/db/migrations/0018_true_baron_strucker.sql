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
ALTER TABLE "people" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "auth_users" ADD COLUMN "username" text;--> statement-breakpoint
ALTER TABLE "auth_users" ADD COLUMN "display_username" text;--> statement-breakpoint
ALTER TABLE "auth_users" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "auth_users" ADD COLUMN "temp_password_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "org_setup_invites" ADD CONSTRAINT "org_setup_invites_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_organization_id_user_id_unique" UNIQUE("organization_id","user_id");--> statement-breakpoint
ALTER TABLE "auth_users" ADD CONSTRAINT "auth_users_username_unique" UNIQUE("username");--> statement-breakpoint
-- Contas que já existem: liga à pessoa de mesmo e-mail (a mais antiga, se houver duas na mesma sociedade), como a Área do sócio fazia.
UPDATE "people" p SET "user_id" = u."id" FROM "auth_users" u WHERE lower(p."email") = lower(u."email") AND p."id" = (SELECT p2."id" FROM "people" p2 WHERE p2."organization_id" = p."organization_id" AND lower(p2."email") = lower(u."email") ORDER BY p2."created_at", p2."id" LIMIT 1);
