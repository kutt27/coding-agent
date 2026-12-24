export interface RepoConfig {
  owner: string;
  name: string;
  branch?: string;
}

export interface Schedule {
  id: string;
  createdBy: string;
  cron: string;
  task: string;
  repoConfig: RepoConfig | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationTemplate {
  id: string;
  name: string;
  description: string;
  cron: string;
  task: string;
}
