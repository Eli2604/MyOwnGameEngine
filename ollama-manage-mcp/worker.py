"""Serial background worker: one Ollama request at a time (one local GPU).

Tasks are always committed to SQLite *before* their id is queued; the worker
re-reads the row and skips anything that is no longer 'queued'.
"""
from __future__ import annotations

import queue
import threading

import memory
import ollama_api
from db import db, dumps, loads, log, now

jobs: "queue.Queue[str]" = queue.Queue()
autostart = True          # tests set this to False and call drain() instead
_started = False
_lock = threading.Lock()


def enqueue(task_id: str) -> None:
    jobs.put(task_id)


def recover() -> None:
    """After a restart: requeue interrupted work, honour pending cancels."""
    with db() as conn:
        stamp = now()
        conn.execute("""UPDATE tasks SET status='cancelled', updated_at=?, cancel_requested=0
                        WHERE status='running' AND cancel_requested=1""", (stamp,))
        conn.execute("""UPDATE tasks SET status='queued', updated_at=?
                        WHERE status IN ('queued', 'running')""", (stamp,))
        conn.execute("""UPDATE chunks SET status='queued', updated_at=?
                        WHERE status='running'""", (stamp,))
        rows = conn.execute(
            "SELECT task_id FROM tasks WHERE status='queued' ORDER BY created_at").fetchall()
    for row in rows:
        enqueue(row["task_id"])


def start() -> None:
    global _started
    if not autostart:
        return
    with _lock:
        if _started:
            return
        recover()
        threading.Thread(target=_run, name="ollama-task-worker", daemon=True).start()
        _started = True


def _set_chunk(conn, chunk_id, status: str, note: str | None = None) -> None:
    if chunk_id is None:
        return
    conn.execute("UPDATE chunks SET status=?, updated_at=? WHERE chunk_id=?",
                 (status, now(), chunk_id))
    if note:
        conn.execute("""UPDATE chunks SET notes = TRIM(COALESCE(notes, '') || char(10) || ?)
                        WHERE chunk_id=?""", (note, chunk_id))


def process(task_id: str) -> None:
    import plans  # late import: plans -> tasks -> worker

    with db() as conn:
        row = conn.execute("SELECT * FROM tasks WHERE task_id=?", (task_id,)).fetchone()
        if row is None or row["status"] != "queued":
            return
        conn.execute("UPDATE tasks SET status='running', updated_at=?, error=NULL WHERE task_id=?",
                     (now(), task_id))
        _set_chunk(conn, row["chunk_id"], "running")
        turns = conn.execute(
            "SELECT role, content FROM turns WHERE task_id=? ORDER BY turn_id", (task_id,)
        ).fetchall()
    messages = [{"role": t["role"], "content": t["content"]} for t in turns]
    options = loads(row["options"]) or ollama_api.resolve_options({})
    fmt = "json" if row["kind"] == "propose" else None

    # (the memory guard: a model that does not fit in free RAM is swapped for a smaller fallback)
    model, note = memory.fit_model(row["model"])
    if model != row["model"] or note:
        with db() as conn:
            conn.execute("UPDATE tasks SET model=?, updated_at=? WHERE task_id=?",
                         (model, now(), task_id))
            if note:
                _set_chunk(conn, row["chunk_id"], "running", note)
        log.info("task %s: %s", task_id, note)

    try:
        out = ollama_api.chat(model, messages, options, fmt)
        error = None
    except Exception as exc:  # network errors, HTTP 4xx/5xx, timeouts
        out, error = None, f"{type(exc).__name__}: {exc}"

    with db() as conn:
        stamp = now()
        cancelled = conn.execute(
            "SELECT cancel_requested FROM tasks WHERE task_id=?", (task_id,)).fetchone()[0]
        if cancelled:
            conn.execute("""UPDATE tasks SET status='cancelled', cancel_requested=0, updated_at=?
                            WHERE task_id=?""", (stamp, task_id))
            _set_chunk(conn, row["chunk_id"], "todo", f"task {task_id} cancelled; result discarded")
            return
        if error is not None:
            conn.execute("UPDATE tasks SET status='error', error=?, updated_at=? WHERE task_id=?",
                         (error, stamp, task_id))
            _set_chunk(conn, row["chunk_id"], "failed")
            if row["kind"] == "propose":
                plans.on_proposal_failed(conn, row, error)
            return
        answer, metrics = out["content"], out.get("metrics") or {}
        conn.execute("""INSERT INTO turns(task_id, role, content, created_at, model, eval_count,
                            prompt_eval_count, total_duration_ms, eval_duration_ms,
                            prompt_eval_duration_ms, load_duration_ms)
                        VALUES(?,?,?,?,?,?,?,?,?,?,?)""",
                     (task_id, "assistant", answer, stamp, model,
                      metrics.get("eval_count"), metrics.get("prompt_eval_count"),
                      metrics.get("total_duration_ms"), metrics.get("eval_duration_ms"),
                      metrics.get("prompt_eval_duration_ms"), metrics.get("load_duration_ms")))
        conn.execute("""UPDATE tasks SET status='completed', error=NULL, last_response=?,
                        updated_at=? WHERE task_id=?""", (answer, stamp, task_id))
        try:
            plans.on_task_completed(conn, row, answer)
        except Exception as exc:  # never leave the task half-done because of a hook
            log.exception("post-processing failed for task %s", task_id)
            conn.execute("UPDATE tasks SET error=? WHERE task_id=?",
                         (f"post-processing failed: {type(exc).__name__}: {exc}", task_id))
    log.info("task %s completed: %s", task_id, dumps(metrics))


def drain() -> int:
    """Process every queued job synchronously (tests / smoke runs). Returns the count."""
    count = 0
    while True:
        try:
            task_id = jobs.get_nowait()
        except queue.Empty:
            return count
        try:
            process(task_id)
            count += 1
        finally:
            jobs.task_done()


def _run() -> None:
    while True:
        task_id = jobs.get()
        try:
            process(task_id)
        except Exception:
            log.exception("worker failed on task %s", task_id)
        finally:
            jobs.task_done()
