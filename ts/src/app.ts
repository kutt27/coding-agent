import { Hono } from "hono";
import { cors } from "hono/cors";
import { env } from "./config/env.js";
import { githubAuthRoutes } from "./routes/auth/github.js";
import { notionAuthRoutes } from "./routes/auth/notion.js";
import { slackAuthRoutes } from "./routes/auth/slack.js";
import { agentInstructionRoutes } from "./routes/dashboard/agent-instructions.js";
import { adminRoutes } from "./routes/dashboard/admin.js";
import { chatRoutes } from "./routes/dashboard/chat.js";
import { credentialRoutes } from "./routes/dashboard/credentials.js";
import { meRoutes } from "./routes/dashboard/me.js";
import { optionsRoutes } from "./routes/dashboard/options.js";
import { planRoutes } from "./routes/dashboard/plans.js";
import { profileRoutes } from "./routes/dashboard/profiles.js";
import { repoRoutes } from "./routes/dashboard/repos.js";
import { reviewStyleRoutes } from "./routes/dashboard/review-styles.js";
import { reviewRoutes } from "./routes/dashboard/reviews.js";
import { scheduleRoutes } from "./routes/dashboard/schedules.js";
import { snapshotRoutes } from "./routes/dashboard/snapshots.js";
import { teamCredentialRoutes } from "./routes/dashboard/team-credentials.js";
import { teamSettingsRoutes } from "./routes/dashboard/team-settings.js";
import { threadRoutes } from "./routes/dashboard/threads.js";
import { usageRoutes } from "./routes/dashboard/usage.js";
import { healthRoutes } from "./routes/health.js";
import { completionWebhookRoutes } from "./routes/webhooks/completion.js";
import { githubWebhookRoutes } from "./routes/webhooks/github.js";
import { linearWebhookRoutes } from "./routes/webhooks/linear.js";
import { slackWebhookRoutes } from "./routes/webhooks/slack.js";

export function createApp() {
  const app = new Hono();

  app.use(
    "/dashboard/api/*",
    cors({
      origin: env.DASHBOARD_BASE_URL,
      credentials: true,
    }),
  );

  app.route("/dashboard/api/auth", githubAuthRoutes);
  app.route("/dashboard/api/slack", slackAuthRoutes);
  app.route("/dashboard/api/notion", notionAuthRoutes);
  app.route("/dashboard/api", repoRoutes);
  app.route("/dashboard/api", meRoutes);
  app.route("/dashboard/api", optionsRoutes);
  app.route("/dashboard/api", agentInstructionRoutes);
  app.route("/dashboard/api", chatRoutes);
  app.route("/dashboard/api", credentialRoutes);
  app.route("/dashboard/api", planRoutes);
  app.route("/dashboard/api", profileRoutes);
  app.route("/dashboard/api", reviewStyleRoutes);
  app.route("/dashboard/api", reviewRoutes);
  app.route("/dashboard/api", scheduleRoutes);
  app.route("/dashboard/api", snapshotRoutes);
  app.route("/dashboard/api", teamCredentialRoutes);
  app.route("/dashboard/api", teamSettingsRoutes);
  app.route("/dashboard/api", threadRoutes);
  app.route("/dashboard/api", usageRoutes);
  app.route("/dashboard/api/admin", adminRoutes);
  app.route("/webhooks/slack", slackWebhookRoutes);
  app.route("/webhooks/linear", linearWebhookRoutes);
  app.route("/webhooks/github", githubWebhookRoutes);
  app.route("/webhooks/run-complete", completionWebhookRoutes);
  app.route("/health", healthRoutes);

  return app;
}
