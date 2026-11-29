CREATE TABLE "demo_wallet" (
	"user_id" text PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"evm_address" text NOT NULL,
	"evm_secret_id" text,
	"evm_connection_id" text,
	"ton_address" text NOT NULL,
	"ton_secret_id" text,
	"ton_connection_id" text,
	"granted_wei" text DEFAULT '0' NOT NULL,
	"granted_nano" text DEFAULT '0' NOT NULL,
	"last_error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "demo_wallet" ADD CONSTRAINT "demo_wallet_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_wallet" ADD CONSTRAINT "demo_wallet_evm_secret_id_vault_secret_id_fk" FOREIGN KEY ("evm_secret_id") REFERENCES "public"."vault_secret"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_wallet" ADD CONSTRAINT "demo_wallet_ton_secret_id_vault_secret_id_fk" FOREIGN KEY ("ton_secret_id") REFERENCES "public"."vault_secret"("id") ON DELETE set null ON UPDATE no action;