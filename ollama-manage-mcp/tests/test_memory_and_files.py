"""The memory guard (a model that doesn't fit is swapped for a smaller fallback), unload, and the
answer's FILE code blocks returned by status. Uses the fake Ollama of test_orchestrator.
"""
from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import memory  # noqa: E402
import ollama_api  # noqa: E402
import worker  # noqa: E402
from test_orchestrator import Base  # noqa: E402

GB = 1024 ** 3


class MemoryBase(Base):
    def setUp(self):
        super().setUp()
        self.free = 8 * GB
        self.installed = {"big:30b": 18 * GB, "qwen2.5-coder:3b": 2 * GB,
                          "qwen2.5-coder:1.5b": 1 * GB}
        self.loaded = {}
        self.posts = []
        self._mem = (memory.free_bytes, ollama_api.get, getattr(ollama_api, "post"))
        memory.free_bytes = lambda: self.free
        fake_get = self.fake.get

        def get(path):
            if path == "/api/tags":
                return {"models": [{"name": n, "size": s} for n, s in self.installed.items()]}
            if path == "/api/ps":
                return {"models": [{"name": n, "size": s} for n, s in self.loaded.items()]}
            return fake_get(path)
        ollama_api.get = get
        ollama_api.post = lambda path, payload, timeout=60: self.posts.append((path, payload)) or {}
        self._env = {k: os.environ.get(k) for k in ("OLLAMA_MEMORY_GUARD", "OLLAMA_FALLBACK_MODELS")}
        os.environ.pop("OLLAMA_MEMORY_GUARD", None)
        os.environ.pop("OLLAMA_FALLBACK_MODELS", None)

    def tearDown(self):
        memory.free_bytes, ollama_api.get, ollama_api.post = self._mem
        for k, v in self._env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        super().tearDown()


class TestMemoryGuard(MemoryBase):
    def test_fits_or_falls_back(self):
        self.assertEqual(memory.fit_model("qwen2.5-coder:3b"), ("qwen2.5-coder:3b", None))
        model, note = memory.fit_model("big:30b")
        self.assertEqual(model, "qwen2.5-coder:3b")
        self.assertIn("memory guard", note)
        self.free = int(2.5 * GB)  # the 3b needs 2*1.15+1 = 3.3 GB: the 1.5b (2.15 GB) fits
        self.assertEqual(memory.fit_model("big:30b")[0], "qwen2.5-coder:1.5b")
        self.free = int(0.5 * GB)  # nothing fits: the smallest fallback, said so
        model, note = memory.fit_model("big:30b")
        self.assertEqual(model, "qwen2.5-coder:1.5b")
        self.assertIn("no fallback fits", note)

    def test_loaded_or_unknown_models_are_kept(self):
        self.loaded = {"big:30b": 18 * GB}
        self.assertEqual(memory.fit_model("big:30b"), ("big:30b", None))
        self.loaded = {}
        self.assertEqual(memory.fit_model("not-installed:7b"), ("not-installed:7b", None))
        os.environ["OLLAMA_MEMORY_GUARD"] = "0"
        self.assertEqual(memory.fit_model("big:30b"), ("big:30b", None))

    def test_chunk_runs_on_the_fallback_and_says_so(self):
        made = self.ok("plan_create", title="P", goal="G", model="big:30b", chunks=[{"title": "a"}])
        (a,) = made["chunk_ids"]
        task = self.ok("chunk_run", chunk_id=a)["task_id"]
        worker.drain()
        self.assertEqual(self.fake.calls[-1]["model"], "qwen2.5-coder:3b")
        self.assertEqual(self.ok("status", task_id=task)["model"], "qwen2.5-coder:3b")
        chunk = self.ok("plan_get", plan_id=made["plan_id"])["chunks"][0]
        self.assertIn("memory guard", chunk["notes"])

    def test_memory_and_unload_actions(self):
        self.loaded = {"big:30b": 18 * GB}
        rep = self.ok("memory")
        self.assertEqual(rep["free_gb"], 8.0)
        self.assertIn("big:30b", rep["loaded"])
        self.assertIn("memory", self.ok("health"))
        out = self.ok("unload")
        self.assertEqual(out["unloaded"], ["big:30b"])
        self.assertEqual(self.posts[-1], ("/api/generate", {"model": "big:30b", "keep_alive": 0}))
        self.ok("unload", model="qwen2.5-coder:3b")
        self.assertEqual(self.posts[-1][1]["model"], "qwen2.5-coder:3b")


class TestFiles(Base):
    def test_status_returns_file_blocks(self):
        self.fake.answers = [
            "Here you go.\n\nFILE: src/a.js\n```js\nexport const a = 1;\n```\n\n"
            "**FILE: `test/a.test.js`**\n```javascript\nimport test from 'node:test';\n```\n"
            "```js\n// no file named\n```\nSUMMARY: two files"]
        task = self.ok("submit", prompt="x")["task_id"]
        worker.drain()
        files = self.ok("status", task_id=task)["files"]
        self.assertEqual([f["path"] for f in files], ["src/a.js", "test/a.test.js"])
        self.assertEqual(files[0]["code"], "export const a = 1;")

    def test_no_answer_no_files(self):
        task = self.ok("submit", prompt="x")["task_id"]
        self.assertEqual(self.ok("status", task_id=task)["files"], [])


if __name__ == "__main__":
    unittest.main()
