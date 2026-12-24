import { z } from "zod";
import { repoFullNameSchema } from "./thread.js";

export const profileUpdateSchema = z.object({
  defaultModel: z.string().min(1).optional(),
  reasoningEffort: z.string().min(1).optional(),
  defaultSubagentModel: z.string().min(1).nullable().optional(),
  subagentReasoningEffort: z.string().min(1).nullable().optional(),
  defaultRepo: repoFullNameSchema.nullable().optional(),
  baseBranch: z.string().min(1).nullable().optional(),
  branchPrefix: z.string().nullable().optional(),
  autoFixCi: z.boolean().optional(),
  createPrs: z.boolean().optional(),
  reviewDraftPrs: z.boolean().nullable().optional(),
});

export const teamSettingsUpdateSchema = z.object({
  reviewDraftPrs: z.boolean().nullable().optional(),
  prSummaries: z.boolean().nullable().optional(),
  reviewTraceLinks: z.boolean().nullable().optional(),
  gatewayEnabled: z.boolean().nullable().optional(),
  fableEnabled: z.boolean().nullable().optional(),
  orgGuidelines: z.string().nullable().optional(),
  defaultAgentModel: z.string().nullable().optional(),
  defaultAgentReasoningEffort: z.string().nullable().optional(),
  defaultAgentSubagentModel: z.string().nullable().optional(),
  defaultAgentSubagentEffort: z.string().nullable().optional(),
  defaultRepo: repoFullNameSchema.nullable().optional(),
  defaultReviewerModel: z.string().nullable().optional(),
  defaultReviewerEffort: z.string().nullable().optional(),
});

export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type TeamSettingsUpdateInput = z.infer<typeof teamSettingsUpdateSchema>;
