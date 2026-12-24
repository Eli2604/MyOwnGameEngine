"""Speed and token numbers (status, stats), the saving estimate, title and wait, and digest: the
local model reads files (read-only, allowed folders, never secrets). Uses the fake Ollama.
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import worker  # noqa: E402
from test_orchestrator import Base  # noqa: E402


class DigestBase(Base):
    def setUp(self):
        super().setUp()
        self.files = tempfile.TemporaryDirectory()
        self.root = Path(self.files.name)
        self._roots = os.environ.get("OLLAMA_MCP_READ_ROOTS")
        os.environ["OLLAMA_MCP_READ_ROOTS"] = str(self.root)
        orig = self.fake.chat

        def chat(model, messages, options, fmt=None):
            out = orig(model, messages, options, fmt)
            out["metrics"].update(eval_count=50, eval_duration_ms=2000.0,
                                  prompt_eval_count=400, prompt_eval_duration_ms=1000.0)
            return out
        self.fake.chat = chat
        import ollama_api
        ollama_api.chat = chat

    def tearDown(self):
        if self._roots is None:
            os.environ.pop("OLLAMA_MCP_READ_ROOTS", None)
        else:
            os.environ["OLLAMA_MCP_READ_ROOTS"] = self._roots
        self.files.cleanup()
        super().tearDown()


class TestSpeed(DigestBase):
    def test_status_reports_tokens_and_speed(self):
        tid = self.ok("submit", prompt="write f", title="f for the tests")["task_id"]
        worker.drain()
        st = self.ok("status", task_id=tid)
        self.assertEqual(st["title"], "f for the tests")
        self.assertEqual(st["last_metrics"]["tokens_generated"], 50)
        self.assertEqual(st["last_metrics"]["tokens_per_second"], 25.0)
        self.assertEqual(st["last_metrics"]["prompt_tokens_per_second"], 400.0)
        self.assertEqual(st["task_totals"]["tokens_generated"], 50)

    def test_stats_totals_and_saving(self):
        for _ in range(2):
            self.ok("submit", prompt="x", title="t")
        worker.drain()
        s = self.ok("stats")
        self.assertEqual(s["total"]["answers"], 2)
        self.assertEqual(s["total"]["tokens_generated"], 100)
        self.assertEqual(s["total"]["tokens_per_second"], 25.0)
        self.assertEqual(s["saved_estimate"]["output_tokens"], 100)
        self.assertEqual(s["by_kind"][0]["name"], "task")
        self.assertEqual(len(s["recent"]), 2)
        self.assertEqual(self.ok("stats", days=0)["total"]["answers"], 0)

    def test_title_accepted_on_every_action(self):
        out = self.ok("health", title="checking")
        self.assertNotIn("warnings", out)


class TestDigest(DigestBase):
    def test_reads_the_file_and_counts_what_it_saved(self):
        f = self.root / "log.txt"
        f.write_text("ok 1\nnot ok 2 - boom\n" + "x" * 4000, encoding="utf-8")
        out = self.ok("digest", question="what failed?", path=str(f), wait=0, title="log")
        self.assertEqual(out["kind"], "digest")
        self.assertEqual(out["read"][0]["chars"], len(f.read_text(encoding="utf-8")))
        worker.drain()
        prompt = self.fake.calls[-1]["messages"][-1]["content"]
        self.assertIn("2: not ok 2 - boom", prompt)  # numbered lines
        self.assertGreaterEqual(self.fake.calls[-1]["options"]["num_ctx"], 4096)
        s = self.ok("stats")
        self.assertGreater(s["saved_estimate"]["input_tokens_not_read"], 900)

    def test_lines_range(self):
        f = self.root / "a.js"
        f.write_text("\n".join(f"line{i}" for i in range(1, 11)), encoding="utf-8")
        out = self.ok("digest", question="q", path=str(f), lines="3-4", wait=0)
        self.assertEqual(out["read"][0]["chars"], len("line3\nline4"))

    def test_refuses_outside_roots_and_secrets(self):
        out = self.call("digest", question="q", path=str(Path(__file__)), wait=0)
        self.assertFalse(out["ok"])
        self.assertIn("outside", out["error"])
        env = self.root / ".env"
        env.write_text("KEY=1", encoding="utf-8")
        out = self.call("digest", question="q", path=str(env), wait=0)
        self.assertFalse(out["ok"])
        self.assertIn("secrets", out["error"])

    def test_too_much(self):
        os.environ["OLLAMA_MCP_READ_MAX_CHARS"] = "10"
        try:
            f = self.root / "big.txt"
            f.write_text("y" * 50, encoding="utf-8")
            out = self.call("digest", question="q", path=str(f), wait=0)
            self.assertFalse(out["ok"])
            self.assertIn("too much", out["error"])
        finally:
            os.environ.pop("OLLAMA_MCP_READ_MAX_CHARS")


if __name__ == "__main__":
    unittest.main()
