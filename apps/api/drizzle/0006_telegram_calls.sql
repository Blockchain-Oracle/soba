CREATE TYPE "public"."call_outcome" AS ENUM('open', 'tp1', 'stop', 'expired', 'untracked');--> statement-breakpoint
CREATE TYPE "public"."call_source_kind" AS ENUM('channel', 'group', 'user', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."call_status" AS ENUM('armed', 'copied', 'ignored', 'expired');--> statement-breakpoint
CREATE TYPE "public"."call_via" AS ENUM('forward', 'direct', 'guest', 'channel');--> statement-breakpoint
CREATE TABLE "call_follow" (
	"user_id" text NOT NULL,
	"source_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "call_follow_user_id_source_id_pk" PRIMARY KEY("user_id","source_id")
);
--> statement-breakpoint
CREATE TABLE "call_source" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" "call_source_kind" NOT NULL,
	"title" text NOT NULL,
	"username" text,
	"bot_admin" boolean DEFAULT false NOT NULL,
	"added_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_link" (
	"user_id" text PRIMARY KEY NOT NULL,
	"telegram_user_id" text NOT NULL,
	"chat_id" text NOT NULL,
	"username" text,
	"name" text NOT NULL,
	"consent_at" timestamp,
	"receipts" boolean DEFAULT true NOT NULL,
	"alerts" boolean DEFAULT true NOT NULL,
	"daily_summary" boolean DEFAULT false NOT NULL,
	"summary_hour" integer DEFAULT 20 NOT NULL,
	"time_zone" text,
	"last_summary_on" text,
	"linked_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_link_telegram_user_id_unique" UNIQUE("telegram_user_id")
);
--> statement-breakpoint
CREATE TABLE "telegram_link_code" (
	"code" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trade_call" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"source_id" text,
	"source_title" text NOT NULL,
	"via" "call_via" NOT NULL,
	"symbol" text NOT NULL,
	"side" text NOT NULL,
	"leverage" double precision,
	"entry_low" double precision,
	"entry_high" double precision,
	"stop" double precision,
	"targets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"price_at_call" double precision,
	"status" "call_status" DEFAULT 'armed' NOT NULL,
	"outcome" "call_outcome" DEFAULT 'open' NOT NULL,
	"outcome_at" timestamp,
	"bot_chat_id" text,
	"bot_message_id" integer,
	"copy_connection_id" text,
	"copy_venue" "venue",
	"copy_mode" "mode",
	"copy_ref" text,
	"copy_fill_price" double precision,
	"copy_size" double precision,
	"posted_at" timestamp NOT NULL,
	"received_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "call_follow" ADD CONSTRAINT "call_follow_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_follow" ADD CONSTRAINT "call_follow_source_id_call_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."call_source"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_source" ADD CONSTRAINT "call_source_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_link" ADD CONSTRAINT "telegram_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_link_code" ADD CONSTRAINT "telegram_link_code_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_call" ADD CONSTRAINT "trade_call_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_call" ADD CONSTRAINT "trade_call_source_id_call_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."call_source"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_call" ADD CONSTRAINT "trade_call_copy_connection_id_connection_id_fk" FOREIGN KEY ("copy_connection_id") REFERENCES "public"."connection"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trade_call_user_idx" ON "trade_call" USING btree ("user_id","received_at");--> statement-breakpoint
CREATE INDEX "trade_call_open_idx" ON "trade_call" USING btree ("outcome");