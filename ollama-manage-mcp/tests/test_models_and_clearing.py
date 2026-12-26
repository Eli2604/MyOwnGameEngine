"""WP-I: a default model per plan and per chunk, and clearing text fields with clear=[...].

Uses the fake Ollama of test_orchestrator; never calls a real Ollama. Run from ollama-manage-mcp/:

    .venv\\Scripts\\python.exe -m pytest tests -q
    .venv\\Scripts\\python.exe -m unittest discover -s tests -v
"""
from __future__ import annotations

import asyncio
import json
import sqlite3
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import db  # noqa: E402
import ollama_api  # noqa: E402
import server  # noqa: E402
import worker  # noqa: E402
from test_orchestrator import Base  # noqa: E402


class TestDefaultModels(Base):
    def run_chunk(self, chunk_id, **kw):
        out = self.ok("chunk_run", chunk_id=chunk_id, **kw)
        worker.drain()
        self.assertEqual(self.fake.calls[-1]["model"], out["model"])
        self.assertEqual(self.ok("status", task_id=out["task_id"])["model"], out["model"])
        return out["model"], out["model_source"]

    def test_chunk_run_model_precedence(self):
        made = self.ok("plan_create", title="P", goal="G", model="plan:1b",
                       chunks=[{"title": "a"}])
        plan_id, (a,) = made["plan_id"], made["chunk_ids"]
        self.assertIsInstance(plan_id, int)
        self.assertIsInstance(a, int)
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["plan"]["model"], "plan:1b")

        self.assertEqual(self.run_chunk(a), ("plan:1b", "plan"))
        self.ok("chunk_update", chunk_id=a, model="chunk:2b")
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["chunks"][0]["model"], "chunk:2b")
        self.assertEqual(self.run_chunk(a), ("chunk:2b", "chunk"))
        self.assertEqual(self.run_chunk(a, model="given:3b"), ("given:3b", "given"))
        # The given model is used for that run only: the chunk keeps its default.
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["chunks"][0]["model"], "chunk:2b")

        self.assertEqual(self.ok("chunk_update", chunk_id=a, clear=["model"])["updated"], ["model"])
        self.assertEqual(self.run_chunk(a), ("plan:1b", "plan"))
        self.assertEqual(self.ok("plan_update", plan_id=plan_id, clear=["model"])["updated"], ["model"])
        self.assertEqual(self.run_chunk(a), (ollama_api.DEFAULT_MODEL, "server"))
        self.ok("plan_update", plan_id=plan_id, model="plan:4b")
        self.assertEqual(self.run_chunk(a), ("plan:4b", "plan"))

    def test_chunk_add_model_and_rerun_after_reject_keeps_model(self):
        plan_id = self.ok("plan_create", title="P", goal="G")["plan_id"]
        c = self.ok("chunk_add", plan_id=plan_id, title="x", model="add:1b")["chunk_id"]
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["chunks"][0]["model"], "add:1b")
        self.assertEqual(self.run_chunk(c), ("add:1b", "chunk"))
        self.ok("chunk_review", chunk_id=c, verdict="reject", feedback="more")
        worker.drain()
        self.assertEqual(self.fake.calls[-1]["model"], "add:1b")

    def test_plan_propose_uses_plan_model(self):
        plan_id = self.ok("plan_create", title="P", goal="G", model="plan:7b")["plan_id"]
        self.fake.answers = ['{"chunks": [{"title": "one"}]}']
        self.ok("plan_propose", plan_id=plan_id)
        worker.drain()
        self.assertEqual(self.fake.calls[-1]["model"], "plan:7b")
        # plan_accept, the 'proposed' status and integer ids are unchanged.
        got = self.ok("plan_get", plan_id=plan_id)
        self.assertEqual([c["status"] for c in got["chunks"]], ["proposed"])
        self.assertIsInstance(got["chunks"][0]["chunk_id"], int)
        self.assertEqual(self.ok("plan_accept", plan_id=plan_id)["accepted"], 1)
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["chunks"][0]["status"], "todo")
        self.ok("plan_propose", plan_id=plan_id, model="given:1b")
        worker.drain()
        self.assertEqual(self.fake.calls[-1]["model"], "given:1b")


