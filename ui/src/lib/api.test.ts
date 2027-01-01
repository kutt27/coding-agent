import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  fetchMe,
  parseSseFrame,
  streamThreadEvents,
  updateProfile,
  type StreamEvent,
} from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseSseFrame", () => {
  it("parses JSON data frames", () => {
    expect(parseSseFrame('data: {"event":"values","data":{"messages":[]}}')).toEqual({
      event: undefined,
      data: { event: "values", data: { messages: [] } },
    });
  });

  it("parses named events", () => {
    expect(parseSseFrame('event: error\ndata: {"error":"boom"}')).toEqual({
      event: "error",
      data: { error: "boom" },
    });
  });

  it("keeps non-JSON data as raw text", () => {
    expect(parseSseFrame("data: plain text")).toEqual({ event: undefined, data: "plain text" });
  });

  it("returns null for empty frames", () => {
    expect(parseSseFrame("")).toBeNull();
    expect(parseSseFrame("   \n  ")).toBeNull();
  });
});

describe("request error handling", () => {
  it("throws ApiError with server message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "Not authenticated" }), { status: 401 }),
      ),
    );
    await expect(fetchMe()).rejects.toMatchObject({
      status: 401,
      message: "Not authenticated",
    });
    await expect(fetchMe()).rejects.toBeInstanceOf(ApiError);
  });

  it("sends profile updates as PUT JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ login: "alice", createPrs: true }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await updateProfile({ createPrs: true });
    expect(result.createPrs).toBe(true);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/dashboard/api/profile");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ createPrs: true });
  });
});

describe("streamThreadEvents", () => {
  it("parses chunked SSE frames across reads", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"event":"values","part":1}\n'));
        controller.enqueue(
          encoder.encode('\ndata: {"event":"updates","part":2}\n\nevent: error\ndata: {"error":"x"}\n\n'),
        );
        controller.close();
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const events: StreamEvent[] = [];
    await streamThreadEvents("t1", { input: {} }, (event) => events.push(event));

    expect(fetchMock.mock.calls[0]![0]).toBe("/dashboard/api/threads/t1/stream/events");
    expect(fetchMock.mock.calls[0]![1].method).toBe("POST");
    expect(events).toHaveLength(3);
    expect(events[0]!.data).toEqual({ event: "values", part: 1 });
    expect(events[1]!.data).toEqual({ event: "updates", part: 2 });
    expect(events[2]).toEqual({ event: "error", data: { error: "x" } });
  });

  it("throws ApiError when the stream request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("nope", { status: 502 })));
    await expect(streamThreadEvents("t1", {}, () => {})).rejects.toMatchObject({ status: 502 });
  });
});
