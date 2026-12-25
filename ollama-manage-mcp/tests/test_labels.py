"""Every call can carry a label (title) saying what it is for: stored where the action has a
title, else only echoed back. Run from ollama-manage-mcp/:

    .venv\\Scripts\\python.exe -m unittest discover -s tests -v
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_orchestrator import Base  # noqa: E402


class TestLabels(Base):
    def test_title_is_a_label_on_actions_without_one(self):
        out = self.ok("submit", prompt="x", title="try the fake model")
        self.assertEqual(out["label"], "try the fake model")
        self.assertNotIn("warnings", out)
        st = self.ok("status", task_id=out["task_id"], title="is it done?")
        self.assertEqual(st["label"], "is it done?")
        self.assertNotIn("warnings", st)
        self.assertEqual(self.ok("help", title="what can it do")["label"], "what can it do")

    def test_title_still_names_plans_and_chunks(self):
        plan = self.ok("plan_create", title="P", goal="g")
        self.assertNotIn("label", plan)
        pid = plan["plan"]["id"] if "plan" in plan else plan["plan_id"]
        chunk = self.ok("chunk_add", plan_id=pid, title="turnAt: a junction's turn")
        self.assertNotIn("label", chunk)
        got = self.ok("plan_get", plan_id=pid, title="read the plan")
        self.assertEqual(got["label"], "read the plan")
        self.assertIn("turnAt: a junction's turn", [c["title"] for c in got["chunks"]])
        # (a label is never stored: the plan keeps its own title)
        self.assertEqual(got["plan"]["title"], "P")
