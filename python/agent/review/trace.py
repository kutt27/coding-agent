from __future__ import annotations

from typing import Any


def extract_trace_context(metadata: dict[str, Any] | None) -> dict[str, Any]:
    metadata = metadata or {}
    trace_url = metadata.get("trace_url")
    return {
        "thread_id": metadata.get("thread_id"),
        "run_id": metadata.get("run_id"),
        "trace_url": trace_url if isinstance(trace_url, str) else None,
        "pr_generation_trace_id": metadata.get("pr_generation_trace_id"),
    }
