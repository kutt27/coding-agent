from __future__ import annotations


def github_proxy_env(github_token: str | None, *, provider: str = "local") -> dict[str, str]:
    """Build environment variables that expose GitHub credentials inside a sandbox.

    LangSmith sandboxes route GitHub CLI traffic through a token-injecting proxy, so
    the sandbox only sees a dummy `GH_TOKEN` while the real token stays outside.
    """
    if not github_token:
        return {}
    if provider == "langsmith":
        return {
            "GH_TOKEN": "dummy",
            "GITHUB_TOKEN": "dummy",
            "OPEN_SWE_GITHUB_PROXY_TOKEN": github_token,
        }
    return {
        "GH_TOKEN": github_token,
        "GITHUB_TOKEN": github_token,
    }
