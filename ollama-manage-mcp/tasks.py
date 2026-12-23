"""Task actions: health, models, submit, feedback, status, history, cancel."""
from __future__ import annotations

import re

import sqlite3
import uuid
from typing import Any

import memory
import ollama_api
import worker
from db import ActionError, db, db_path, dumps, loads, now

SYSTEM_PROMPT = """You are a local Qwen model being called through a persistent task orchestrator.
Help with the task supplied by the user. Be explicit about assumptions and uncertainty.
You may propose PowerShell, Python, Git, or development commands, but you cannot execute them.
Never claim that a command, test, build, or file modification has been performed unless its
output is explicitly provided in the conversation. Prefer concise, actionable responses.
When feedback is supplied, use the earlier task history and revise or continue the work.
Do not ask for credentials, secrets, API keys, or private tokens.
"""

ACTIVE = ("queued", "running")
FINISHED = ("completed", "error", "cancelled")
METRIC_KEYS = ("eval_count", "prompt_eval_count", "total_duration_ms", "eval_duration_ms")


def add_turn(conn: sqlite3.Connection, task_id: str, role: str, content: str) -> None:
    conn.execute("INSERT INTO turns(task_id, role, content, created_at) VALUES(?,?,?,?)",
                 (task_id, role, content, now()))


def create_task(conn: sqlite3.Connection, prompt: str, model: str, options: dict[str, Any],
                kind: str = "task", system: str = SYSTEM_PROMPT,
                plan_id: int | None = None, chunk_id: int | None = None) -> str:
    """Insert a queued task. The caller must worker.enqueue() it AFTER the commit."""
    task_id = str(uuid.uuid4())
    stamp = now()
    conn.execute("""INSERT INTO tasks(task_id, model, status, created_at, updated_at, kind,
                        options, plan_id, chunk_id) VALUES(?,?,?,?,?,?,?,?,?)""",
                 (task_id, model, "queued", stamp, stamp, kind, dumps(options), plan_id, chunk_id))
    add_turn(conn, task_id, "system", system)
    add_turn(conn, task_id, "user", prompt)
    return task_id


def get_task(conn: sqlite3.Connection, task_id: str) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM tasks WHERE task_id=?", (task_id.strip(),)).fetchone()
    if row is None:
        raise ActionError("unknown task_id")
    return row


def requeue_with_feedback(conn: sqlite3.Connection, row: sqlite3.Row, feedback: str,
                          options: dict[str, Any] | None = None) -> None:
    """Append a user turn to a finished task and queue it again (caller enqueues)."""
    if row["status"] in ACTIVE:
        raise ActionError("task is still running; wait for completion")
    add_turn(conn, row["task_id"], "user", feedback)
    conn.execute("""UPDATE tasks SET status='queued', updated_at=?, error=NULL, cancel_requested=0,
                        options=COALESCE(?, options) WHERE task_id=?""",
                 (now(), dumps(options) if options else None, row["task_id"]))
    if row["chunk_id"] is not None:
        conn.execute("UPDATE chunks SET status='queued', updated_at=? WHERE chunk_id=?",
                     (now(), row["chunk_id"]))


def _metrics(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return {key: row[key] for key in METRIC_KEYS}


def health(p: dict[str, Any]) -> dict[str, Any]:
    try:
        version = ollama_api.get("/api/version")
        tags = ollama_api.get("/api/tags")
    except Exception as exc:
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}",
                "ollama_url": ollama_api.OLLAMA_URL}
    with db() as conn:
        queued = conn.execute(
            "SELECT status, COUNT(*) AS n FROM tasks WHERE status IN ('queued','running') "
            "GROUP BY status").fetchall()
    return {
        "ok": True,
        "ollama_url": ollama_api.OLLAMA_URL,
        "version": version.get("version"),
        "configured_model": ollama_api.DEFAULT_MODEL,
        "default_options": ollama_api.resolve_options({}),
        "installed_models": [m.get("name") for m in tags.get("models", [])],
        "database": str(db_path()),
        "queue": {r["status"]: r["n"] for r in queued},
        "memory": memory.report(),
    }


def models(p: dict[str, Any]) -> dict[str, Any]:
    try:
        tags = ollama_api.get("/api/tags")
    except Exception as exc:
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
    return {"ok": True, "models": [
        {"name": m.get("name"), "size": m.get("size"), "modified_at": m.get("modified_at")}
        for m in tags.get("models", [])]}


