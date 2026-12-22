from __future__ import annotations

import json
import os
import queue
import sqlite3
import threading
import time
import urllib.error
import urllib.request
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastmcp import FastMCP

APP_NAME = "ollama-manage"
OLLAMA_URL = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "qwen3-coder:30b")
KEEP_ALIVE = os.getenv("OLLAMA_KEEP_ALIVE", "5m")
DEFAULT_MAX_TOKENS = int(os.getenv("OLLAMA_NUM_PREDICT", "2048"))
DATA_DIR = Path(os.getenv(
    "OLLAMA_MCP_DATA_DIR",
    str(Path.home() / ".ollama-manage-mcp")
)).expanduser()
DB_PATH = DATA_DIR / "orchestrator.sqlite3"

SYSTEM_PROMPT = """You are a local Qwen model being called through a persistent task orchestrator.
Help with the task supplied by the user. Be explicit about assumptions and uncertainty.
You may propose PowerShell, Python, Git, or development commands, but you cannot execute them.
Never claim that a command, test, build, or file modification has been performed unless its
output is explicitly provided in the conversation. Prefer concise, actionable responses.
When feedback is supplied, use the earlier task history and revise or continue the work.
Do not ask for credentials, secrets, API keys, or private tokens.
"""

mcp = FastMCP(APP_NAME)
jobs: queue.Queue[str] = queue.Queue()
worker_started = False
worker_lock = threading.Lock()


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=20)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def initialize_db() -> None:
    with db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS tasks (
                task_id TEXT PRIMARY KEY,
                model TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                error TEXT,
                last_response TEXT
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS turns (
                turn_id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(task_id) REFERENCES tasks(task_id)
            )
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_turns_task ON turns(task_id, turn_id)")
        # Recover jobs interrupted by a server restart. Their last user turn remains persisted.
        conn.execute("""
            UPDATE tasks SET status='queued', updated_at=?
            WHERE status IN ('queued', 'running')
        """, (now(),))
        rows = conn.execute("SELECT task_id FROM tasks WHERE status='queued'").fetchall()
    for row in rows:
        jobs.put(row["task_id"])


def ollama_get(path: str) -> dict[str, Any]:
    req = urllib.request.Request(f"{OLLAMA_URL}{path}", method="GET")
    with urllib.request.urlopen(req, timeout=10) as response:
        return json.loads(response.read().decode("utf-8"))


def ollama_chat(model: str, messages: list[dict[str, str]]) -> str:
    payload = {
        "model": model,
        "messages": messages,
        "stream": False,
        "keep_alive": KEEP_ALIVE,
        "options": {
            "temperature": 0.2,
            "num_predict": DEFAULT_MAX_TOKENS
        }
    }
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        f"{OLLAMA_URL}/api/chat",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=900) as response:
        result = json.loads(response.read().decode("utf-8"))
    return result.get("message", {}).get("content", "")


def task_messages(task_id: str) -> list[dict[str, str]]:
    with db() as conn:
        rows = conn.execute(
            "SELECT role, content FROM turns WHERE task_id=? ORDER BY turn_id",
            (task_id,)
        ).fetchall()
    return [{"role": row["role"], "content": row["content"]} for row in rows]


def set_task(task_id: str, status: str, error: str | None = None,
             response: str | None = None) -> None:
    with db() as conn:
        conn.execute("""
            UPDATE tasks SET status=?, updated_at=?, error=?,
                last_response=COALESCE(?, last_response)
            WHERE task_id=?
        """, (status, now(), error, response, task_id))


def run_worker() -> None:
    while True:
        task_id = jobs.get()
        try:
            with db() as conn:
                row = conn.execute(
                    "SELECT model, status FROM tasks WHERE task_id=?", (task_id,)
                ).fetchone()
            if row is None or row["status"] != "queued":
                continue

            set_task(task_id, "running", error=None)
            messages = task_messages(task_id)
            try:
                answer = ollama_chat(row["model"], messages)
                with db() as conn:
                    conn.execute(
                        "INSERT INTO turns(task_id, role, content, created_at) VALUES(?,?,?,?)",
                        (task_id, "assistant", answer, now())
                    )
                set_task(task_id, "completed", response=answer)
            except Exception as exc:
                set_task(task_id, "error", error=f"{type(exc).__name__}: {exc}")
        finally:
            jobs.task_done()


def start_worker() -> None:
    global worker_started
    with worker_lock:
        if worker_started:
            return
        thread = threading.Thread(target=run_worker, name="ollama-task-worker", daemon=True)
        thread.start()
        worker_started = True


def result(data: dict[str, Any]) -> dict[str, Any]:
    # Structured MCP result; keep payloads JSON-serializable.
    return data


