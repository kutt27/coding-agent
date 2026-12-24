CREATE TABLE "agent_instructions" (
	"full_name" text PRIMARY KEY NOT NULL,
	"instructions" text,
	"created_by" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "enabled_review_repos" (
	"full_name" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"login" text PRIMARY KEY NOT NULL,
	"default_model" text NOT NULL,
	"reasoning_effort" text NOT NULL,
	"default_subagent_model" text,
	"subagent_reasoning_effort" text,
	"default_repo" text,
	"base_branch" text DEFAULT 'main',
	"branch_prefix" text,
	"auto_fix_ci" boolean DEFAULT true,
	"create_prs" boolean DEFAULT false,
	"review_draft_prs" boolean,
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "repo_snapshots" (
	"full_name" text PRIMARY KEY NOT NULL,
	"dockerfile" text,
	"status" text DEFAULT 'pending',
	"snapshot_id" text,
	"created_by" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "review_styles" (
	"full_name" text PRIMARY KEY NOT NULL,
	"custom_prompt" text,
	"analysis_summary" text,
	"status" text DEFAULT 'pending',
	"top_reviewers" text[],
	"prs_sampled" integer,
	"reviews_sampled" integer,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "schedules" (
	"id" text PRIMARY KEY NOT NULL,
	"created_by" text,
	"cron" text NOT NULL,
	"task" text NOT NULL,
	"repo_config" jsonb,
	"configurable" jsonb,
	"enabled" boolean DEFAULT true,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "team_credentials" (
	"id" text PRIMARY KEY NOT NULL,
	"encrypted_config" jsonb,
	"connected" boolean DEFAULT false,
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "team_settings" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"review_draft_prs" boolean DEFAULT false,
	"pr_summaries" boolean DEFAULT true,
	"review_trace_links" boolean DEFAULT true,
	"gateway_enabled" boolean,
	"fable_enabled" boolean DEFAULT false,
	"org_guidelines" text,
	"default_agent_model" text,
	"default_agent_reasoning_effort" text,
	"default_agent_subagent_model" text,
	"default_agent_subagent_reasoning_effort" text,
	"default_repo" text,
	"default_reviewer_model" text,
	"default_reviewer_reasoning_effort" text,
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "user_credentials" (
	"login" text NOT NULL,
	"provider" text NOT NULL,
	"encrypted_config" jsonb,
	"connected" boolean DEFAULT false,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "user_credentials_login_provider_pk" PRIMARY KEY("login","provider")
);
--> statement-breakpoint
CREATE TABLE "user_mappings" (
	"github_login" text PRIMARY KEY NOT NULL,
	"work_email" text,
	"slack_user_id" text,
	"source" text NOT NULL,
	"status" text DEFAULT 'active',
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "users" (
	"login" text PRIMARY KEY NOT NULL,
	"email" text,
	"avatar_url" text,
	"encrypted_gh_token" text,
	"encrypted_gh_refresh_token" text,
	"token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_login_users_login_fk" FOREIGN KEY ("login") REFERENCES "public"."users"("login") ON DELETE no action ON UPDATE no action;
