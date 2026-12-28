from __future__ import annotations

import os
import time
from typing import Any

import httpx


async def refresh_github_token_if_needed(
    configurable: dict[str, Any],
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> str | None:
    refresh_token = configurable.get("github_refresh_token")
    if not refresh_token:
        return None

    current = configurable.get("github_token")
    expires_at = configurable.get("github_token_expires_at")
    if current and isinstance(expires_at, (int, float)) and expires_at > time.time():
        return str(current)

    client_id = os.environ.get("GITHUB_APP_CLIENT_ID")
    client_secret = os.environ.get("GITHUB_APP_CLIENT_SECRET")
    if not client_id or not client_secret:
        return None

    async with httpx.AsyncClient(timeout=30.0, transport=transport) as client:
        response = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            json={
                "client_id": client_id,
                "client_secret": client_secret,
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
            },
        )
    data = response.json()
    access_token = data.get("access_token")
    if not access_token:
        return None

    configurable["github_token"] = access_token
    if data.get("refresh_token"):
        configurable["github_refresh_token"] = data["refresh_token"]
    if data.get("expires_in"):
        configurable["github_token_expires_at"] = time.time() + float(data["expires_in"])
    return str(access_token)
