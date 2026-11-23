CREATE TABLE "fixtures" (
	"id" text PRIMARY KEY NOT NULL,
	"league_id" text NOT NULL,
	"odds_event_id" text,
	"football_fixture_id" integer,
	"home_team" text NOT NULL,
	"away_team" text NOT NULL,
	"kickoff" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"home_score" integer,
	"away_score" integer,
	"example" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leagues" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"country" text,
	"odds_api_key" text NOT NULL,
	"api_football_id" integer NOT NULL,
	"daily_poll" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "odds_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"fixture_id" text NOT NULL,
	"market" text NOT NULL,
	"selection" text NOT NULL,
	"line" numeric(8, 2),
	"bookmaker" text NOT NULL,
	"decimal_odds" numeric(12, 6),
	"sharp_p" numeric(10, 6),
	"sharp_label" text NOT NULL,
	"model_p" numeric(10, 6),
	"model_name" text,
	"manual_override" boolean DEFAULT false NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	"example" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"bankroll_ngn" numeric(14, 2) DEFAULT '50000' NOT NULL,
	"kelly_fraction" text DEFAULT 'quarter' NOT NULL,
	"default_book" text DEFAULT 'SportyBet' NOT NULL,
	"odds_requests_remaining" integer,
	"odds_requests_used" integer,
	"odds_requests_last" integer,
	"odds_monthly_budget" integer DEFAULT 500 NOT NULL,
	"football_requests_remaining" integer,
	"football_requests_limit" integer,
	"last_odds_pull_at" timestamp with time zone,
	"last_fixtures_pull_at" timestamp with time zone,
	"last_pull_status" text,
	"last_pull_message" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "slip_legs" (
	"id" text PRIMARY KEY NOT NULL,
	"slip_id" text NOT NULL,
	"fixture_id" text,
	"position" integer NOT NULL,
	"pick" text NOT NULL,
	"market" text NOT NULL,
	"match_label" text NOT NULL,
	"line" numeric(8, 2),
	"sharp_p" numeric(10, 6),
	"sharp_label" text NOT NULL,
	"bookie_odds" numeric(12, 6) NOT NULL,
	"manual_override" boolean DEFAULT false NOT NULL,
	"result" text DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "slips" (
	"id" text PRIMARY KEY NOT NULL,
	"bookmaker" text NOT NULL,
	"stake_ngn" numeric(14, 2) NOT NULL,
	"combined_odds" numeric(14, 6) NOT NULL,
	"model_hit_rate" numeric(10, 6),
	"expected_return" numeric(12, 6),
	"break_even_p" numeric(10, 6),
	"status" text DEFAULT 'pending' NOT NULL,
	"negative_ev" boolean DEFAULT false NOT NULL,
	"placed_on" timestamp with time zone NOT NULL,
	"settled_at" timestamp with time zone,
	"example" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "odds_snapshots" ADD CONSTRAINT "odds_snapshots_fixture_id_fixtures_id_fk" FOREIGN KEY ("fixture_id") REFERENCES "public"."fixtures"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slip_legs" ADD CONSTRAINT "slip_legs_slip_id_slips_id_fk" FOREIGN KEY ("slip_id") REFERENCES "public"."slips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fixtures_kickoff_idx" ON "fixtures" USING btree ("kickoff");--> statement-breakpoint
CREATE INDEX "fixtures_odds_event_idx" ON "fixtures" USING btree ("odds_event_id");--> statement-breakpoint
CREATE INDEX "odds_fixture_idx" ON "odds_snapshots" USING btree ("fixture_id");--> statement-breakpoint
CREATE INDEX "slip_legs_slip_idx" ON "slip_legs" USING btree ("slip_id");