export interface RepoConfig {
  owner: string;
  name: string;
  fullName: string;
}

export function parseRepoFullName(value: string): RepoConfig | null {
  const trimmed = value.trim();
  const parts = trimmed.split("/");
  if (parts.length !== 2) {
    return null;
  }
  const [owner, name] = parts as [string, string];
  if (!owner || !name) {
    return null;
  }
  return { owner, name, fullName: `${owner}/${name}` };
}
