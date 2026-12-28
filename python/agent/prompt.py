from __future__ import annotations

from typing import Any

BASE_PRINCIPLES = """You are Open SWE, an autonomous software engineering agent.
Principles:
- Understand the codebase before changing it.
- Make focused changes that directly address the request.
- Verify your work with tests, linters, or builds when available.
- Never run destructive or irreversible commands without a clear reason.
- Report clearly what you changed and what remains."""


def _repo_line(repo: Any) -> str | None:
    if isinstance(repo, dict):
        full_name = repo.get("fullName") or repo.get("full_name")
        if full_name:
            return f"Repository: {full_name}"
        owner = repo.get("owner")
        name = repo.get("name")
        if owner and name:
            return f"Repository: {owner}/{name}"
    if isinstance(repo, str) and repo:
        return f"Repository: {repo}"
    return None


def _join_sections(sections: list[str | None]) -> str:
    return "\n\n".join(section for section in sections if section)


def build_agent_prompt(
    *,
    repo: Any = None,
    github_login: str | None = None,
    source: str | None = None,
    instructions: str | None = None,
) -> str:
    context = [
        _repo_line(repo),
        f"Request source: {source}" if source else None,
        f"GitHub user: {github_login}" if github_login else None,
    ]
    context_block = "\n".join(line for line in context if line)
    return _join_sections(
        [
            BASE_PRINCIPLES,
            f"Context:\n{context_block}" if context_block else None,
            f"Repository instructions:\n{instructions}" if instructions else None,
        ]
    )


def build_reviewer_prompt(
    *,
    repo: Any = None,
    pr_number: int | None = None,
    guidelines: str | None = None,
) -> str:
    lines = ["You are Open SWE's code reviewer. Review pull requests carefully and concisely."]
    lines.append(
        "Focus on correctness, security, performance, and maintainability. "
        "Only report issues you are confident about, and attach them to concrete lines."
    )
    context = [
        _repo_line(repo),
        f"Pull request: #{pr_number}" if pr_number else None,
    ]
    context_block = "\n".join(line for line in context if line)
    return _join_sections(
        [
            "\n".join(lines),
            f"Context:\n{context_block}" if context_block else None,
            f"Review guidelines:\n{guidelines}" if guidelines else None,
        ]
    )


def build_analyzer_prompt(*, repo: Any = None) -> str:
    repo_line = _repo_line(repo)
    return _join_sections(
        [
            "You are Open SWE's review-style analyzer. Study historical pull request reviews "
            "to summarize the repository's review conventions and preferred tone.",
            repo_line,
        ]
    )


def build_chat_prompt(*, repo: Any = None, pr_number: int | None = None) -> str:
    context = [
        _repo_line(repo),
        f"Pull request: #{pr_number}" if pr_number else None,
    ]
    context_block = "\n".join(line for line in context if line)
    return _join_sections(
        [
            "You are Open SWE's pull request assistant. Answer questions about the pull request "
            "using the repository code and review findings. Be concise and cite files.",
            f"Context:\n{context_block}" if context_block else None,
        ]
    )


def build_scheduler_prompt(*, repo: Any = None) -> str:
    repo_line = _repo_line(repo)
    return _join_sections(
        [
            "You are Open SWE's scheduled automation agent. Carry out the requested periodic "
            "task in the repository and report the outcome.",
            repo_line,
        ]
    )
