"""Manual smoke run against the REAL local Ollama, through the real STDIO MCP transport.

Uses a temporary data dir (never the user's database) and a small model:

    .venv\\Scripts\\python.exe tests\\smoke_real_ollama.py [model]   (default llama3.2:1b)
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
import time
from pathlib import Path

from fastmcp import Client
from fastmcp.client.transports import PythonStdioTransport

ROOT = Path(__file__).resolve().parents[1]
MODEL = sys.argv[1] if len(sys.argv) > 1 else "llama3.2:1b"


async def main() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        env = dict(os.environ, OLLAMA_MCP_DATA_DIR=tmp, OLLAMA_MODEL=MODEL)
        transport = PythonStdioTransport(script_path=str(ROOT / "server.py"),
                                         python_cmd=sys.executable, env=env)
        async with Client(transport) as client:
            async def call(action: str, **kw):
                res = await client.call_tool("ollama_manage", {"action": action, **kw})
                data = res.structured_content or json.loads(res.content[0].text)
                print(f"-- {action}: ok={data.get('ok')}", file=sys.stderr)
                return data

            async def wait(task_id: str) -> dict:
                start = time.perf_counter()
                while True:
                    st = await call("status", task_id=task_id)
                    if st["status"] in ("completed", "error", "cancelled"):
                        st["wall_s"] = round(time.perf_counter() - start, 1)
                        return st
                    await asyncio.sleep(1)

            health = await call("health")
            print("health:", health.get("version"), MODEL in health.get("installed_models", []))
            plan = await call("plan_create", title="Smoke", goal=(
                "Write a Python function slugify(text) that lowercases, replaces runs of "
                "non-alphanumerics with '-', and strips leading/trailing '-'; plus 3 unit tests."))
            prop = await call("plan_propose", plan_id=plan["plan_id"], max_chunks=3,
                              num_predict=600)
            st = await wait(prop["task_id"])
            print("propose:", st["status"], st["wall_s"], "s", st["last_metrics"])
            got = await call("plan_get", plan_id=plan["plan_id"])
            print("proposal:", json.dumps(got["plan"]["proposal"])[:400])
            for c in got["chunks"]:
                print(f"  #{c['chunk_id']} [{c['status']}] {c['title']} deps={c['depends_on']} "
                      f"assignee={c['assignee']}")
            if not got["chunks"]:
                await call("chunk_add", plan_id=plan["plan_id"], title="Implement slugify",
                           instructions="Write slugify(text) as described in the goal.",
                           acceptance="Function plus 3 unittest cases.")
            await call("plan_accept", plan_id=plan["plan_id"])
            if got["chunks"] and got["chunks"][0]["assignee"] != "ollama":
                await call("chunk_update", chunk_id=got["chunks"][0]["chunk_id"], assignee="ollama")
            nxt = await call("chunk_next", plan_id=plan["plan_id"], assignee="ollama")
            chunk = nxt["chunk"]
            if chunk is None:
                print("no ollama chunk runnable:", nxt)
                return
            run = await call("chunk_run", chunk_id=chunk["chunk_id"], num_predict=700)
            st = await wait(run["task_id"])
            print("chunk_run:", st["status"], st["wall_s"], "s", st["last_metrics"])
            report = await call("plan_report", plan_id=plan["plan_id"])
            print(report["markdown"])


if __name__ == "__main__":
    asyncio.run(main())
