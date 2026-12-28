from __future__ import annotations

import base64
import json
import os
import time

import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("utf-8")


def create_github_app_jwt(
    app_id: str | None = None,
    private_key: str | None = None,
    *,
    now: float | None = None,
) -> str:
    app_id = app_id or os.environ.get("GITHUB_APP_ID", "")
    raw_key = private_key if private_key is not None else os.environ.get("GITHUB_APP_PRIVATE_KEY", "")
    raw_key = raw_key.replace("\\n", "\n")
    if not app_id or not raw_key:
        raise ValueError("GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY are required")

    timestamp = int(now if now is not None else time.time())
    header = {"alg": "RS256", "typ": "JWT"}
    payload = {"iat": timestamp - 60, "exp": timestamp + 600, "iss": app_id}

    signing_input = f"{_b64url(json.dumps(header).encode())}.{_b64url(json.dumps(payload).encode())}"
    key = serialization.load_pem_private_key(raw_key.encode(), password=None)
    signature = key.sign(signing_input.encode(), padding.PKCS1v15(), hashes.SHA256())
    return f"{signing_input}.{_b64url(signature)}"


async def get_installation_token(
    installation_id: str | None = None,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> str:
    installation_id = installation_id or os.environ.get("GITHUB_APP_INSTALLATION_ID", "")
    if not installation_id:
        raise ValueError("GITHUB_APP_INSTALLATION_ID is required")

    token = create_github_app_jwt()
    async with httpx.AsyncClient(timeout=30.0, transport=transport) as client:
        response = await client.post(
            f"https://api.github.com/app/installations/{installation_id}/access_tokens",
            headers={
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
            },
        )
    if response.status_code != 201:
        raise RuntimeError(f"Failed to create GitHub installation token: {response.status_code}")
    return str(response.json()["token"])
