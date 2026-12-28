from __future__ import annotations

import json

from langchain.tools import ToolRuntime, tool

from agent.tools._context import runtime_thread_id
from agent.utils import langgraph_client as lg


@tool
async def enter_plan_mode(runtime: ToolRuntime) -> str:
    """Enter plan mode: propose a plan before making changes."""
    thread_id = runtime_thread_id(runtime)
    metadata = await lg.get_thread_metadata(thread_id)
    metadata["plan_mode"] = True
    metadata["plan_status"] = "draft"
    await lg.update_thread_metadata(thread_id, metadata)
    return json.dumps({"plan_mode": True, "plan_status": "draft"})


@tool
async def save_plan(plan: str, runtime: ToolRuntime) -> str:
    """Save the current plan and mark it as awaiting approval."""
    thread_id = runtime_thread_id(runtime)
    metadata = await lg.get_thread_metadata(thread_id)
    metadata["plan_mode"] = True
    metadata["plan"] = plan
    metadata["plan_status"] = "pending_approval"
    await lg.update_thread_metadata(thread_id, metadata)
    return json.dumps({"plan_status": "pending_approval", "plan_length": len(plan)})
