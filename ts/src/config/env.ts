import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),

  // LangGraph
  LANGGRAPH_URL: z.string().url().default("http://localhost:2024"),
  LANGSMITH_API_KEY: z.string().optional(),

  // GitHub App
  GITHUB_APP_ID: z.string().min(1),
  GITHUB_APP_PRIVATE_KEY: z.string().min(1),
  GITHUB_APP_INSTALLATION_ID: z.string().min(1),
  GITHUB_APP_CLIENT_ID: z.string().min(1),
  GITHUB_APP_CLIENT_SECRET: z.string().min(1),

  // Dashboard
  DASHBOARD_BASE_URL: z.string().url(),
  DASHBOARD_API_BASE_URL: z.string().url().optional(),
  DASHBOARD_JWT_SECRET: z.string().min(1),

  // Webhooks
  SLACK_SIGNING_SECRET: z.string().min(1),
  SLACK_BOT_TOKEN: z.string().min(1),
  SLACK_BOT_USER_ID: z.string().min(1),
  SLACK_BOT_USERNAME: z.string().min(1),
  SLACK_CLIENT_ID: z.string().optional(),
  SLACK_CLIENT_SECRET: z.string().optional(),
  LINEAR_WEBHOOK_SECRET: z.string().min(1),
  LINEAR_API_KEY: z.string().optional(),
  GITHUB_WEBHOOK_SECRET: z.string().min(1),

  // Database
  DATABASE_URL: z.string().min(1),

  // Notion OAuth
  NOTION_CLIENT_ID: z.string().optional(),
  NOTION_CLIENT_SECRET: z.string().optional(),

  // Encryption
  TOKEN_ENCRYPTION_KEY: z.string().min(1),

  // Sandbox defaults
  DEFAULT_REPO_OWNER: z.string().default("langchain-ai"),
  DEFAULT_REPO_NAME: z.string().optional(),

  // Admin
  CONFIGURED_ADMINS: z.string().default(""),
  ALLOWED_GITHUB_ORGS: z.string().default(""),

  // Run completion
  RUN_COMPLETE_WEBHOOK_SECRET: z.string().optional(),

  // Observability
  OBSERVABILITY_AUTHORIZED_EMAILS: z.string().default(""),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return result.data;
}

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  if (!cachedEnv) {
    cachedEnv = parseEnv();
  }
  return cachedEnv;
}

export const env: Env = new Proxy({} as Env, {
  get(_target, prop) {
    return getEnv()[prop as keyof Env];
  },
});
