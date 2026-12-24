export interface SessionUser {
  login: string;
  email: string | null;
  avatarUrl: string | null;
  isAdmin: boolean;
}

export interface Profile {
  login: string;
  defaultModel: string;
  reasoningEffort: string;
  defaultSubagentModel: string | null;
  subagentReasoningEffort: string | null;
  defaultRepo: string | null;
  baseBranch: string | null;
  branchPrefix: string | null;
  autoFixCi: boolean;
  createPrs: boolean;
  reviewDraftPrs: boolean | null;
  updatedAt: string;
}

export interface UserMapping {
  githubLogin: string;
  workEmail: string | null;
  slackUserId: string | null;
  source: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeamSettings {
  id: string;
  reviewDraftPrs: boolean | null;
  prSummaries: boolean | null;
  reviewTraceLinks: boolean | null;
  gatewayEnabled: boolean | null;
  fableEnabled: boolean | null;
  orgGuidelines: string | null;
  defaultAgentModel: string | null;
  defaultAgentReasoningEffort: string | null;
  defaultAgentSubagentModel: string | null;
  defaultAgentSubagentEffort: string | null;
  defaultRepo: string | null;
  defaultReviewerModel: string | null;
  defaultReviewerEffort: string | null;
  updatedAt: string;
}
