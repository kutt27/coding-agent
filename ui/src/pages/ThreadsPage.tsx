import { useEffect, useState } from "react";
import type { ThreadSummary } from "@open-swe/shared";
import { ApiError, fetchThreads } from "../lib/api";

export function ThreadsPage() {
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchThreads()
      .then((data) => {
        if (active) {
          setThreads(data);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load threads");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <p>Loading threads…</p>;
  }
  if (error) {
    return <p role="alert">{error}</p>;
  }
  if (threads.length === 0) {
    return <p>No threads yet.</p>;
  }

  return (
    <section>
      <h2>Threads</h2>
      <ul className="thread-list">
        {threads.map((thread) => (
          <li key={thread.id}>
            <a href={`/threads/${thread.id}`}>
              <strong>{thread.title}</strong>
            </a>
            <span className="meta">
              {thread.repoFullName || thread.repo || "no repo"} · {thread.status} · {thread.source}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
