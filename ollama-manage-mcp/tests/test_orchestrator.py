"""Stdlib unittest suite with a fake Ollama. Run from ollama-manage-mcp/:

    .venv\\Scripts\\python.exe -m unittest discover -s tests -v
"""
from __future__ import annotations

import asyncio
import json
import os
import queue
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import ollama_api  # noqa: E402
import server  # noqa: E402
import worker  # noqa: E402
from db import db_path  # noqa: E402


class FakeOllama:
    """Replaces ollama_api.chat/get. `answers` is a list of str or callables(messages)->str."""

    def __init__(self):
        self.calls: list[dict] = []
        self.answers: list = []

    def chat(self, model, messages, options, fmt=None):
        self.calls.append({"model": model, "messages": messages, "options": options, "fmt": fmt})
        answer = self.answers.pop(0) if self.answers else "ok\nSUMMARY: did it"
        if isinstance(answer, Exception):
            raise answer
        if callable(answer):
            answer = answer(messages)
        return {"content": answer, "metrics": {"eval_count": 12, "prompt_eval_count": 34,
                                               "total_duration_ms": 56.7,
                                               "eval_duration_ms": 8.9}}

    def get(self, path):
        if path == "/api/version":
            return {"version": "0.0-test"}
        return {"models": [{"name": "fake:1b", "size": 1, "modified_at": "x"}]}


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self._old_env = os.environ.get("OLLAMA_MCP_DATA_DIR")
        os.environ["OLLAMA_MCP_DATA_DIR"] = self.tmp.name
        worker.autostart = False
        worker.jobs = queue.Queue()
        self.fake = FakeOllama()
        self._orig = (ollama_api.chat, ollama_api.get)
        ollama_api.chat, ollama_api.get = self.fake.chat, self.fake.get

    def tearDown(self):
        ollama_api.chat, ollama_api.get = self._orig
        if self._old_env is None:
            os.environ.pop("OLLAMA_MCP_DATA_DIR", None)
        else:
            os.environ["OLLAMA_MCP_DATA_DIR"] = self._old_env
        self.tmp.cleanup()

    def call(self, action, **kw):
        out = server.ollama_manage(action, **kw)
        json.dumps(out)  # every result must be JSON-serializable
        return out

    def ok(self, action, **kw):
        out = self.call(action, **kw)
        self.assertTrue(out.get("ok"), out)
        return out


