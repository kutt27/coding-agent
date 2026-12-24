import { Client } from "@langchain/langgraph-sdk";
import { env } from "../config/env.js";

let cachedClient: Client | null = null;

export function getLangGraphClient(): Client {
  if (!cachedClient) {
    cachedClient = new Client({
      apiUrl: env.LANGGRAPH_URL,
      apiKey: env.LANGSMITH_API_KEY,
    });
  }
  return cachedClient;
}

export type ThreadMetadataRecord = Record<string, unknown>;

export async function ensureThread(
  threadId: string,
  metadata: ThreadMetadataRecord,
): Promise<void> {
  await getLangGraphClient().threads.create({
    threadId,
    metadata,
    ifExists: "do_nothing",
  });
}

export async function updateThreadMetadata(
  threadId: string,
  metadata: ThreadMetadataRecord,
): Promise<void> {
  await getLangGraphClient().threads.update(threadId, { metadata });
}

export async function getThread(threadId: string) {
  return getLangGraphClient().threads.get(threadId);
}

export async function deleteThread(threadId: string): Promise<void> {
  await getLangGraphClient().threads.delete(threadId);
}

export type MultitaskStrategy = "interrupt" | "enqueue" | "reject" | "rollback";

export interface DispatchRunOptions {
  threadId: string;
  assistantId?: string;
  input: { messages: Array<{ role: string; content: unknown }> };
  config: { configurable: Record<string, unknown> };
  metadata?: Record<string, unknown>;
  source: string;
  multitaskStrategy?: MultitaskStrategy;
}

export async function dispatchAgentRun(options: DispatchRunOptions) {
  const client = getLangGraphClient();
  const agentVersion = process.env.LANGCHAIN_REVISION_ID;

  return client.runs.create(options.threadId, options.assistantId ?? "agent", {
    input: options.input,
    config: options.config,
    metadata: {
      ...options.metadata,
      source: options.source,
      ...(agentVersion ? { LANGSMITH_AGENT_VERSION: agentVersion } : {}),
    },
    multitaskStrategy: options.multitaskStrategy ?? "interrupt",
  });
}

export async function cancelRun(threadId: string, runId: string): Promise<void> {
  await getLangGraphClient().runs.cancel(threadId, runId);
}

export async function listRuns(threadId: string) {
  return getLangGraphClient().runs.list(threadId);
}

export async function* streamThreadEvents(
  threadId: string,
  payload: Record<string, unknown>,
): AsyncGenerator<string> {
  const stream = await getLangGraphClient().runs.stream(threadId, "agent", {
    input: payload,
    streamMode: ["values", "updates", "messages"],
  });
  for await (const chunk of stream) {
    yield `${JSON.stringify(chunk)}\n`;
  }
}

export async function getThreadState(threadId: string) {
  return getLangGraphClient().threads.getState(threadId);
}

export async function getThreadHistory(threadId: string) {
  return getLangGraphClient().threads.getHistory(threadId);
}

export async function searchThreads(
  metadata: ThreadMetadataRecord,
  options?: { limit?: number; offset?: number },
) {
  return getLangGraphClient().threads.search({
    metadata,
    limit: options?.limit,
    offset: options?.offset,
  });
}
