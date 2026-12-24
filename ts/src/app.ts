import { Hono } from "hono";
import { cors } from "hono/cors";
import { env } from "./config/env.js";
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

  app.route("/health", healthRoutes);

  return app;
}