class TestTasks(Base):
    def test_health_and_models(self):
        out = self.ok("health")
        self.assertEqual(out["installed_models"], ["fake:1b"])
        self.assertEqual(out["database"], str(db_path()))
        self.assertEqual(self.ok("models")["models"][0]["name"], "fake:1b")

    def test_submit_status_history_with_options_and_metrics(self):
        out = self.ok("submit", prompt="hello", model="fake:1b", num_predict=99,
                      temperature=0.7, num_ctx=4096)
        self.assertEqual(out["options"], {"num_predict": 99, "temperature": 0.7, "num_ctx": 4096})
        self.assertEqual(self.ok("status", task_id=out["task_id"])["status"], "queued")
        self.assertEqual(worker.drain(), 1)
        call = self.fake.calls[0]
        self.assertEqual(call["model"], "fake:1b")
        self.assertEqual(call["options"]["num_predict"], 99)
        self.assertEqual([m["role"] for m in call["messages"]], ["system", "user"])
        st = self.ok("status", task_id=out["task_id"])
        self.assertEqual(st["status"], "completed")
        self.assertEqual(st["last_metrics"]["eval_count"], 12)
        hist = self.ok("history", task_id=out["task_id"])["turns"]
        self.assertEqual(hist[-1]["metrics"]["total_duration_ms"], 56.7)

    def test_feedback_requeues_and_keeps_history(self):
        tid = self.ok("submit", prompt="v1")["task_id"]
        self.assertFalse(self.call("feedback", task_id=tid, feedback="x")["ok"])  # still queued
        worker.drain()
        self.ok("feedback", task_id=tid, feedback="shorter please", temperature=0.1)
        worker.drain()
        roles = [m["role"] for m in self.fake.calls[1]["messages"]]
        self.assertEqual(roles, ["system", "user", "assistant", "user"])
        self.assertEqual(self.fake.calls[1]["options"]["temperature"], 0.1)

    def test_validation_errors(self):
        out = self.call("nope")
        self.assertFalse(out["ok"])
        self.assertIn("plan_create", out["allowed_actions"])
        out = self.call("submit")
        self.assertIn("prompt", out["error"])
        self.assertEqual(out["required"], ["prompt"])
        self.assertIn("between", self.call("submit", prompt="x", temperature=5)["error"])
        self.assertIn("unknown task_id", self.call("status", task_id="nope")["error"])
        out = self.ok("submit", prompt="x", plan_id=3)
        self.assertIn("ignored field(s) for submit: plan_id", out["warnings"][0])
        self.assertIn("chunk_review", self.ok("help")["actions"])

    def test_ollama_error_marks_task_error(self):
        self.fake.answers = [ConnectionError("down")]
        tid = self.ok("submit", prompt="x")["task_id"]
        worker.drain()
        st = self.ok("status", task_id=tid)
        self.assertEqual(st["status"], "error")
        self.assertIn("down", st["error"])

    def test_cancel_queued_and_running(self):
        tid = self.ok("submit", prompt="x")["task_id"]
        self.assertEqual(self.ok("cancel", task_id=tid)["status"], "cancelled")
        worker.drain()
        self.assertEqual(self.fake.calls, [])  # never sent to the model
        self.assertFalse(self.call("cancel", task_id=tid)["ok"])

        tid2 = self.ok("submit", prompt="y")["task_id"]

        def cancel_while_running(messages):
            out = self.ok("cancel", task_id=tid2)
            self.assertTrue(out["cancel_requested"])
            return "late answer"
        self.fake.answers = [cancel_while_running]
        worker.drain()
        st = self.ok("status", task_id=tid2)
        self.assertEqual(st["status"], "cancelled")
        self.assertIsNone(st["last_response"])
        roles = [t["role"] for t in self.ok("history", task_id=tid2)["turns"]]
        self.assertNotIn("assistant", roles)


class TestMigration(Base):
    def test_v0_database_is_migrated_and_recovered(self):
        path = Path(self.tmp.name) / "orchestrator.sqlite3"
        conn = sqlite3.connect(path)
        conn.executescript("""
            CREATE TABLE tasks (task_id TEXT PRIMARY KEY, model TEXT NOT NULL, status TEXT NOT NULL,
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL, error TEXT, last_response TEXT);
            CREATE TABLE turns (turn_id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL,
                role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL,
                FOREIGN KEY(task_id) REFERENCES tasks(task_id));
            INSERT INTO tasks VALUES('old-done','m','completed','t','t',NULL,'old answer');
            INSERT INTO tasks VALUES('old-running','m','running','t','t',NULL,NULL);
            INSERT INTO turns(task_id, role, content, created_at) VALUES('old-done','user','q','t');
            INSERT INTO turns(task_id, role, content, created_at)
                VALUES('old-done','assistant','old answer','t');
            INSERT INTO turns(task_id, role, content, created_at) VALUES('old-running','user','q2','t');
        """)
        conn.commit()
        conn.close()

        st = self.ok("status", task_id="old-done")
        self.assertEqual((st["status"], st["last_response"], st["kind"]),
                         ("completed", "old answer", "task"))
        self.assertEqual(len(self.ok("history", task_id="old-done")["turns"]), 2)
        conn = sqlite3.connect(path)
        self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 3)
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        conn.close()
        self.assertTrue({"plans", "chunks", "reviews"} <= tables)

        worker.recover()  # what start() does after a restart
        self.assertEqual(self.ok("status", task_id="old-running")["status"], "queued")
        worker.drain()
        self.assertEqual(self.ok("status", task_id="old-running")["status"], "completed")
        self.assertEqual(self.fake.calls[0]["options"]["num_predict"],
                         ollama_api.DEFAULT_NUM_PREDICT)  # old tasks get default options


