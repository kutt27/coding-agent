from __future__ import annotations

import json
import os

import httpx
from langchain_core.tools import tool
from markdownify import markdownify as html_to_markdown

from agent.utils.url_safety import validate_url

MAX_BODY_CHARS = 20_000


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=30.0, follow_redirects=True)


def _error(exc: Exception) -> str:
    return json.dumps({"error": str(exc)})


@tool
async def http_request(
    method: str,
    url: str,
    headers: dict[str, str] | None = None,
    body: str | None = None,
) -> str:
    """Make an HTTP request and return the status code, headers, and truncated body."""
    try:
        validate_url(url)
        async with _client() as client:
            response = await client.request(
                method.upper(),
                url,
                headers=headers,
                content=body.encode("utf-8") if body else None,
            )
        return json.dumps(
            {
                "status": response.status_code,
                "headers": dict(response.headers),
                "body": response.text[:MAX_BODY_CHARS],
            }
        )
    except Exception as exc:
        return _error(exc)


@tool
async def fetch_url(url: str) -> str:
    """Fetch a web page and return its contents as markdown."""
    try:
        validate_url(url)
        async with _client() as client:
            response = await client.get(url)
        response.raise_for_status()
        content_type = response.headers.get("content-type", "")
        if "html" in content_type:
            text = html_to_markdown(response.text, heading_style="ATX")
        else:
            text = response.text
        return text[:MAX_BODY_CHARS]
    except Exception as exc:
        return _error(exc)


@tool
def web_search(query: str, num_results: int = 5) -> str:
    """Search the web for current information and return titles, URLs, and snippets."""
    api_key = os.environ.get("EXA_API_KEY")
    if not api_key:
        return _error(RuntimeError("EXA_API_KEY is not configured"))
    try:
        from exa_py import Exa

        exa = Exa(api_key)
        response = exa.search(query, num_results=num_results, contents={"text": True})
        items = [
            {
                "title": getattr(result, "title", None) or "",
                "url": getattr(result, "url", None) or "",
                "snippet": (getattr(result, "text", None) or "")[:500],
            }
            for result in response.results
        ]
        return json.dumps({"query": query, "results": items})
    except Exception as exc:
        return _error(exc)
