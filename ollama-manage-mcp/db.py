"""SQLite persistence: connection helper, schema and migrations.

The database path is read from the environment on every connection, so tests can
point OLLAMA_MCP_DATA_DIR at a temporary directory.
"""
from __future__ import annotations

import json
import logging
import os
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

log = logging.getLogger("ollama-manage")

SCHEMA_VERSION = 4
_migrated: set[str] = set()
_migrate_lock = threading.Lock()


class ActionError(Exception):
    """A user-facing error: returned as {"ok": false, "error": ...}."""


def data_dir() -> Path:
    return Path(os.getenv(
        "OLLAMA_MCP_DATA_DIR", str(Path.home() / ".ollama-manage-mcp")
    )).expanduser()


def db_path() -> Path:
    return data_dir() / "orchestrator.sqlite3"


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def loads(text: str | None, default: Any = None) -> Any:
    if not text:
        return default
    try:
        return json.loads(text)
    except ValueError:
        return default


@contextmanager
def db() -> Iterator[sqlite3.Connection]:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=20)
    conn.row_factory = sqlite3.Row
    try:
        key = str(path.resolve())
        if key not in _migrated:
            with _migrate_lock:
                if key not in _migrated:
                    migrate(conn)
                    conn.commit()
                    _migrated.add(key)
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


# Version 0: the original prototype schema (kept verbatim so old databases match).
V0_STATEMENTS = [
    """CREATE TABLE IF NOT EXISTS tasks (
        task_id TEXT PRIMARY KEY,
        model TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        error TEXT,
        last_response TEXT
    )""",
    """CREATE TABLE IF NOT EXISTS turns (
        turn_id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(task_id) REFERENCES tasks(task_id)
    )""",
    "CREATE INDEX IF NOT EXISTS idx_turns_task ON turns(task_id, turn_id)",
]

V1_COLUMNS = {
    "tasks": [
        ("kind", "TEXT NOT NULL DEFAULT 'task'"),      # task | chunk | propose
        ("options", "TEXT"),                            # JSON: num_predict, temperature, num_ctx
        ("plan_id", "INTEGER"),
        ("chunk_id", "INTEGER"),
        ("cancel_requested", "INTEGER NOT NULL DEFAULT 0"),
    ],
    "turns": [
        ("model", "TEXT"),
        ("eval_count", "INTEGER"),
        ("prompt_eval_count", "INTEGER"),
        ("total_duration_ms", "REAL"),
        ("eval_duration_ms", "REAL"),
    ],
}

V1_STATEMENTS = [
    """CREATE TABLE IF NOT EXISTS plans (
        plan_id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        goal TEXT NOT NULL,
        context TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        notes TEXT,
        auto_accept INTEGER NOT NULL DEFAULT 0,
        proposal TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS chunks (
        chunk_id INTEGER PRIMARY KEY AUTOINCREMENT,
        plan_id INTEGER NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        title TEXT NOT NULL,
        instructions TEXT NOT NULL DEFAULT '',
        acceptance TEXT NOT NULL DEFAULT '',
        depends_on TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'todo',
        assignee TEXT NOT NULL DEFAULT 'ollama',
        notes TEXT,
        result_summary TEXT,
        task_id TEXT,
        source TEXT NOT NULL DEFAULT 'planner',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(plan_id) REFERENCES plans(plan_id)
    )""",
    "CREATE INDEX IF NOT EXISTS idx_chunks_plan ON chunks(plan_id, position, chunk_id)",
    """CREATE TABLE IF NOT EXISTS reviews (
        review_id INTEGER PRIMARY KEY AUTOINCREMENT,
        chunk_id INTEGER NOT NULL,
        task_id TEXT,
        verdict TEXT NOT NULL,
        feedback TEXT,
        reviewer TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY(chunk_id) REFERENCES chunks(chunk_id)
    )""",
    "CREATE INDEX IF NOT EXISTS idx_tasks_chunk ON tasks(chunk_id)",
]

# Version 2: a default model per plan and per chunk (NULL = fall back to the next level).
V2_COLUMNS = {
    "plans": [("model", "TEXT")],
    "chunks": [("model", "TEXT")],
}


# Version 3: the task's purpose (title), what a digest read (source_chars), and the timings
# for speed (prompt reading, model loading).
V3_COLUMNS = {
    "tasks": [("title", "TEXT"), ("source_chars", "INTEGER")],
    "turns": [("prompt_eval_duration_ms", "REAL"), ("load_duration_ms", "REAL")],
}


# Version 4: test-plan runs (testplans.py: no model; the commands of a plan's How to test).
V4_STATEMENTS = [
    """CREATE TABLE IF NOT EXISTS testplan_runs (
        run_id INTEGER PRIMARY KEY AUTOINCREMENT,
        plan TEXT NOT NULL,
        sha TEXT,
        head TEXT,
        worktree TEXT,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        duration_s REAL,
        results TEXT,
        totals TEXT
    )""",
    "CREATE INDEX IF NOT EXISTS idx_testplan_runs_plan ON testplan_runs(plan, run_id)",
]


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}


def migrate(conn: sqlite3.Connection) -> None:
    """Bring any database (new, prototype v0, or current) to SCHEMA_VERSION.

    Every step is idempotent: existing tasks and turns are kept.
    """
    version = conn.execute("PRAGMA user_version").fetchone()[0]
    for stmt in V0_STATEMENTS:
        conn.execute(stmt)
    if version < 1:
        _add_columns(conn, V1_COLUMNS)
        for stmt in V1_STATEMENTS:
            conn.execute(stmt)
    if version < 2:
        _add_columns(conn, V2_COLUMNS)
    if version < 3:
        _add_columns(conn, V3_COLUMNS)
    if version < 4:
        for stmt in V4_STATEMENTS:
            conn.execute(stmt)
    if version < SCHEMA_VERSION:
        conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        log.info("database migrated from schema v%s to v%s", version, SCHEMA_VERSION)


def _add_columns(conn: sqlite3.Connection, spec: dict[str, list[tuple[str, str]]]) -> None:
    for table, columns in spec.items():
        existing = _columns(conn, table)
        for name, decl in columns:
            if name not in existing:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {decl}")
