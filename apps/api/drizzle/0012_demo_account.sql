CREATE TABLE "demo_account" (
	"user_id" text PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"hl_address" text NOT NULL,
	"hl_owner_secret_id" text,
	"hl_connection_id" text,
	"granted_usd" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "demo_account" ADD CONSTRAINT "demo_account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_account" ADD CONSTRAINT "demo_account_hl_owner_secret_id_vault_secret_id_fk" FOREIGN KEY ("hl_owner_secret_id") REFERENCES "public"."vault_secret"("id") ON DELETE set null ON UPDATE no action;