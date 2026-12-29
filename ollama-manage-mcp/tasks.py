"""Task actions: health, models, submit, feedback, status, history, cancel."""
from __future__ import annotations

import os
import re
import sqlite3
import time
import uuid
from typing import Any

import files
import memory
import ollama_api
import testplans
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
METRIC_KEYS = ("eval_count", "prompt_eval_count", "total_duration_ms", "eval_duration_ms",
               "prompt_eval_duration_ms", "load_duration_ms")
CHARS_PER_TOKEN = 4  # (a rough rule for code and English: what a digest saved the agent reading)


def add_turn(conn: sqlite3.Connection, task_id: str, role: str, content: str) -> None:
    conn.execute("INSERT INTO turns(task_id, role, content, created_at) VALUES(?,?,?,?)",
                 (task_id, role, content, now()))


def create_task(conn: sqlite3.Connection, prompt: str, model: str, options: dict[str, Any],
                kind: str = "task", system: str = SYSTEM_PROMPT,
                plan_id: int | None = None, chunk_id: int | None = None,
                title: str | None = None, source_chars: int | None = None) -> str:
    """Insert a queued task. The caller must worker.enqueue() it AFTER the commit."""
    task_id = str(uuid.uuid4())
    stamp = now()
    conn.execute("""INSERT INTO tasks(task_id, model, status, created_at, updated_at, kind,
                        options, plan_id, chunk_id, title, source_chars)
                        VALUES(?,?,?,?,?,?,?,?,?,?,?)""",
                 (task_id, model, "queued", stamp, stamp, kind, dumps(options), plan_id, chunk_id,
                  (title or "")[:200] or None, source_chars))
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


def _rate(tokens, ms) -> float | None:
    return round(tokens / (ms / 1000), 1) if tokens and ms else None


def _metrics(row: sqlite3.Row | None) -> dict[str, Any] | None:
    """An answer's numbers: tokens generated and read, and their speed (tokens a second)."""
    if row is None:
        return None
    m = {key: row[key] for key in METRIC_KEYS}
    m["tokens_generated"] = row["eval_count"]
    m["tokens_per_second"] = _rate(row["eval_count"], row["eval_duration_ms"])
    m["prompt_tokens_per_second"] = _rate(row["prompt_eval_count"], row["prompt_eval_duration_ms"])
    return m


def _task_totals(conn: sqlite3.Connection, task_id: str) -> dict[str, Any]:
    r = conn.execute("""SELECT COUNT(*) n, SUM(eval_count) gen, SUM(prompt_eval_count) rd,
                        SUM(eval_duration_ms) ms FROM turns
                        WHERE task_id=? AND role='assistant' AND eval_count IS NOT NULL""",
                     (task_id,)).fetchone()
    return {"answers": r["n"], "tokens_generated": r["gen"] or 0, "tokens_read": r["rd"] or 0,
            "tokens_per_second": _rate(r["gen"], r["ms"])}


def _wait(task_id: str, seconds: Any) -> None:
    """Block until the task finishes or `seconds` pass (0 = return at once)."""
    try:
        limit = min(max(float(seconds or 0), 0), 900)
    except (TypeError, ValueError):
        raise ActionError("wait must be a number of seconds (0-900)")
    end = time.monotonic() + limit
    while time.monotonic() < end:
        with db() as conn:
            st = conn.execute("SELECT status FROM tasks WHERE task_id=?", (task_id,)).fetchone()
        if st is None or st["status"] in FINISHED:
            return
        time.sleep(0.5)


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
        task_id = create_task(conn, p["prompt"], model, options, title=p.get("title"))
    worker.enqueue(task_id)
    if p.get("wait"):
        _wait(task_id, p["wait"])
        return status({"task_id": task_id})
    return {"ok": True, "task_id": task_id, "status": "queued", "model": model,
            "options": options,
            "message": "Task persisted and queued. Poll action=status with this task_id "
                       "(or pass wait=seconds to get the answer in this call)."}


DIGEST_SYSTEM = """You read files for a coding agent so that it does not have to read them itself.
Answer the agent's question from the files given, briefly and exactly: quote the lines that
matter with their line numbers (as `path:line`), names and values verbatim. For a test or build
log: list only what failed, each with its error message and the file and line it points to,
then the counts. Say plainly when the files do not hold the answer. Do not invent anything."""


def _numbered(text: str) -> str:
    return "\n".join(f"{i}: {line}" for i, line in enumerate(text.splitlines(), 1))


