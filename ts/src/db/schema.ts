import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  login: text("login").primaryKey(),
  email: text("email"),
  avatarUrl: text("avatar_url"),
  encryptedGhToken: text("encrypted_gh_token"),
  encryptedGhRefreshToken: text("encrypted_gh_refresh_token"),
  tokenExpiresAt: timestamp("token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const profiles = pgTable("profiles", {
  login: text("login")
    .primaryKey()
    .references(() => users.login),
  defaultModel: text("default_model").notNull(),
  reasoningEffort: text("reasoning_effort").notNull(),
  defaultSubagentModel: text("default_subagent_model"),
  subagentReasoningEffort: text("subagent_reasoning_effort"),
  defaultRepo: text("default_repo"),
  baseBranch: text("base_branch").default("main"),
  branchPrefix: text("branch_prefix"),
  autoFixCi: boolean("auto_fix_ci").default(true),
  createPrs: boolean("create_prs").default(false),
  reviewDraftPrs: boolean("review_draft_prs"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const userMappings = pgTable("user_mappings", {
  githubLogin: text("github_login").primaryKey(),
  workEmail: text("work_email"),
  slackUserId: text("slack_user_id"),
  source: text("source").notNull(),
  status: text("status").default("active"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const teamSettings = pgTable("team_settings", {
  id: text("id").primaryKey().default("default"),
  reviewDraftPrs: boolean("review_draft_prs").default(false),
  prSummaries: boolean("pr_summaries").default(true),
  reviewTraceLinks: boolean("review_trace_links").default(true),
  gatewayEnabled: boolean("gateway_enabled"),
  fableEnabled: boolean("fable_enabled").default(false),
  orgGuidelines: text("org_guidelines"),
  defaultAgentModel: text("default_agent_model"),
  defaultAgentReasoningEffort: text("default_agent_reasoning_effort"),
  defaultAgentSubagentModel: text("default_agent_subagent_model"),
  defaultAgentSubagentEffort: text("default_agent_subagent_reasoning_effort"),
  defaultRepo: text("default_repo"),
  defaultReviewerModel: text("default_reviewer_model"),
  defaultReviewerEffort: text("default_reviewer_reasoning_effort"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const reviewStyles = pgTable("review_styles", {
  fullName: text("full_name").primaryKey(),
  customPrompt: text("custom_prompt"),
  analysisSummary: text("analysis_summary"),
  status: text("status").default("pending"),
  topReviewers: text("top_reviewers").array(),
  prsSampled: integer("prs_sampled"),
  reviewsSampled: integer("reviews_sampled"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const agentInstructions = pgTable("agent_instructions", {
  fullName: text("full_name").primaryKey(),
  instructions: text("instructions"),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const enabledReviewRepos = pgTable("enabled_review_repos", {
  fullName: text("full_name").primaryKey(),
  enabled: boolean("enabled").default(true),
});

export const schedules = pgTable("schedules", {
  id: text("id").primaryKey(),
  createdBy: text("created_by"),
  cron: text("cron").notNull(),
  task: text("task").notNull(),
  repoConfig: jsonb("repo_config"),
  configurable: jsonb("configurable"),
  enabled: boolean("enabled").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const repoSnapshots = pgTable("repo_snapshots", {
  fullName: text("full_name").primaryKey(),
  dockerfile: text("dockerfile"),
  status: text("status").default("pending"),
  snapshotId: text("snapshot_id"),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const teamCredentials = pgTable("team_credentials", {
  id: text("id").primaryKey(),
  encryptedConfig: jsonb("encrypted_config"),
  connected: boolean("connected").default(false),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const userCredentials = pgTable(
  "user_credentials",
  {
    login: text("login").notNull(),
    provider: text("provider").notNull(),
    encryptedConfig: jsonb("encrypted_config"),
    connected: boolean("connected").default(false),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.login, table.provider] })],
);
