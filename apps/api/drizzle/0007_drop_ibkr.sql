-- Interactive Brokers is no longer an app Sōba connects (2026-11-25: it would
-- have needed the user's IBKR password). Its rows go first, so the type can be
-- rebuilt without the value. Activity keeps nothing that names it.
DELETE FROM "activity" WHERE "venue" = 'ibkr';--> statement-breakpoint
UPDATE "trade_call" SET "copy_venue" = NULL WHERE "copy_venue" = 'ibkr';--> statement-breakpoint
DELETE FROM "vault_secret" WHERE "id" IN (SELECT "secret_id" FROM "connection" WHERE "venue" = 'ibkr' AND "secret_id" IS NOT NULL);--> statement-breakpoint
DELETE FROM "connection" WHERE "venue" = 'ibkr';--> statement-breakpoint
ALTER TABLE "activity" ALTER COLUMN "venue" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "connection" ALTER COLUMN "venue" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "trade_call" ALTER COLUMN "copy_venue" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."venue";--> statement-breakpoint
CREATE TYPE "public"."venue" AS ENUM('hyperliquid', 'polymarket', 'gram', 'trust', 'binance', 'bybit', 'okx', 'coinbase');--> statement-breakpoint
ALTER TABLE "activity" ALTER COLUMN "venue" SET DATA TYPE "public"."venue" USING "venue"::"public"."venue";--> statement-breakpoint
ALTER TABLE "connection" ALTER COLUMN "venue" SET DATA TYPE "public"."venue" USING "venue"::"public"."venue";--> statement-breakpoint
ALTER TABLE "trade_call" ALTER COLUMN "copy_venue" SET DATA TYPE "public"."venue" USING "copy_venue"::"public"."venue";