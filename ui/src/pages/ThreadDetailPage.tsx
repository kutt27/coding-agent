import { useCallback, useEffect, useRef, useState } from "react";
import type { ThreadSummary } from "@open-swe/shared";
import {
  ApiError,
  fetchThread,
  resolveThread,
  sendThreadMessage,
  streamThreadEvents,
  type StreamEvent,
} from "../lib/api";

interface ThreadDetailProps {
  threadId: string;
}

export function ThreadDetailPage({ threadId }: ThreadDetailProps) {
  const [thread, setThread] = useState<(ThreadSummary & { state: unknown }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(() => {
    fetchThread(threadId)
      .then(setThread)
      .catch((err: unknown) =>
        setError(err instanceof ApiError ? err.message : "Failed to load thread"),
      );
  }, [threadId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function onSend(event: React.FormEvent) {
    event.preventDefault();
    if (!message.trim()) {
      return;
    }
    setError(null);
    try {
      await sendThreadMessage(threadId, message.trim());
      setMessage("");
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to send message");
    }
  }

  async function onResolve() {
    try {
      await resolveThread(threadId);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to resolve thread");
    }
  }

  async function onToggleStream() {
    if (streaming) {
      abortRef.current?.abort();
      setStreaming(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);
    try {
      await streamThreadEvents(threadId, {}, (streamEvent) => {
        setEvents((current) => [...current.slice(-49), streamEvent]);
      }, controller.signal);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError(err instanceof Error ? err.message : "Stream failed");
      }
    } finally {
      setStreaming(false);
    }
  }

  if (error && !thread) {
    return <p role="alert">{error}</p>;
  }
  if (!thread) {
    return <p>Loading thread…</p>;
  }

  return (
    <section>
      <h2>{thread.title}</h2>
      <p className="meta">
        {thread.repoFullName || thread.repo} · {thread.status} · {thread.branch || "no branch"}
      </p>
      {error ? <p role="alert">{error}</p> : null}

      <div className="actions">
        <button type="button" onClick={onResolve}>
          {thread.resolved ? "Unresolve" : "Resolve"}
        </button>
        <button type="button" onClick={onToggleStream}>
          {streaming ? "Stop stream" : "Watch stream"}
        </button>
      </div>

      <form onSubmit={onSend} className="message-form">
        <textarea
          placeholder="Send a follow-up message…"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          rows={3}
        />
        <button type="submit">Send</button>
      </form>

      {events.length > 0 ? (
        <div className="stream">
          <h3>Stream events</h3>
          <ul>
            {events.map((streamEvent, index) => (
              <li key={index}>
                <code>{streamEvent.event ?? "message"}</code>{" "}
                {typeof streamEvent.data === "string"
                  ? streamEvent.data
                  : JSON.stringify(streamEvent.data)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
