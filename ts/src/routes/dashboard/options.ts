import { Hono } from "hono";
import type { ModelOption } from "@open-swe/shared";
import { requireSession, type AppEnv } from "../../middleware/session.js";

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: "claude-opus-4-5",
    label: "Claude Opus 4.5",
    efforts: ["low", "medium", "high"],
    defaultEffort: "high",
    supportsImages: true,
  },
  {
    id: "claude-sonnet-4-5",
    label: "Claude Sonnet 4.5",
    efforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsImages: true,
  },
  {
    id: "gpt-5",
    label: "GPT-5",
    efforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsImages: true,
  },
  {
    id: "gemini-2.5-pro",
    label: "Gemini 2.5 Pro",
    efforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsImages: true,
  },
  {
    id: "kimi-k2",
    label: "Kimi K2",
    efforts: ["low", "medium", "high"],
    defaultEffort: "medium",
    supportsImages: false,
  },
];

export const optionsRoutes = new Hono<AppEnv>();

optionsRoutes.get("/options", requireSession, (c) => c.json({ models: MODEL_OPTIONS }));
