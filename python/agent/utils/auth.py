from __future__ import annotations

import os
from typing import Any

from agent.utils.github_app import get_installation_token


async def resolve_github_token(configurable: dict[str, Any] | None = None) -> str:
    configurable = configurable or {}
    for key in ("github_token", "github_oauth_token"):
        value = configurable.get(key)
        if value:
            return str(value)

    env_token = os.environ.get("GITHUB_TOKEN")
    if env_token:
        return env_token

    if (
        os.environ.get("GITHUB_APP_ID")
        and os.environ.get("GITHUB_APP_PRIVATE_KEY")
        and os.environ.get("GITHUB_APP_INSTALLATION_ID")
    ):
        return await get_installation_token()

    raise RuntimeError(
        "No GitHub token available. Set GITHUB_TOKEN or configure GitHub App credentials."
    )
