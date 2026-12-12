ALTER TABLE "travel_groups" DROP CONSTRAINT "travel_groups_sizes_check";--> statement-breakpoint
-- Data fix: the API never allowed a minimum below 2, but the old CHECK did. Raise any such row first.
UPDATE "travel_groups" SET "min_group_size" = 2 WHERE "min_group_size" < 2;--> statement-breakpoint
ALTER TABLE "travel_groups" ADD CONSTRAINT "travel_groups_sizes_check" CHECK ("travel_groups"."min_group_size" >= 2 AND "travel_groups"."min_group_size" <= "travel_groups"."target_size");