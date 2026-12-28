from __future__ import annotations

from agent.tools.github import read_repo_file, search_repo_code
from agent.tools.review import list_findings

list_review_findings = list_findings

CHAT_TOOLS = [read_repo_file, search_repo_code, list_review_findings]
