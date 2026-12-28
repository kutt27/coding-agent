from __future__ import annotations

import json

from langchain.tools import ToolRuntime, tool

from agent.tools._context import runtime_thread_id
from agent.utils import langgraph_client as lg


@tool
async def schedule_thread_wakeup(delay_seconds: int, prompt: str, runtime: ToolRuntime) -> str:
    """Schedule a follow-up run on this thread after a delay."""
    try:
        thread_id = runtime_thread_id(runtime)
        client = lg.get_langgraph_client()
        run = await client.runs.create(
            thread_id,
            "agent",
            input={"messages": [{"role": "user", "content": prompt}]},
            after_seconds=delay_seconds,
            multitask_strategy="enqueue",
        )
        run_id = run.get("run_id") if isinstance(run, dict) else None
        return json.dumps({"scheduled": True, "delay_seconds": delay_seconds, "run_id": run_id})
    except Exception as exc:
        return json.dumps({"error": str(exc)})
