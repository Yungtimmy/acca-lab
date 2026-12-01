CREATE TABLE "build_legs" (
	"id" text PRIMARY KEY NOT NULL,
	"slip_id" text NOT NULL,
	"position" integer NOT NULL,
	"event_id" text NOT NULL,
	"league_id" text NOT NULL,
	"home" text NOT NULL,
	"away" text NOT NULL,
	"kickoff" timestamp with time zone NOT NULL,
	"market_key" text NOT NULL,
	"outcome_id" text NOT NULL,
	"specifier" text,
	"pick" text NOT NULL,
	"odds" numeric(12, 6) NOT NULL,
	"fair_p" numeric(10, 6),
	"side" text NOT NULL,
	"result" text DEFAULT 'pending' NOT NULL,
	"home_score" integer,
	"away_score" integer
);
--> statement-breakpoint
CREATE TABLE "build_slips" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"target_odds" numeric(12, 4),
	"combined_odds" numeric(14, 6),
	"fair_hit" numeric(10, 6),
	"expected_return" numeric(12, 6),
	"share_code" text,
	"status" text DEFAULT 'open' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "build_legs" ADD CONSTRAINT "build_legs_slip_id_build_slips_id_fk" FOREIGN KEY ("slip_id") REFERENCES "public"."build_slips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "build_legs_slip_idx" ON "build_legs" USING btree ("slip_id");--> statement-breakpoint
CREATE INDEX "build_legs_result_idx" ON "build_legs" USING btree ("result");