from __future__ import annotations

import importlib
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def test_langgraph_json_defines_all_graphs():
    data = json.loads((ROOT / "langgraph.json").read_text())
    assert set(data["graphs"]) == {"agent", "reviewer", "analyzer", "chat", "scheduler"}
    assert data["dependencies"] == ["."]
    assert "http" not in data


def test_langgraph_json_modules_resolve():
    data = json.loads((ROOT / "langgraph.json").read_text())
    for ref in data["graphs"].values():
        module_name, attr = ref.split(":")
        module = importlib.import_module(module_name)
        assert callable(getattr(module, attr))


@pytest.fixture(autouse=True)
def clear_model_cache():
    from agent.utils.model import clear_model_cache

    clear_model_cache()
    yield
    clear_model_cache()


@pytest.mark.parametrize(
    "module_name,attr,configurable",
    [
        ("agent.graphs.agent", "traced_agent", {"repo": {"fullName": "acme/widgets"}}),
        ("agent.graphs.reviewer", "traced_reviewer_agent", {"repo": {"fullName": "acme/widgets"}, "pr_number": 12}),
        ("agent.graphs.analyzer", "traced_analyzer", {"repo": {"fullName": "acme/widgets"}}),
        ("agent.graphs.chat", "traced_chat_agent", {"repo": {"fullName": "acme/widgets"}, "pr_number": 12}),
        ("agent.graphs.scheduler", "get_scheduler", {"repo": {"fullName": "acme/widgets"}}),
    ],
)
def test_graph_factories_build_without_credentials(module_name, attr, configurable, monkeypatch):
    for var in ("ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GOOGLE_API_KEY", "FIREWORKS_API_KEY"):
        monkeypatch.delenv(var, raising=False)

    module = importlib.import_module(module_name)
    factory = getattr(module, attr)
    graph = factory({"configurable": configurable})
    assert hasattr(graph, "invoke")
    assert hasattr(graph, "astream")
