import { z } from "zod";

export const threadSourceSchema = z.enum([
  "slack",
  "linear",
  "github",
  "dashboard",
  "schedule",
]);

export const threadStatusSchema = z.enum(["running", "error", "finished", "idle"]);

export const slackThreadRefSchema = z.object({
  channel_id: z.string().min(1),
  thread_ts: z.string().min(1),
});

export const linearIssueRefSchema = z.object({
  id: z.string().min(1),
  identifier: z.string().min(1),
  title: z.string(),
});

export const threadMetadataSchema = z
  .object({
    title: z.string().optional(),
    repo: z.string().optional(),
    repo_full_name: z.string().optional(),
    github_login: z.string().optional(),
    source: threadSourceSchema,
    slack_thread: slackThreadRefSchema.optional(),
    linear_issue: linearIssueRefSchema.optional(),
    branch: z.string().optional(),
    model: z.string().optional(),
    effort: z.string().optional(),
    plan_mode: z.boolean().optional(),
    plan_status: z.string().nullable().optional(),
    resolved: z.boolean().optional(),
    viewed: z.boolean().optional(),
    trace_url: z.string().nullable().optional(),
    sandbox_id: z.string().nullable().optional(),
  })
  .passthrough();

export const repoFullNameSchema = z
  .string()
  .regex(/^[\w.-]+\/[\w.-]+$/, "Expected owner/repo");

export const messageInputSchema = z.object({
  message: z.string().min(1),
});

export type ThreadMetadataInput = z.infer<typeof threadMetadataSchema>;
export type MessageInput = z.infer<typeof messageInputSchema>;