def submit(p: dict[str, Any]) -> dict[str, Any]:
    model = p.get("model") or ollama_api.DEFAULT_MODEL
    options = ollama_api.resolve_options(p)
    with db() as conn:
        task_id = create_task(conn, p["prompt"], model, options)
    worker.enqueue(task_id)
    return {"ok": True, "task_id": task_id, "status": "queued", "model": model,
            "options": options,
            "message": "Task persisted and queued. Poll action=status with this task_id."}


def feedback(p: dict[str, Any]) -> dict[str, Any]:
    with db() as conn:
        row = get_task(conn, p["task_id"])
        options = None
        if any(p.get(k) is not None for k in ollama_api.OPTION_LIMITS):
            options = ollama_api.resolve_options(p, loads(row["options"]) or None)
        requeue_with_feedback(conn, row, p["feedback"], options)
    worker.enqueue(row["task_id"])
    return {"ok": True, "task_id": row["task_id"], "status": "queued",
            "message": "Feedback persisted; next iteration queued."}


def status(p: dict[str, Any]) -> dict[str, Any]:
    with db() as conn:
        row = get_task(conn, p["task_id"])
        last = conn.execute("""SELECT * FROM turns WHERE task_id=? AND role='assistant'
                               ORDER BY turn_id DESC LIMIT 1""", (row["task_id"],)).fetchone()
        position = None
        if row["status"] == "queued":
            position = conn.execute("""SELECT COUNT(*) FROM tasks WHERE status='queued'
                                       AND created_at <= ?""", (row["created_at"],)).fetchone()[0]
    return {
        "ok": True, "task_id": row["task_id"], "model": row["model"],
        "status": row["status"], "created_at": row["created_at"],
        "updated_at": row["updated_at"], "error": row["error"],
        "last_response": row["last_response"],
        "kind": row["kind"], "plan_id": row["plan_id"], "chunk_id": row["chunk_id"],
        "options": loads(row["options"]),
        "cancel_requested": bool(row["cancel_requested"]),
        "queue_position": position,
        "last_metrics": _metrics(last),
        "files": extract_files(row["last_response"]),
    }


def history(p: dict[str, Any]) -> dict[str, Any]:
    with db() as conn:
        row = get_task(conn, p["task_id"])
        rows = conn.execute("SELECT * FROM turns WHERE task_id=? ORDER BY turn_id",
                            (row["task_id"],)).fetchall()
    turns = []
    for r in rows:
        turn = {"role": r["role"], "content": r["content"], "created_at": r["created_at"]}
        if r["role"] == "assistant" and r["eval_count"] is not None:
            turn["metrics"] = _metrics(r)
        turns.append(turn)
    return {"ok": True, "task_id": row["task_id"], "turns": turns}


def cancel(p: dict[str, Any]) -> dict[str, Any]:
    with db() as conn:
        row = get_task(conn, p["task_id"])
        stamp = now()
        if row["status"] == "queued":
            conn.execute("UPDATE tasks SET status='cancelled', updated_at=? WHERE task_id=?",
                         (stamp, row["task_id"]))
            if row["chunk_id"] is not None:
                conn.execute("""UPDATE chunks SET status='todo', updated_at=?,
                                notes=TRIM(COALESCE(notes,'') || char(10) || ?) WHERE chunk_id=?""",
                             (stamp, f"task {row['task_id']} cancelled", row["chunk_id"]))
            return {"ok": True, "task_id": row["task_id"], "status": "cancelled"}
        if row["status"] == "running":
            conn.execute("UPDATE tasks SET cancel_requested=1, updated_at=? WHERE task_id=?",
                         (stamp, row["task_id"]))
            return {"ok": True, "task_id": row["task_id"], "status": "running",
                    "cancel_requested": True,
                    "message": "The model call cannot be interrupted; its result will be "
                               "discarded and the task marked cancelled when it returns."}
    raise ActionError(f"task already finished (status={row['status']}); nothing to cancel")


FILE_BLOCK = re.compile(
    r"(?:^|\n)[ \t>*#`_]*(?:FILE|File|file)\s*:\s*`?([^\s`*]+)`?[^\n]*\n+```[^\n]*\n(.*?)\n```",
    re.S)


def extract_files(text: str | None) -> list[dict[str, str]]:
    """The code blocks of an answer that name their file (`FILE: path` before the fence), as
    [{path, code}]: for the reviewer to apply. Nothing is written here."""
    if not text:
        return []
    return [{"path": m.group(1).strip(), "code": m.group(2)} for m in FILE_BLOCK.finditer(text)]


def memory_report(p: dict[str, Any]) -> dict[str, Any]:
    return {"ok": True, **memory.report()}


def unload(p: dict[str, Any]) -> dict[str, Any]:
    return {"ok": True, **memory.unload(p.get("model"))}