class TestClearingFields(Base):
    def test_null_and_empty_change_nothing(self):
        plan_id = self.ok("plan_create", title="P", goal="G", context="ctx",
                          notes="n1", model="m:1b")["plan_id"]
        for kw in ({"notes": None}, {"notes": ""}, {}, {"title": None, "goal": None},
                   {"context": None, "model": None}):
            self.assertIn("nothing to update",
                          self.call("plan_update", plan_id=plan_id, **kw)["error"], kw)
        out = self.ok("plan_update", plan_id=plan_id, notes=None, title="P2")
        self.assertEqual(out["updated"], ["title"])
        plan = self.ok("plan_get", plan_id=plan_id)["plan"]
        self.assertEqual((plan["title"], plan["context"], plan["notes"], plan["model"]),
                         ("P2", "ctx", "n1", "m:1b"))

        c = self.ok("chunk_add", plan_id=plan_id, title="t", instructions="do",
                    acceptance="check", notes="n")["chunk_id"]
        self.assertIn("nothing to update", self.call(
            "chunk_update", chunk_id=c, notes=None, instructions=None, acceptance=None,
            result_summary=None, model=None)["error"])
        ch = self.ok("plan_get", plan_id=plan_id)["chunks"][0]
        self.assertEqual((ch["notes"], ch["instructions"], ch["acceptance"]),
                         ("n", "do", "check"))

    def test_clear_plan_fields(self):
        plan_id = self.ok("plan_create", title="P", goal="G", context="ctx",
                          notes="n1", model="m:1b")["plan_id"]
        self.assertEqual(self.ok("plan_update", plan_id=plan_id, clear=["notes"])["updated"],
                         ["notes"])
        plan = self.ok("plan_get", plan_id=plan_id)["plan"]
        self.assertEqual((plan["context"], plan["notes"], plan["model"]), ("ctx", None, "m:1b"))
        # A string list works too, and clear combines with other fields.
        out = self.ok("plan_update", plan_id=plan_id, clear="context, model", title="P2")
        self.assertEqual(out["updated"], ["context", "model", "title"])
        plan = self.ok("plan_get", plan_id=plan_id)["plan"]
        self.assertEqual((plan["context"], plan["model"], plan["title"]), (None, None, "P2"))

        for bad in (["title"], ["goal"], ["instructions"], ["nope"]):
            err = self.call("plan_update", plan_id=plan_id, clear=bad)["error"]
            self.assertIn("cannot clear " + bad[0], err)
        err = self.call("plan_update", plan_id=plan_id, notes="x", clear=["notes"])["error"]
        self.assertIn("given a value and listed in clear", err)
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["plan"]["notes"], None)

    def test_clear_chunk_fields(self):
        plan_id = self.ok("plan_create", title="P", goal="G")["plan_id"]
        c = self.ok("chunk_add", plan_id=plan_id, title="t", instructions="do",
                    acceptance="check", notes="n", model="c:1b")["chunk_id"]
        self.ok("chunk_update", chunk_id=c, result_summary="r")
        out = self.ok("chunk_update", chunk_id=c, clear=["notes", "instructions", "acceptance",
                                                        "result_summary", "model"])
        self.assertEqual(out["updated"], ["acceptance", "instructions", "model", "notes",
                                          "result_summary"])
        ch = self.ok("plan_get", plan_id=plan_id)["chunks"][0]
        self.assertEqual((ch["notes"], ch["instructions"], ch["acceptance"],
                          ch["result_summary"], ch["model"], ch["title"]),
                         (None, "", "", None, None, "t"))
        for bad in (["title"], ["context"], ["depends_on"]):
            self.assertIn("cannot clear " + bad[0],
                          self.call("chunk_update", chunk_id=c, clear=bad)["error"])
        self.assertIn("given a value and listed in clear", self.call(
            "chunk_update", chunk_id=c, instructions="x", clear=["instructions"])["error"])
        self.assertIn("list of field names",
                      self.call("chunk_update", chunk_id=c, clear="[oops")["error"])
        # A cleared chunk still runs: the title stands in for the instructions.
        self.ok("chunk_run", chunk_id=c)
        worker.drain()
        self.assertIn("### Instructions\nt", self.fake.calls[-1]["messages"][1]["content"])
        self.assertEqual(self.fake.calls[-1]["model"], ollama_api.DEFAULT_MODEL)

    def test_clear_is_only_for_updates(self):
        plan_id = self.ok("plan_create", title="P", goal="G", notes="n")["plan_id"]
        got = self.ok("plan_get", plan_id=plan_id, clear=["notes"])
        self.assertIn("ignored field(s) for plan_get: clear", got["warnings"][0])
        self.assertEqual(got["plan"]["notes"], "n")
        sub = self.ok("submit", prompt="hi", notes=None, model=None)
        self.assertNotIn("warnings", sub)
        self.assertEqual(sub["model"], ollama_api.DEFAULT_MODEL)
        self.assertIn("missing", self.call("plan_get", plan_id=None)["error"])
        c = self.ok("chunk_add", plan_id=plan_id, title="t", assignee="human")["chunk_id"]
        self.ok("chunk_update", chunk_id=c, result_summary="kept")
        self.ok("chunk_review", chunk_id=c, verdict="accept", result_summary=None)
        self.assertEqual(self.ok("plan_get", plan_id=plan_id)["chunks"][0]["result_summary"],
                         "kept")

    def test_null_over_mcp(self):
        from fastmcp import Client

        async def call(client, args, ok=True):
            res = await client.call_tool("ollama_manage", args)
            data = res.structured_content or json.loads(res.content[0].text)
            self.assertEqual(bool(data.get("ok")), ok, data)
            return data

        async def run():
            async with Client(server.mcp) as client:
                plan_id = (await call(client, {"action": "plan_create", "title": "T",
                                               "goal": "G", "notes": "keep",
                                               "model": "plan:1b"}))["plan_id"]
                # A client sending null for every optional field changes nothing.
                nulls = {k: None for k in ("notes", "context", "model", "goal",
                                           "status", "auto_accept", "clear")}
                out = await call(client, {"action": "plan_update", "plan_id": plan_id,
                                          "title": "T2", **nulls})
                self.assertEqual(out["updated"], ["title"])
                plan = (await call(client, {"action": "plan_get", "plan_id": plan_id}))["plan"]
                self.assertEqual((plan["notes"], plan["model"], plan["title"]),
                                 ("keep", "plan:1b", "T2"))
                # clear empties them.
                out = await call(client, {"action": "plan_update", "plan_id": plan_id,
                                          "clear": ["notes", "model"], "notes": None})
                self.assertEqual(out["updated"], ["model", "notes"])
                plan = (await call(client, {"action": "plan_get", "plan_id": plan_id}))["plan"]
                self.assertEqual((plan["notes"], plan["model"], plan["title"]),
                                 (None, None, "T2"))
                await call(client, {"action": "plan_update", "plan_id": plan_id,
                                    "clear": ["goal"]}, ok=False)
        asyncio.run(run())


