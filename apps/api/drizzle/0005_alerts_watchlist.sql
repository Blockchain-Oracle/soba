CREATE TYPE "public"."alert_direction" AS ENUM('above', 'below');--> statement-breakpoint
CREATE TYPE "public"."watch_kind" AS ENUM('coin', 'market');--> statement-breakpoint
CREATE TABLE "price_alert" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"watch_item_id" text NOT NULL,
	"direction" "alert_direction" NOT NULL,
	"value" double precision NOT NULL,
	"fired_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "watch_item" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" "watch_kind" NOT NULL,
	"ref" text NOT NULL,
	"outcome" text,
	"title" text,
	"url" text,
	"icon" text,
	"ends_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "glasses" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "alerts_muted_until" timestamp;--> statement-breakpoint
ALTER TABLE "price_alert" ADD CONSTRAINT "price_alert_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_alert" ADD CONSTRAINT "price_alert_watch_item_id_watch_item_id_fk" FOREIGN KEY ("watch_item_id") REFERENCES "public"."watch_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watch_item" ADD CONSTRAINT "watch_item_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "price_alert_item_idx" ON "price_alert" USING btree ("watch_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "watch_item_ref_idx" ON "watch_item" USING btree ("user_id","kind","ref");