class TestPlans(Base):
    def make_plan(self, **kw):
        chunks = [
            {"title": "Schema", "instructions": "Design the schema", "acceptance": "3 tables"},
            {"title": "API", "instructions": "Write the API", "depends_on": [1]},
            {"title": "Docs", "instructions": "Document it", "depends_on": ["Schema", 2],
             "assignee": "claude"},
        ]
        out = self.ok("plan_create", title="Demo", goal="Build a thing", context="Python 3.13",
                      chunks=chunks, **kw)
        return out["plan_id"], out["chunk_ids"]

    def test_full_lifecycle(self):
        plan_id, (a, b, c) = self.make_plan()
        got = self.ok("plan_get", plan_id=plan_id)
        self.assertEqual(got["plan"]["status"], "draft")
        self.assertEqual([ch["depends_on"] for ch in got["chunks"]], [[], [a], [a, b]])

        self.assertEqual(self.ok("chunk_next", plan_id=plan_id)["chunk"]["chunk_id"], a)
        self.assertIn("dependencies not done", self.call("chunk_run", chunk_id=b)["error"])
        self.assertIn("assigned to claude", self.call("chunk_run", chunk_id=c)["error"])

        self.fake.answers = ["CREATE TABLE ...\nSUMMARY: three tables designed"]
        self.ok("chunk_run", chunk_id=a, model="fake:1b")
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["plan"]["status"], "active")
        self.assertIn("already queued", self.call("chunk_run", chunk_id=a)["error"])
        worker.drain()
        chunk = self.ok("plan_get", plan_id=plan_id)["chunks"][0]
        self.assertEqual((chunk["status"], chunk["result_summary"]),
                         ("review", "three tables designed"))
        nxt = self.ok("chunk_next", plan_id=plan_id)
        self.assertIsNone(nxt["chunk"])
        self.assertEqual(nxt["waiting"], {"review": 1})

        self.ok("chunk_review", chunk_id=a, verdict="accept")
        self.assertEqual(self.ok("chunk_next", plan_id=plan_id)["chunk"]["chunk_id"], b)
        run_b = self.ok("chunk_run", chunk_id=b)
        worker.drain()
        prompt = self.fake.calls[-1]["messages"][1]["content"]
        for needle in ("Build a thing", "Python 3.13", "Write the API",
                       "three tables designed", "CREATE TABLE", "Your chunk: API"):
            self.assertIn(needle, prompt)
        self.assertIn("SUMMARY:", self.fake.calls[-1]["messages"][0]["content"])

        # reject -> feedback appended to the same task and re-queued
        rej = self.ok("chunk_review", chunk_id=b, verdict="reject", feedback="add pagination")
        self.assertEqual(rej["status"], "queued")
        self.assertEqual(rej["task_id"], run_b["task_id"])
        worker.drain()
        last = self.fake.calls[-1]["messages"]
        self.assertEqual(last[-1]["role"], "user")
        self.assertIn("add pagination", last[-1]["content"])
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["chunks"][1]["status"], "review")
        self.ok("chunk_review", chunk_id=b, verdict="accept", result_summary="API ok")

        nxt = self.ok("chunk_next", plan_id=plan_id, assignee="claude")
        self.assertEqual(nxt["chunk"]["chunk_id"], c)
        self.assertIsNone(self.ok("chunk_next", plan_id=plan_id, assignee="ollama")["chunk"])
        report = self.ok("plan_report", plan_id=plan_id)["markdown"]
        self.assertIn("| " + str(b) + " | API | done |", report)
        self.assertIn("Docs (claude) -> do it, then chunk_review", report)
        self.ok("chunk_review", chunk_id=c, verdict="accept", reviewer="claude")
        report = self.ok("plan_report", plan_id=plan_id)["markdown"]
        self.assertIn("all chunks done", report)
        self.ok("plan_update", plan_id=plan_id, status="done", notes="shipped")
        self.assertEqual(self.ok("plan_list", status="done")["plans"][0]["chunks"]["done"], 3)
        self.assertIn("plan is done", self.call("chunk_run", chunk_id=a)["error"])

    def test_auto_accept_and_failure(self):
        plan_id, (a, b, c) = self.make_plan(auto_accept=True)
        self.ok("chunk_run", chunk_id=a)
        worker.drain()
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["chunks"][0]["status"], "done")
        self.fake.answers = [TimeoutError("too slow")]
        self.ok("chunk_run", chunk_id=b)
        worker.drain()
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["chunks"][1]["status"], "failed")
        report = self.ok("plan_report", plan_id=plan_id)["markdown"]
        self.assertIn("**failed**", report)
        self.assertIn("too slow", report)

    def test_chunk_add_update_and_dependency_checks(self):
        plan_id, (a, b, c) = self.make_plan()
        other = self.ok("plan_create", title="Other", goal="g")["plan_id"]
        d = self.ok("chunk_add", plan_id=plan_id, title="Extra", depends_on="[%d]" % c)["chunk_id"]
        self.assertIn("not part of plan",
                      self.call("chunk_add", plan_id=other, title="x", depends_on=[a])["error"])
        self.assertIn("cycle", self.call("chunk_update", chunk_id=a, depends_on=[d])["error"])
        self.assertIn("itself", self.call("chunk_update", chunk_id=a, depends_on=[a])["error"])
        self.assertIn("allowed", self.call("chunk_update", chunk_id=a, status="weird")["error"])
        self.assertIn("chunk_run", self.call("chunk_update", chunk_id=a, status="queued")["error"])
        self.ok("chunk_update", chunk_id=d, depends_on=[], order=0, assignee="human",
                status="ready")
        nxt = self.ok("chunk_next", plan_id=plan_id)["chunk"]
        self.assertEqual((nxt["chunk_id"], nxt["status"]), (d, "ready"))  # order 0 sorts first
        self.assertIn("nothing to update", self.call("chunk_update", chunk_id=d)["error"])

    def test_cancel_chunk_task_returns_chunk_to_todo(self):
        plan_id, (a, _, _) = self.make_plan()
        tid = self.ok("chunk_run", chunk_id=a)["task_id"]
        self.ok("cancel", task_id=tid)
        chunk = self.ok("plan_get", plan_id=plan_id)["chunks"][0]
        self.assertEqual(chunk["status"], "todo")
        self.assertIn("cancelled", chunk["notes"])

    def test_propose_repairs_json_and_accept(self):
        plan_id = self.ok("plan_create", title="P", goal="Port the parser")["plan_id"]
        self.ok("chunk_add", plan_id=plan_id, title="Existing step")
        self.fake.answers = ["""<think>hmm</think>Sure! ```json
{"chunks": [
  {"title": "Read grammar", "instructions": "List rules", "acceptance": ["all rules", "no gaps"]},
  {"title": "Write lexer", "instructions": "Tokens", "depends_on": [1, 5]},
  {"name": "Write tests", "description": "Unit tests", "depends_on": "Write lexer",
   "assignee": "robot"},
]}
```"""]
        prop = self.ok("plan_propose", plan_id=plan_id, model="fake:1b", max_chunks=5)
        self.assertIn("already in progress", self.call("plan_propose", plan_id=plan_id)["error"])
        worker.drain()
        call = self.fake.calls[0]
        self.assertEqual(call["fmt"], "json")
        self.assertIn("Port the parser", call["messages"][1]["content"])
        self.assertIn("Existing step", call["messages"][1]["content"])
        got = self.ok("plan_get", plan_id=plan_id)
        proposal = got["plan"]["proposal"]
        self.assertEqual(proposal["task_id"], prop["task_id"])
        self.assertEqual(proposal["status"], "parsed")
        self.assertEqual(len(proposal["chunk_ids"]), 3)
        self.assertTrue(any("dependency 5 dropped" in w for w in proposal["warnings"]))
        self.assertTrue(any("robot" in w for w in proposal["warnings"]))
        proposed = [c for c in got["chunks"] if c["status"] == "proposed"]
        self.assertEqual([c["title"] for c in proposed],
                         ["Read grammar", "Write lexer", "Write tests"])
        self.assertEqual(proposed[0]["acceptance"], "- all rules\n- no gaps")
        self.assertEqual(proposed[1]["depends_on"], [proposed[0]["chunk_id"]])
        self.assertEqual(proposed[2]["depends_on"], [proposed[1]["chunk_id"]])
        self.assertIn("plan_accept", self.call("chunk_run", chunk_id=proposed[0]["chunk_id"])["error"])

        acc = self.ok("plan_accept", plan_id=plan_id, chunk_ids=[proposed[0]["chunk_id"]])
        self.assertEqual((acc["accepted"], acc["plan_status"]), (1, "active"))
        self.assertEqual(self.ok("plan_accept", plan_id=plan_id)["accepted"], 2)

    def test_propose_invalid_json_keeps_chunks(self):
        plan_id = self.ok("plan_create", title="P", goal="g")["plan_id"]
        self.fake.answers = ["I think you should first do X, then Y."]
        tid = self.ok("plan_propose", plan_id=plan_id)["task_id"]
        worker.drain()
        got = self.ok("plan_get", plan_id=plan_id)
        self.assertEqual(got["plan"]["proposal"]["status"], "invalid")
        self.assertEqual(got["chunks"], [])
        self.assertIn("Proposal:** invalid", self.ok("plan_report", plan_id=plan_id)["markdown"])
        # feedback on the propose task retries; a good answer then replaces nothing accepted
        self.fake.answers = ['[{"title": "X"}, {"title": "Y", "depends_on": [1]}]']
        self.ok("feedback", task_id=tid, feedback="JSON only please")
        worker.drain()
        self.assertEqual(len(self.ok("plan_get", plan_id=plan_id)["chunks"]), 2)

    def test_plan_create_rejects_bad_chunks(self):
        self.assertIn("chunks:", self.call("plan_create", title="t", goal="g", chunks="nope")["error"])
        plan_id = self.ok("plan_create", title="t", goal="g")["plan_id"]
        self.assertIn("allowed", self.call("plan_update", plan_id=plan_id, status="x")["error"])
        self.assertIn("unknown plan_id", self.call("plan_get", plan_id=999)["error"])


class TestMcpSchema(Base):
    def test_tool_via_fastmcp_client(self):
        from fastmcp import Client

        async def run():
            async with Client(server.mcp) as client:
                tools = await client.list_tools()
                self.assertEqual([t.name for t in tools], ["ollama_manage"])
                res = await client.call_tool("ollama_manage", {
                    "action": "plan_create", "title": "T", "goal": "G",
                    "chunks": [{"title": "a"}, {"title": "b", "depends_on": [1]}]})
                data = res.structured_content or json.loads(res.content[0].text)
                self.assertTrue(data["ok"], data)
                res = await client.call_tool("ollama_manage", {
                    "action": "chunk_update", "chunk_id": data["chunk_ids"][1],
                    "depends_on": "[%d]" % data["chunk_ids"][0], "order": "4"})
                data = res.structured_content or json.loads(res.content[0].text)
                self.assertTrue(data["ok"], data)
        asyncio.run(run())


if __name__ == "__main__":
    unittest.main()