def digest(p: dict[str, Any]) -> dict[str, Any]:
    """The local model reads files (read-only, allowed folders) and answers a question about them."""
    paths = p.get("paths") or []
    if isinstance(paths, str):
        paths = [x.strip() for x in re.split(r"[\n;]", paths) if x.strip()]
    if p.get("path"):
        paths = [p["path"], *paths]
    if not paths:
        raise ActionError("digest needs path or paths")
    got = files.read(paths, p.get("lines"))
    body = "\n\n".join(f"=== {f['path']} ===\n{_numbered(f['text'])}" for f in got)
    prompt = f"QUESTION: {p['question']}\n\nFILES:\n{body}\n\nQUESTION (again): {p['question']}"
    chars = sum(f["chars"] for f in got)
    model = p.get("model") or os.getenv("OLLAMA_DIGEST_MODEL", "qwen2.5-coder:7b")
    options = ollama_api.resolve_options(p, {"num_predict": 800, "temperature": 0.1})
    if p.get("num_ctx") is None:  # (the whole prompt must fit, or Ollama silently cuts its start)
        need = len(prompt) // 3 + options["num_predict"] + 256
        options["num_ctx"] = min(max(4096, 1 << (need - 1).bit_length()), 32768)
    with db() as conn:
        task_id = create_task(conn, prompt, model, options, kind="digest", system=DIGEST_SYSTEM,
                              title=p.get("title") or f"digest: {p['question'][:80]}",
                              source_chars=chars)
    worker.enqueue(task_id)
    _wait(task_id, 300 if p.get("wait") is None else p["wait"])
    out = status({"task_id": task_id})
    out["read"] = [{"path": f["path"], "chars": f["chars"]} for f in got]
    if len(prompt) // 3 > 32768:
        out.setdefault("warnings", []).append("the files may be longer than the model's context")
    return out


def stats(p: dict[str, Any]) -> dict[str, Any]:
    """What the local model did: answers, tokens generated and read, speed, by model and kind,
    and the tokens it saved the agents (generated = not written by them; digests = files not read)."""
    where, args = "WHERE u.role='assistant' AND u.eval_count IS NOT NULL", []
    if p.get("days") is not None:
        try:
            days = float(p["days"])
        except (TypeError, ValueError):
            raise ActionError("days must be a number")
        from datetime import datetime, timedelta, timezone
        where += " AND u.created_at >= ?"
        args.append((datetime.now(timezone.utc) - timedelta(days=days)).isoformat())
    q = f"""SELECT {{key}} k, COUNT(*) n, SUM(u.eval_count) gen, SUM(u.prompt_eval_count) rd,
                   SUM(u.eval_duration_ms) ms, SUM(u.prompt_eval_duration_ms) pms,
                   SUM(u.total_duration_ms) tms
            FROM turns u JOIN tasks t ON t.task_id=u.task_id {where} GROUP BY k ORDER BY gen DESC"""

    def rows(conn, key):
        return [{"name": r["k"], "answers": r["n"], "tokens_generated": r["gen"] or 0,
                 "tokens_read": r["rd"] or 0, "tokens_per_second": _rate(r["gen"], r["ms"]),
                 "prompt_tokens_per_second": _rate(r["rd"], r["pms"]),
                 "busy_s": round((r["tms"] or 0) / 1000, 1)}
                for r in conn.execute(q.format(key=key), args)]

    with db() as conn:
        total = rows(conn, "'all'")
        by_model, by_kind = rows(conn, "u.model"), rows(conn, "t.kind")
        dg = conn.execute(f"""SELECT SUM(t.source_chars) c, SUM(u.eval_count) g FROM turns u
                              JOIN tasks t ON t.task_id=u.task_id {where} AND t.kind='digest'""",
                          args).fetchone()
        recent = [{"title": r["title"], "kind": r["kind"], "model": r["model"],
                   "tokens_generated": r["eval_count"],
                   "tokens_per_second": _rate(r["eval_count"], r["eval_duration_ms"]),
                   "at": r["created_at"]}
                  for r in conn.execute(f"""SELECT t.title, t.kind, u.model, u.eval_count,
                                            u.eval_duration_ms, u.created_at FROM turns u
                                            JOIN tasks t ON t.task_id=u.task_id {where}
                                            ORDER BY u.turn_id DESC LIMIT 10""", args)]
        plan_runs = testplans.run_counts(conn, args[0] if args else None)
    all_ = total[0] if total else {"answers": 0, "tokens_generated": 0, "tokens_read": 0,
                                   "tokens_per_second": None, "busy_s": 0}
    not_read = max(((dg["c"] or 0) // CHARS_PER_TOKEN) - (dg["g"] or 0), 0)
    saved = {"output_tokens": all_["tokens_generated"], "input_tokens_not_read": not_read}
    price_out, price_in = os.getenv("OLLAMA_MCP_PRICE_OUT"), os.getenv("OLLAMA_MCP_PRICE_IN")
    if price_out and price_in:  # (per million tokens, as the agents' model is billed: set by the user)
        saved["usd"] = round(saved["output_tokens"] / 1e6 * float(price_out)
                             + not_read / 1e6 * float(price_in), 2)
    return {"ok": True, "days": p.get("days"), "total": all_, "saved_estimate": saved,
            "by_model": by_model, "by_kind": by_kind, "recent": recent,
            "testplan_runs": plan_runs}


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
        totals = _task_totals(conn, row["task_id"])
    return {
        "ok": True, "task_id": row["task_id"], "model": row["model"],
        "status": row["status"], "created_at": row["created_at"],
        "updated_at": row["updated_at"], "error": row["error"],
        "last_response": row["last_response"],
        "kind": row["kind"], "plan_id": row["plan_id"], "chunk_id": row["chunk_id"],
        "options": loads(row["options"]),
        "cancel_requested": bool(row["cancel_requested"]),
        "queue_position": position,
        "title": row["title"],
        "last_metrics": _metrics(last),
        "task_totals": totals,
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