class TestMigrationV2(Base):
    def test_v1_database_gets_model_columns(self):
        path = Path(self.tmp.name) / "orchestrator.sqlite3"
        conn = sqlite3.connect(path)
        for stmt in db.V0_STATEMENTS:
            conn.execute(stmt)
        db._add_columns(conn, db.V1_COLUMNS)
        for stmt in db.V1_STATEMENTS:
            conn.execute(stmt)
        conn.execute("PRAGMA user_version = 1")
        conn.execute("""INSERT INTO plans(title, goal, status, notes, created_at, updated_at)
                        VALUES('old', 'g', 'active', 'n', 't', 't')""")
        conn.execute("""INSERT INTO chunks(plan_id, title, created_at, updated_at)
                        VALUES(1, 'c', 't', 't')""")
        conn.commit()
        conn.close()

        got = self.ok("plan_get", plan_id=1)
        self.assertEqual((got["plan"]["title"], got["plan"]["model"]), ("old", None))
        self.assertIsNone(got["chunks"][0]["model"])
        conn = sqlite3.connect(path)
        self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 3)
        conn.close()
        self.ok("plan_update", plan_id=1, model="m:1b")
        out = self.ok("chunk_run", chunk_id=1)
        self.assertEqual((out["model"], out["model_source"]), ("m:1b", "plan"))


if __name__ == "__main__":
    unittest.main()
