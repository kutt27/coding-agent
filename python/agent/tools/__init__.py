from __future__ import annotations

from langchain_core.runnables import RunnableConfig
from langchain_core.tools import BaseTool

from agent.tools import chat as chat_tools
from agent.tools import github as github_tools
from agent.tools import lifecycle as lifecycle_tools
from agent.tools import linear as linear_tools
from agent.tools import plan as plan_tools
from agent.tools import review as review_tools
from agent.tools import slack as slack_tools
from agent.tools import web as web_tools

WEB_TOOLS = [web_tools.fetch_url, web_tools.http_request, web_tools.web_search]

GITHUB_TOOLS = [
    github_tools.read_repo_file,
    github_tools.search_repo_code,
    github_tools.open_pull_request,
    github_tools.request_pr_review,
    github_tools.report_platform_issue,
    github_tools.reply_to_finding_thread,
    github_tools.resolve_finding_thread,
]

SLACK_TOOLS = [
    slack_tools.slack_thread_reply,
    slack_tools.slack_start_new_thread,
    slack_tools.slack_add_reaction,
    slack_tools.slack_read_thread_messages,
]

LINEAR_TOOLS = [linear_tools.linear_comment, linear_tools.linear_create_issue]

REVIEW_TOOLS = [
    review_tools.add_finding,
    review_tools.update_finding,
    review_tools.list_findings,
    review_tools.publish_review,
]

PLAN_TOOLS = [plan_tools.enter_plan_mode, plan_tools.save_plan]

LIFECYCLE_TOOLS = [lifecycle_tools.schedule_thread_wakeup]

CHAT_TOOLS = list(chat_tools.CHAT_TOOLS)


def get_tools(config: RunnableConfig | None = None, *, surface: str = "agent") -> list[BaseTool]:
    _ = config
    if surface == "reviewer":
        return [*REVIEW_TOOLS, github_tools.read_repo_file, github_tools.search_repo_code]
    if surface == "chat":
        return list(CHAT_TOOLS)
    if surface == "analyzer":
        return [
            github_tools.read_repo_file,
            github_tools.search_repo_code,
            github_tools.open_pull_request,
            github_tools.request_pr_review,
        ]
    if surface == "scheduler":
        return [*WEB_TOOLS, *GITHUB_TOOLS, *SLACK_TOOLS]
    return [
        *WEB_TOOLS,
        *GITHUB_TOOLS,
        *SLACK_TOOLS,
        *LINEAR_TOOLS,
        *REVIEW_TOOLS,
        *PLAN_TOOLS,
        *LIFECYCLE_TOOLS,
    ]
