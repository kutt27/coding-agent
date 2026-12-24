export interface ModelOption {
  id: string;
  label: string;
  efforts: string[];
  defaultEffort: string;
  supportsImages: boolean;
}

export interface ModelConfig {
  model: string;
  effort: string;
  subagentModel?: string;
  subagentEffort?: string;
}
