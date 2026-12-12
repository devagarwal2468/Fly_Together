ALTER TABLE "travel_groups" ADD COLUMN "min_reached_at" timestamp with time zone;--> statement-breakpoint
-- Backfill: groups that already reached their minimum keep that first time, so later automatic flips stay silent.
UPDATE "travel_groups" AS g SET "min_reached_at" = h."first_at"
FROM (
  SELECT "group_id", min("changed_at") AS "first_at"
  FROM "group_status_history"
  WHERE "to_status" = 'MIN_REACHED'
  GROUP BY "group_id"
) AS h
WHERE h."group_id" = g."id" AND g."min_reached_at" IS NULL;
