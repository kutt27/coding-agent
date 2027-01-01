import type {
  ModelOption,
  Profile,
  ReviewDetail,
  ReviewSummary,
  SessionUser,
  ThreadSummary,
} from "@open-swe/shared";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) {
        message = body.error;
      }
    } catch {
      // Ignore non-JSON error bodies.
    }
    throw new ApiError(response.status, message);
  }

  return (await response.json()) as T;
}

export function fetchMe(): Promise<SessionUser> {
  return request<SessionUser>("/dashboard/api/me");
}

export function fetchOptions(): Promise<{ models: ModelOption[] }> {
  return request<{ models: ModelOption[] }>("/dashboard/api/options");
}

export function fetchThreads(): Promise<ThreadSummary[]> {
  return request<ThreadSummary[]>("/dashboard/api/threads");
}

export function fetchThread(threadId: string): Promise<ThreadSummary & { state: unknown }> {
  return request<ThreadSummary & { state: unknown }>(
    `/dashboard/api/threads/${encodeURIComponent(threadId)}`,
  );
}

export function sendThreadMessage(
  threadId: string,
  message: string,
): Promise<{ runId: string }> {
  return request<{ runId: string }>(
    `/dashboard/api/threads/${encodeURIComponent(threadId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ message }),
    },
  );
}

export function resolveThread(threadId: string): Promise<{ resolved: boolean }> {
  return request<{ resolved: boolean }>(
    `/dashboard/api/threads/${encodeURIComponent(threadId)}/resolve`,
    { method: "POST" },
  );
}

export function fetchReviews(): Promise<ReviewSummary[]> {
  return request<ReviewSummary[]>("/dashboard/api/reviews");
}

export function fetchReviewDetail(
  owner: string,
  repo: string,
  number: number,
): Promise<ReviewDetail> {
  return request<ReviewDetail>(`/dashboard/api/reviews/${owner}/${repo}/${number}`);
}

export function fetchProfile(): Promise<Profile> {
  return request<Profile>("/dashboard/api/profile");
}

export function updateProfile(updates: Partial<Profile>): Promise<Profile> {
  return request<Profile>("/dashboard/api/profile", {
    method: "PUT",
    body: JSON.stringify(updates),
  });
}

export interface StreamEvent {
  event?: string;
  data: unknown;
}

export async function streamThreadEvents(
  threadId: string,
  payload: Record<string, unknown>,
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(
    `/dashboard/api/threads/${encodeURIComponent(threadId)}/stream/events`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    },
  );

  if (!response.ok || !response.body) {
    throw new ApiError(response.status, `Stream failed with status ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });

    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      const parsed = parseSseFrame(frame);
      if (parsed) {
        onEvent(parsed);
      }
    }
  }

  const leftover = parseSseFrame(buffer);
  if (leftover) {
    onEvent(leftover);
  }
}

export function parseSseFrame(frame: string): StreamEvent | null {
  const lines = frame.split("\n").filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    return null;
  }

  let event: string | undefined;
  const dataLines: string[] = [];
  for (const line of lines) {
    if (line.startsWith("event:")) {
      event = line.slice("event:".length).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trim());
    }
  }

  if (!event && dataLines.length === 0) {
    return null;
  }

  const raw = dataLines.join("\n");
  let data: unknown = raw;
  try {
    data = JSON.parse(raw);
  } catch {
    // Keep raw text when the payload is not JSON.
  }
  return { event, data };
}
