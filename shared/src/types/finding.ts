export type Severity = "low" | "medium" | "high" | "critical";

export type Confidence = "low" | "medium" | "high";

export type FindingStatus = "open" | "resolved" | "dismissed";

export type DiffSide = "LEFT" | "RIGHT";

export interface Finding {
  id: string;
  severity: Severity;
  confidence: Confidence;
  category: string;
  title: string;
  description: string;
  file: string;
  startLine: number | null;
  endLine: number | null;
  side: DiffSide;
  status: FindingStatus;
  suggestion: string | null;
  diffHunk: string | null;
  inDiff: boolean;
}
