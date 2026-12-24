import type { Finding } from "./finding.js";

export type ReviewStatus = "pending" | "running" | "completed" | "failed";

export type ReviewStyleStatus = "pending" | "running" | "completed" | "failed";

export interface ReviewStyle {
  fullName: string;
  customPrompt: string | null;
  analysisSummary: string | null;
  status: ReviewStyleStatus;
  topReviewers: string[];
  prsSampled: number | null;
  reviewsSampled: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewSummary {
  owner: string;
  repo: string;
  number: number;
  title: string;
  author: string;
  state: "draft" | "open" | "merged" | "closed";
  status: ReviewStatus;
  findingsCount: number;
  createdAt: string;
  updatedAt: string;
  url: string;
}

export interface ReviewDetail extends ReviewSummary {
  findings: Finding[];
  summary: string | null;
}

export interface ReviewComment {
  id: string;
  author: string;
  body: string;
  file: string | null;
  line: number | null;
  createdAt: string;
}
