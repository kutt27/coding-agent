import { useEffect, useState } from "react";
import type { ReviewDetail } from "@open-swe/shared";
import { ApiError, fetchReviewDetail } from "../lib/api";

interface ReviewDetailProps {
  owner: string;
  repo: string;
  number: number;
}

export function ReviewDetailPage({ owner, repo, number }: ReviewDetailProps) {
  const [review, setReview] = useState<ReviewDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchReviewDetail(owner, repo, number)
      .then((data) => {
        if (active) {
          setReview(data);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load review");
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
  }, [owner, repo, number]);

  if (loading) {
    return <p>Loading review…</p>;
  }
  if (error || !review) {
    return <p role="alert">{error ?? "Review not found"}</p>;
  }

  return (
    <section>
      <h2>
        {owner}/{repo}#{number}: {review.title}
      </h2>
      <p className="meta">
        {review.state} · {review.status} · {review.findingsCount} findings
      </p>
      {review.summary ? <p>{review.summary}</p> : null}

      {review.findings.length === 0 ? (
        <p>No findings.</p>
      ) : (
        <ul className="finding-list">
          {review.findings.map((finding) => (
            <li key={finding.id}>
              <span className={`severity severity-${finding.severity}`}>{finding.severity}</span>{" "}
              <strong>{finding.title}</strong>
              <span className="meta">
                {finding.file}
                {finding.startLine ? `:${finding.startLine}` : ""} · {finding.status}
              </span>
              <p>{finding.description}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
