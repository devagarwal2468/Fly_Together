ALTER TABLE "airline_quotes" ADD COLUMN "base_fare_per_seat" integer;--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD COLUMN "taxes_and_fees_per_seat" integer;--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD COLUMN "deposit_percent_bps" integer;--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD COLUMN "balance_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD COLUMN "name_submission_deadline" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD COLUMN "cancellation_terms" text;--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD COLUMN "flight_number" varchar(12);--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD COLUMN "best_individual_fare_at_quote" integer;--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD COLUMN "best_individual_fare_observed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "booking_requests" ADD COLUMN "passenger_names" jsonb;--> statement-breakpoint
ALTER TABLE "travel_groups" ADD COLUMN "individual_fare_basis" varchar(200);--> statement-breakpoint
ALTER TABLE "travel_groups" ADD COLUMN "individual_fare_observed_at" date;--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD CONSTRAINT "airline_quotes_deposit_check" CHECK ("airline_quotes"."deposit_percent_bps" IS NULL OR ("airline_quotes"."deposit_percent_bps" >= 0 AND "airline_quotes"."deposit_percent_bps" <= 10000));--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD CONSTRAINT "airline_quotes_itemised_check" CHECK ("airline_quotes"."base_fare_per_seat" IS NULL OR "airline_quotes"."taxes_and_fees_per_seat" IS NULL OR "airline_quotes"."base_fare_per_seat" + "airline_quotes"."taxes_and_fees_per_seat" = "airline_quotes"."fare_per_seat");