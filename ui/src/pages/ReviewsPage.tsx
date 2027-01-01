import { useEffect, useState } from "react";
import type { ReviewSummary } from "@open-swe/shared";
import { ApiError, fetchReviews } from "../lib/api";

export function ReviewsPage() {
  const [reviews, setReviews] = useState<ReviewSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchReviews()
      .then((data) => {
        if (active) {
          setReviews(data);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load reviews");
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
    return <p>Loading reviews…</p>;
  }
  if (error) {
    return <p role="alert">{error}</p>;
  }
  if (reviews.length === 0) {
    return <p>No reviews yet.</p>;
  }

  return (
    <section>
      <h2>Reviews</h2>
      <ul className="review-list">
        {reviews.map((review) => (
          <li key={`${review.owner}/${review.repo}#${review.number}`}>
            <a href={`/reviews/${review.owner}/${review.repo}/${review.number}`}>
              <strong>
                {review.owner}/{review.repo}#{review.number}
              </strong>{" "}
              {review.title}
            </a>
            <span className="meta">
              {review.state} · {review.status} · {review.findingsCount} findings
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
