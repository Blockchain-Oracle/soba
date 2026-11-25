CREATE TABLE "user_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"view_mode" "mode" DEFAULT 'live' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "value_snapshot" (
	"connection_id" text NOT NULL,
	"at" timestamp NOT NULL,
	"value_usd" double precision,
	"pnl_usd" double precision DEFAULT 0 NOT NULL,
	CONSTRAINT "value_snapshot_connection_id_at_pk" PRIMARY KEY("connection_id","at")
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "value_snapshot" ADD CONSTRAINT "value_snapshot_connection_id_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "connection_slot_idx" ON "connection" USING btree ("user_id","venue","mode") WHERE status in ('active', 'error');