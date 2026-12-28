from __future__ import annotations

import json
import os
from typing import Any

import httpx
from langchain_core.tools import tool

LINEAR_API = "https://api.linear.app/graphql"


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=30.0)


async def _linear_graphql(query: str, variables: dict[str, Any]) -> dict[str, Any]:
    api_key = os.environ.get("LINEAR_API_KEY")
    if not api_key:
        raise RuntimeError("LINEAR_API_KEY is not configured")
    async with _client() as client:
        response = await client.post(
            LINEAR_API,
            headers={"Authorization": api_key, "Content-Type": "application/json"},
            json={"query": query, "variables": variables},
        )
    data = response.json()
    if data.get("errors"):
        raise RuntimeError(f"Linear API error: {data['errors']}")
    return data["data"]


def _error(exc: Exception) -> str:
    return json.dumps({"error": str(exc)})


@tool
async def linear_comment(issue_id: str, body: str) -> str:
    """Post a comment on a Linear issue."""
    try:
        query = (
            "mutation CommentCreate($input: CommentCreateInput!) {"
            " commentCreate(input: $input) { success comment { id } } }"
        )
        data = await _linear_graphql(query, {"input": {"issueId": issue_id, "body": body}})
        result = data["commentCreate"]
        return json.dumps(
            {
                "ok": bool(result.get("success")),
                "comment_id": (result.get("comment") or {}).get("id"),
            }
        )
    except Exception as exc:
        return _error(exc)


@tool
async def linear_create_issue(team_id: str, title: str, description: str = "") -> str:
    """Create a Linear issue in the given team."""
    try:
        query = (
            "mutation IssueCreate($input: IssueCreateInput!) {"
            " issueCreate(input: $input) { success issue { id identifier url } } }"
        )
        data = await _linear_graphql(
            query,
            {"input": {"teamId": team_id, "title": title, "description": description}},
        )
        result = data["issueCreate"]
        issue = result.get("issue") or {}
        return json.dumps(
            {
                "ok": bool(result.get("success")),
                "id": issue.get("id"),
                "identifier": issue.get("identifier"),
                "url": issue.get("url"),
            }
        )
    except Exception as exc:
        return _error(exc)
