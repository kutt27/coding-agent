import { Hono } from "hono";
import { cors } from "hono/cors";
import { env } from "./config/env.js";
import { githubAuthRoutes } from "./routes/auth/github.js";
import { meRoutes } from "./routes/dashboard/me.js";
import { optionsRoutes } from "./routes/dashboard/options.js";
import { healthRoutes } from "./routes/health.js";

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
  app.route("/dashboard/api", meRoutes);
  app.route("/dashboard/api", optionsRoutes);
  app.route("/health", healthRoutes);

  return app;
}
