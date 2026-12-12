CREATE TABLE "user_consents" (
	"user_id" uuid NOT NULL,
	"purpose" varchar(40) NOT NULL,
	"granted" boolean NOT NULL,
	"version" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_consents_user_id_purpose_pk" PRIMARY KEY("user_id","purpose")
);
