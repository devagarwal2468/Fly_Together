CREATE TABLE "airline_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"airline" varchar(60) NOT NULL,
	"flight_details" varchar(200),
	"fare_per_seat" integer NOT NULL,
	"seats_offered" integer,
	"valid_until" timestamp with time zone NOT NULL,
	"conditions" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "airline_quotes_fare_check" CHECK ("airline_quotes"."fare_per_seat" > 0),
	CONSTRAINT "airline_quotes_status_check" CHECK ("airline_quotes"."status" IN ('ACTIVE', 'SUPERSEDED', 'EXPIRED'))
);
--> statement-breakpoint
CREATE TABLE "booking_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"quote_id" uuid NOT NULL,
	"seats" integer NOT NULL,
	"fare_per_seat" integer NOT NULL,
	"individual_fare_per_seat" integer,
	"group_fare_total" integer NOT NULL,
	"platform_fee_total" integer NOT NULL,
	"fee_tax" integer NOT NULL,
	"total_payable" integer NOT NULL,
	"individual_fare_total" integer,
	"estimated_saving" integer,
	"status" text NOT NULL,
	"payment_status" text DEFAULT 'NONE' NOT NULL,
	"payment_reference" varchar(80),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_requests_member_quote_uq" UNIQUE("member_id","quote_id"),
	CONSTRAINT "booking_requests_status_check" CHECK ("booking_requests"."status" IN ('CONFIRMED', 'DECLINED', 'BOOKED', 'CANCELLED')),
	CONSTRAINT "booking_requests_payment_check" CHECK ("booking_requests"."payment_status" IN ('NONE', 'SIMULATED'))
);
--> statement-breakpoint
CREATE TABLE "group_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"display_name" varchar(80) NOT NULL,
	"seats" integer NOT NULL,
	"share_name_with_group" boolean DEFAULT false NOT NULL,
	"contact_phone" varchar(16),
	"max_acceptable_fare" integer,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"quote_decision" text,
	"decided_at" timestamp with time zone,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	CONSTRAINT "group_members_seats_check" CHECK ("group_members"."seats" >= 1 AND "group_members"."seats" <= 9),
	CONSTRAINT "group_members_status_check" CHECK ("group_members"."status" IN ('ACTIVE', 'LEFT', 'DROPPED')),
	CONSTRAINT "group_members_decision_check" CHECK ("group_members"."quote_decision" IS NULL OR "group_members"."quote_decision" IN ('CONFIRM', 'REJECT'))
);
--> statement-breakpoint
CREATE TABLE "group_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"note" text,
	"changed_by" uuid,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"user_id" uuid NOT NULL,
	"key" varchar(255) NOT NULL,
	"route" varchar(200) NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"status_code" integer,
	"response_body" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idempotency_keys_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"type" varchar(80) NOT NULL,
	"source" varchar(40) NOT NULL,
	"payload" jsonb NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"published_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"last_error" text,
	"dead_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "travel_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(80) NOT NULL,
	"origin_code" varchar(3) NOT NULL,
	"destination_code" varchar(3) NOT NULL,
	"travel_date" date NOT NULL,
	"return_date" date,
	"preferred_airline" varchar(60),
	"min_group_size" integer NOT NULL,
	"target_size" integer NOT NULL,
	"seats_taken" integer DEFAULT 0 NOT NULL,
	"member_count" integer DEFAULT 0 NOT NULL,
	"estimated_individual_fare" integer,
	"target_group_fare" integer,
	"booking_deadline" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'GATHERING' NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_by" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "travel_groups_seats_check" CHECK ("travel_groups"."seats_taken" >= 0 AND "travel_groups"."seats_taken" <= "travel_groups"."target_size"),
	CONSTRAINT "travel_groups_member_count_check" CHECK ("travel_groups"."member_count" >= 0),
	CONSTRAINT "travel_groups_sizes_check" CHECK ("travel_groups"."min_group_size" >= 1 AND "travel_groups"."min_group_size" <= "travel_groups"."target_size"),
	CONSTRAINT "travel_groups_status_check" CHECK ("travel_groups"."status" IN ('GATHERING', 'MIN_REACHED', 'REQUESTING_QUOTES', 'QUOTE_RECEIVED', 'PASSENGER_CONFIRMATION', 'BOOKING_CONFIRMED', 'CANCELLED')),
	CONSTRAINT "travel_groups_fares_check" CHECK (("travel_groups"."estimated_individual_fare" IS NULL OR "travel_groups"."estimated_individual_fare" >= 0) AND ("travel_groups"."target_group_fare" IS NULL OR "travel_groups"."target_group_fare" >= 0)),
	CONSTRAINT "travel_groups_return_check" CHECK ("travel_groups"."return_date" IS NULL OR "travel_groups"."return_date" >= "travel_groups"."travel_date")
);
--> statement-breakpoint
ALTER TABLE "airline_quotes" ADD CONSTRAINT "airline_quotes_group_id_travel_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."travel_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_group_id_travel_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."travel_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_member_id_group_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."group_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_quote_id_airline_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."airline_quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_group_id_travel_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."travel_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_status_history" ADD CONSTRAINT "group_status_history_group_id_travel_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."travel_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "airline_quotes_group_idx" ON "airline_quotes" USING btree ("group_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "airline_quotes_one_active_uq" ON "airline_quotes" USING btree ("group_id") WHERE status = 'ACTIVE';--> statement-breakpoint
CREATE INDEX "booking_requests_user_idx" ON "booking_requests" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "booking_requests_group_idx" ON "booking_requests" USING btree ("group_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "group_members_active_uq" ON "group_members" USING btree ("group_id","user_id") WHERE status = 'ACTIVE';--> statement-breakpoint
CREATE INDEX "group_members_user_idx" ON "group_members" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "group_status_history_group_idx" ON "group_status_history" USING btree ("group_id","changed_at");--> statement-breakpoint
CREATE INDEX "outbox_pending_idx" ON "outbox_events" USING btree ("published_at","next_attempt_at");--> statement-breakpoint
CREATE INDEX "travel_groups_search_idx" ON "travel_groups" USING btree ("origin_code","destination_code","travel_date","status");--> statement-breakpoint
CREATE INDEX "travel_groups_created_idx" ON "travel_groups" USING btree ("created_at","id");