import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockClient, ClientCtor } = vi.hoisted(() => {
  const client = {
    threads: {
      create: vi.fn(),
      update: vi.fn(),
      get: vi.fn(),
      delete: vi.fn(),
      getState: vi.fn(),
      getHistory: vi.fn(),
      search: vi.fn(),
    },
    runs: {
      create: vi.fn(),
      cancel: vi.fn(),
      stream: vi.fn(),
      list: vi.fn(),
    },
  };
  return { mockClient: client, ClientCtor: vi.fn(() => client) };
});

vi.mock("@langchain/langgraph-sdk", () => ({ Client: ClientCtor }));
vi.mock("../../src/config/env.js", () => ({
  env: { LANGGRAPH_URL: "http://langgraph:2024", LANGSMITH_API_KEY: "ls-key" },
}));

import {
  cancelRun,
  deleteThread,
  dispatchAgentRun,
  ensureThread,
  getThread,
  getThreadHistory,
  getThreadState,
  listRuns,
  searchThreads,
  streamThreadEvents,
  updateThreadMetadata,
} from "../../src/services/langgraph.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("langgraph service", () => {
  it("constructs the client lazily with env settings", async () => {
    mockClient.threads.get.mockResolvedValue({ thread_id: "t1" });
    await getThread("t1");
    expect(ClientCtor).toHaveBeenCalledWith({
      apiUrl: "http://langgraph:2024",
      apiKey: "ls-key",
    });
  });

  it("ensureThread creates with ifExists do_nothing", async () => {
    await ensureThread("t1", { source: "slack" });
    expect(mockClient.threads.create).toHaveBeenCalledWith({
      threadId: "t1",
      metadata: { source: "slack" },
      ifExists: "do_nothing",
    });
  });

  it("updateThreadMetadata patches metadata", async () => {
    await updateThreadMetadata("t1", { resolved: true });
    expect(mockClient.threads.update).toHaveBeenCalledWith("t1", {
      metadata: { resolved: true },
    });
  });

  it("dispatchAgentRun defaults assistant to agent and interrupts", async () => {
    mockClient.runs.create.mockResolvedValue({ run_id: "r1" });
    await dispatchAgentRun({
      threadId: "t1",
      source: "slack",
      input: { messages: [{ role: "user", content: "hi" }] },
      config: { configurable: { source: "slack" } },
    });
    expect(mockClient.runs.create).toHaveBeenCalledWith(
      "t1",
      "agent",
      expect.objectContaining({
        input: { messages: [{ role: "user", content: "hi" }] },
        config: { configurable: { source: "slack" } },
        metadata: { source: "slack" },
        multitaskStrategy: "interrupt",
      }),
    );
  });

  it("dispatchAgentRun merges metadata and includes agent version when set", async () => {
    process.env.LANGCHAIN_REVISION_ID = "rev-42";
    mockClient.runs.create.mockResolvedValue({ run_id: "r2" });
    await dispatchAgentRun({
      threadId: "t1",
      assistantId: "reviewer",
      source: "github",
      metadata: { pr: 7 },
      input: { messages: [] },
      config: { configurable: {} },
    });
    delete process.env.LANGCHAIN_REVISION_ID;

    expect(mockClient.runs.create).toHaveBeenCalledWith(
      "t1",
      "reviewer",
      expect.objectContaining({
        metadata: { pr: 7, source: "github", LANGSMITH_AGENT_VERSION: "rev-42" },
      }),
    );
  });

  it("cancelRun forwards to runs.cancel", async () => {
    await cancelRun("t1", "r1");
    expect(mockClient.runs.cancel).toHaveBeenCalledWith("t1", "r1");
  });

  it("listRuns forwards to runs.list", async () => {
    mockClient.runs.list.mockResolvedValue([{ run_id: "r1" }]);
    await listRuns("t1");
    expect(mockClient.runs.list).toHaveBeenCalledWith("t1");
  });

  it("dispatchAgentRun honors a custom multitaskStrategy", async () => {
    mockClient.runs.create.mockResolvedValue({ run_id: "r3" });
    await dispatchAgentRun({
      threadId: "t1",
      source: "dashboard",
      multitaskStrategy: "enqueue",
      input: { messages: [] },
      config: { configurable: {} },
    });
    expect(mockClient.runs.create).toHaveBeenCalledWith(
      "t1",
      "agent",
      expect.objectContaining({ multitaskStrategy: "enqueue" }),
    );
  });

  it("deleteThread forwards to threads.delete", async () => {
    await deleteThread("t1");
    expect(mockClient.threads.delete).toHaveBeenCalledWith("t1");
  });

  it("searchThreads passes metadata and pagination", async () => {
    await searchThreads({ github_login: "alice" }, { limit: 5, offset: 10 });
    expect(mockClient.threads.search).toHaveBeenCalledWith({
      metadata: { github_login: "alice" },
      limit: 5,
      offset: 10,
    });
  });

  it("getThreadState and getThreadHistory delegate", async () => {
    await getThreadState("t1");
    await getThreadHistory("t1");
    expect(mockClient.threads.getState).toHaveBeenCalledWith("t1");
    expect(mockClient.threads.getHistory).toHaveBeenCalledWith("t1");
  });

  it("streamThreadEvents yields newline-delimited JSON chunks", async () => {
    async function* fakeStream() {
      yield { event: "values", data: { messages: [] } };
      yield { event: "updates", data: {} };
    }
    mockClient.runs.stream.mockResolvedValue(fakeStream());

    const chunks: string[] = [];
    for await (const chunk of streamThreadEvents("t1", { messages: [] })) {
      chunks.push(chunk);
    }

    expect(mockClient.runs.stream).toHaveBeenCalledWith(
      "t1",
      "agent",
      expect.objectContaining({
        input: { messages: [] },
        streamMode: ["values", "updates", "messages"],
      }),
    );
    expect(chunks).toHaveLength(2);
    expect(chunks[0]!.endsWith("\n")).toBe(true);
    expect(JSON.parse(chunks[0]!)).toEqual({ event: "values", data: { messages: [] } });
  });
});
