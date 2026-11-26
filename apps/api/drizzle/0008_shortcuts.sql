CREATE TABLE "shortcut" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"rule" jsonb NOT NULL,
	"on" boolean DEFAULT true NOT NULL,
	"source" text NOT NULL,
	"fired_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "shortcuts_seeded_at" timestamp;--> statement-breakpoint
ALTER TABLE "shortcut" ADD CONSTRAINT "shortcut_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shortcut_user_idx" ON "shortcut" USING btree ("user_id");