@mcp.tool()
def ollama_manage(
    action: str,
    prompt: str = "",
    task_id: str = "",
    feedback: str = "",
    model: str = "",
) -> dict[str, Any]:
    """The sole Ollama orchestration tool.

    Actions:
      health   - check the local Ollama service and configured model inventory.
      models   - list locally installed models.
      submit   - create a persisted task and ask the local Qwen model to respond.
      feedback - append feedback to a completed task and run the next iteration.
      status   - inspect task state and latest response/error.
      history  - retrieve persisted conversation turns for a task.

    This prototype only calls Ollama's HTTP API. It does NOT execute shell commands,
    edit project files, or access the user's workspace.
    """
    start_worker()
    action = action.strip().lower()

    if action == "health":
        try:
            version = ollama_get("/api/version")
            tags = ollama_get("/api/tags")
            return result({
                "ok": True,
                "ollama_url": OLLAMA_URL,
                "version": version.get("version"),
                "configured_model": DEFAULT_MODEL,
                "installed_models": [m.get("name") for m in tags.get("models", [])],
                "database": str(DB_PATH),
            })
        except Exception as exc:
            return result({"ok": False, "error": f"{type(exc).__name__}: {exc}",
                           "ollama_url": OLLAMA_URL})

    if action == "models":
        try:
            tags = ollama_get("/api/tags")
            return result({
                "ok": True,
                "models": [
                    {"name": m.get("name"), "size": m.get("size"),
                     "modified_at": m.get("modified_at")}
                    for m in tags.get("models", [])
                ]
            })
        except Exception as exc:
            return result({"ok": False, "error": f"{type(exc).__name__}: {exc}"})

    if action == "submit":
        if not prompt.strip():
            return result({"ok": False, "error": "prompt is required for submit"})
        chosen_model = model.strip() or DEFAULT_MODEL
        new_id = str(uuid.uuid4())
        timestamp = now()
        with db() as conn:
            conn.execute(
                "INSERT INTO tasks(task_id, model, status, created_at, updated_at) VALUES(?,?,?,?,?)",
                (new_id, chosen_model, "queued", timestamp, timestamp)
            )
            conn.execute(
                "INSERT INTO turns(task_id, role, content, created_at) VALUES(?,?,?,?)",
                (new_id, "system", SYSTEM_PROMPT, timestamp)
            )
            conn.execute(
                "INSERT INTO turns(task_id, role, content, created_at) VALUES(?,?,?,?)",
                (new_id, "user", prompt.strip(), timestamp)
            )
        jobs.put(new_id)
        return result({
            "ok": True, "task_id": new_id, "status": "queued",
            "model": chosen_model,
            "message": "Task persisted and queued. Poll action=status with this task_id."
        })

    if action == "feedback":
        if not task_id.strip() or not feedback.strip():
            return result({"ok": False, "error": "task_id and feedback are required"})
        with db() as conn:
            row = conn.execute(
                "SELECT status FROM tasks WHERE task_id=?", (task_id.strip(),)
            ).fetchone()
            if row is None:
                return result({"ok": False, "error": "unknown task_id"})
            if row["status"] in ("queued", "running"):
                return result({"ok": False, "error": "task is still running; wait for completion"})
            timestamp = now()
            conn.execute(
                "INSERT INTO turns(task_id, role, content, created_at) VALUES(?,?,?,?)",
                (task_id.strip(), "user", feedback.strip(), timestamp)
            )
            conn.execute(
                "UPDATE tasks SET status='queued', updated_at=?, error=NULL WHERE task_id=?",
                (timestamp, task_id.strip())
            )
        jobs.put(task_id.strip())
        return result({
            "ok": True, "task_id": task_id.strip(), "status": "queued",
            "message": "Feedback persisted; next iteration queued."
        })

    if action == "status":
        if not task_id.strip():
            return result({"ok": False, "error": "task_id is required"})
        with db() as conn:
            row = conn.execute("SELECT * FROM tasks WHERE task_id=?", (task_id.strip(),)).fetchone()
        if row is None:
            return result({"ok": False, "error": "unknown task_id"})
        return result({
            "ok": True, "task_id": row["task_id"], "model": row["model"],
            "status": row["status"], "created_at": row["created_at"],
            "updated_at": row["updated_at"], "error": row["error"],
            "last_response": row["last_response"],
        })

    if action == "history":
        if not task_id.strip():
            return result({"ok": False, "error": "task_id is required"})
        with db() as conn:
            exists = conn.execute("SELECT 1 FROM tasks WHERE task_id=?", (task_id.strip(),)).fetchone()
            if exists is None:
                return result({"ok": False, "error": "unknown task_id"})
            rows = conn.execute(
                "SELECT role, content, created_at FROM turns WHERE task_id=? ORDER BY turn_id",
                (task_id.strip(),)
            ).fetchall()
        return result({
            "ok": True, "task_id": task_id.strip(),
            "turns": [{"role": r["role"], "content": r["content"],
                       "created_at": r["created_at"]} for r in rows]
        })

    return result({
        "ok": False,
        "error": "unsupported action",
        "allowed_actions": ["health", "models", "submit", "feedback", "status", "history"]
    })


if __name__ == "__main__":
    initialize_db()
    start_worker()
    # STDIO protocol owns stdout; do not print diagnostics there.
    mcp.run(transport="stdio")
