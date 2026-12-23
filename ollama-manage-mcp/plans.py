"""Plans and chunks: a planner (Claude, Copilot, Freebuff) splits a goal into chunks
that run on the local model, reviews the results and follows up.
"""
from __future__ import annotations

import json
import re
import sqlite3
from typing import Any

import ollama_api
import worker
from db import ActionError, db, dumps, loads, log, now
from tasks import ACTIVE, create_task, requeue_with_feedback

PLAN_STATUSES = ("draft", "active", "done", "cancelled")
# 'proposed' = a draft chunk from plan_propose, waiting for the planner to accept it.
CHUNK_STATUSES = ("proposed", "todo", "ready", "queued", "running", "review",
                  "done", "failed", "blocked")
RUNNABLE = ("todo", "ready")
ASSIGNEES = ("ollama", "claude", "copilot", "freebuff", "human")
MAX_CHUNKS = 30
EXCERPT = 600

CHUNK_SYSTEM_PROMPT = """You are a local coding model executing ONE chunk of a larger plan made by a
planner agent. Do only this chunk. You cannot run commands or edit files: deliver code, diffs,
file contents or exact commands as text, and state assumptions. Never claim you ran or tested
anything. Check your answer against the acceptance criteria. End your answer with a single line
that starts with "SUMMARY:" and states in one or two sentences what you delivered."""

PROPOSE_SYSTEM_PROMPT = """You are a planning assistant. Split the goal into small, independent,
verifiable chunks that a local coding model can do one at a time without running anything.
Reply with JSON ONLY, no prose, in exactly this shape:
{"chunks": [{"title": "short imperative title",
             "instructions": "what to produce, concretely",
             "acceptance": "how a reviewer checks it is done",
             "depends_on": [1],
             "assignee": "ollama"}]}
depends_on lists the 1-based positions of EARLIER chunks this one needs (use [] if none).
assignee is one of: ollama, claude, copilot, freebuff, human (use "human" for steps needing
real execution, credentials or decisions)."""


# ---------------------------------------------------------------- helpers

def _text(value: Any, limit: int) -> str:
    if value is None:
        return ""
    if isinstance(value, (list, tuple)):
        value = "\n".join(f"- {_text(v, limit)}" for v in value if v not in (None, ""))
    elif isinstance(value, dict):
        value = json.dumps(value, ensure_ascii=False)
    return str(value).strip()[:limit]


def excerpt(text: str | None, limit: int = EXCERPT) -> str:
    text = (text or "").strip()
    return text if len(text) <= limit else text[:limit].rstrip() + " ..."


def summary_of(answer: str) -> str:
    """The model's 'SUMMARY:' line if present, else an excerpt of the answer."""
    matches = re.findall(r"^\W*SUMMARY\W*:?\s*(.+)$", answer or "", flags=re.I | re.M)
    return matches[-1].strip()[:1000] if matches else excerpt(answer, 400)


def parse_id_list(value: Any, name: str) -> list[int]:
    if value is None or value == "":
        return []
    if isinstance(value, str):
        stripped = value.strip()
        try:
            value = json.loads(stripped) if stripped.startswith("[") else \
                [v for v in re.split(r"[,\s]+", stripped) if v]
        except ValueError:
            raise ActionError(f"{name} must be a list of integers, e.g. [1, 2]")
    if isinstance(value, int):
        value = [value]
    try:
        return [int(v) for v in value]
    except (TypeError, ValueError):
        raise ActionError(f"{name} must be a list of integers, e.g. [1, 2]")


def parse_clear(p: dict[str, Any], allowed: tuple[str, ...], what: str) -> list[str]:
    """The fields listed in clear=[...]: each must be clearable here and not also given a value."""
    value = p.get("clear")
    if value is None or value == "" or value == []:
        return []
    if isinstance(value, str):
        stripped = value.strip()
        try:
            value = json.loads(stripped) if stripped.startswith("[") else \
                [v for v in re.split(r"[,\s]+", stripped) if v]
        except ValueError:
            raise ActionError("clear must be a list of field names, e.g. [\"notes\"]")
    if not isinstance(value, (list, tuple)):
        raise ActionError("clear must be a list of field names, e.g. [\"notes\"]")
    names = list(dict.fromkeys(str(v).strip().lower() for v in value))
    unknown = [n for n in names if n not in allowed]
    if unknown:
        raise ActionError(f"clear: cannot clear {', '.join(unknown)} on a {what}; "
                          f"clearable: {', '.join(allowed)}")
    both = [n for n in names if p.get(n) is not None]
    if both:
        raise ActionError(f"clear: {', '.join(both)} given a value and listed in clear")
    return names


def get_plan(conn: sqlite3.Connection, plan_id: Any) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM plans WHERE plan_id=?", (int(plan_id),)).fetchone()
    if row is None:
        raise ActionError(f"unknown plan_id {plan_id}")
    return row


def get_chunk(conn: sqlite3.Connection, chunk_id: Any) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM chunks WHERE chunk_id=?", (int(chunk_id),)).fetchone()
    if row is None:
        raise ActionError(f"unknown chunk_id {chunk_id}")
    return row


def chunk_dict(row: sqlite3.Row, task_status: str | None = None) -> dict[str, Any]:
    data = {k: row[k] for k in row.keys()}
    data["depends_on"] = loads(row["depends_on"], [])
    if task_status is not None:
        data["task_status"] = task_status
    return data


def plan_dict(row: sqlite3.Row) -> dict[str, Any]:
    data = {k: row[k] for k in row.keys()}
    data["auto_accept"] = bool(row["auto_accept"])
    data["proposal"] = loads(row["proposal"])
    return data


def _chunks(conn: sqlite3.Connection, plan_id: int) -> list[sqlite3.Row]:
    return conn.execute("""SELECT c.*, t.status AS task_status FROM chunks c
                           LEFT JOIN tasks t ON t.task_id = c.task_id
                           WHERE c.plan_id=? ORDER BY c.position, c.chunk_id""",
                        (plan_id,)).fetchall()


def _counts(rows: list[sqlite3.Row]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for r in rows:
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    counts["total"] = len(rows)
    return counts


def _validate_status(value: str, allowed: tuple[str, ...], name: str) -> str:
    value = value.strip().lower()
    if value not in allowed:
        raise ActionError(f"invalid {name} '{value}'; allowed: {', '.join(allowed)}")
    return value


def _check_deps(conn: sqlite3.Connection, plan_id: int, chunk_id: int | None,
                deps: list[int]) -> list[int]:
    """Deps must be chunks of the same plan, not the chunk itself, and create no cycle."""
    deps = list(dict.fromkeys(deps))
    graph = {r["chunk_id"]: loads(r["depends_on"], []) for r in
             conn.execute("SELECT chunk_id, depends_on FROM chunks WHERE plan_id=?", (plan_id,))}
    for dep in deps:
        if dep not in graph:
            raise ActionError(f"depends_on: chunk {dep} is not part of plan {plan_id}")
        if dep == chunk_id:
            raise ActionError("depends_on: a chunk cannot depend on itself")
    if chunk_id is not None:
        graph[chunk_id] = deps
        seen, stack = set(), list(deps)
        while stack:
            node = stack.pop()
            if node == chunk_id:
                raise ActionError("depends_on would create a dependency cycle")
            if node not in seen:
                seen.add(node)
                stack.extend(graph.get(node, []))
    return deps


def _next_position(conn: sqlite3.Connection, plan_id: int) -> int:
    return conn.execute("SELECT COALESCE(MAX(position), 0) + 1 FROM chunks WHERE plan_id=?",
                        (plan_id,)).fetchone()[0]


# ---------------------------------------------------------------- chunk lists (planner or model)

def parse_json_loose(text: str) -> Any:
    """Parse JSON from a model answer: strips <think> blocks, code fences, prose, trailing commas."""
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S).strip()
    fence = re.search(r"```(?:json)?\s*(.*?)```", text, flags=re.S)
    candidates = [fence.group(1)] if fence else []
    candidates.append(text)
    for cand in candidates:
        starts = [i for i in (cand.find("{"), cand.find("[")) if i >= 0]
        if not starts:
            continue
        start = min(starts)
        end = max(cand.rfind("}"), cand.rfind("]"))
        body = cand[start:end + 1]
        for attempt in (body, re.sub(r",\s*([}\]])", r"\1", body)):
            try:
                return json.loads(attempt)
            except ValueError:
                continue
    raise ValueError("no parseable JSON object or array found")


def normalize_chunk_list(data: Any, limit: int = MAX_CHUNKS) -> tuple[list[dict], list[str]]:
    """Validate a chunk list. depends_on holds 1-based positions (or titles) of EARLIER items."""
    warnings: list[str] = []
    if isinstance(data, str):
        data = parse_json_loose(data)
    if isinstance(data, dict):
        lists = [data.get(k) for k in ("chunks", "steps", "tasks", "plan")]
        lists += [v for v in data.values() if isinstance(v, list)]
        data = next((v for v in lists if isinstance(v, list)), None)
        if data is None:
            raise ValueError("expected a JSON list of chunks or {\"chunks\": [...]}")
    if not isinstance(data, list):
        raise ValueError("expected a JSON list of chunks")
    if len(data) > limit:
        warnings.append(f"only the first {limit} of {len(data)} chunks were kept")
        data = data[:limit]
    out: list[dict] = []
    titles: dict[str, int] = {}
    for index, item in enumerate(data, start=1):
        if isinstance(item, str):
            item = {"title": item, "instructions": item}
        if not isinstance(item, dict):
            warnings.append(f"item {index} ignored: not an object")
            continue
        title = _text(item.get("title") or item.get("name") or item.get("step"), 200)
        instructions = _text(item.get("instructions") or item.get("description")
                             or item.get("details") or item.get("task"), 8000)
        if not title and not instructions:
            warnings.append(f"item {index} ignored: no title or instructions")
            continue
        title = title or excerpt(instructions, 80)
        acceptance = _text(item.get("acceptance") or item.get("acceptance_criteria")
                           or item.get("criteria") or item.get("done_when"), 4000)
        assignee = str(item.get("assignee") or "ollama").strip().lower()
        if assignee not in ASSIGNEES:
            warnings.append(f"chunk '{title}': unknown assignee '{assignee}', using ollama")
            assignee = "ollama"
        raw = item.get("depends_on") or item.get("dependencies") or []
        if isinstance(raw, str):
            raw = [part for part in re.split(r"\s*,\s*", raw.strip()) if part]
        raw = raw if isinstance(raw, list) else [raw]
        position = len(out) + 1
        deps: list[int] = []
        for dep in raw:
            ref = None
            if isinstance(dep, (int, float)) or (isinstance(dep, str) and dep.strip().isdigit()):
                ref = int(dep)
            elif isinstance(dep, str):
                ref = titles.get(dep.strip().lower())
            if ref is not None and 1 <= ref < position:
                deps.append(ref)
            else:
                warnings.append(f"chunk {position} '{title}': dependency {dep!r} dropped "
                                f"(must name an earlier chunk)")
        titles[title.lower()] = position
        out.append({"title": title, "instructions": instructions, "acceptance": acceptance,
                    "assignee": assignee, "depends_on": sorted(set(deps))})
    if not out:
        raise ValueError("no usable chunks in the list")
    return out, warnings


def insert_chunk_list(conn: sqlite3.Connection, plan_id: int, items: list[dict],
                      status: str, source: str) -> list[int]:
    ids: list[int] = []
    position = _next_position(conn, plan_id)
    stamp = now()
    for offset, item in enumerate(items):
        deps = [ids[p - 1] for p in item["depends_on"]]
        cur = conn.execute("""INSERT INTO chunks(plan_id, position, title, instructions, acceptance,
                                  depends_on, status, assignee, source, created_at, updated_at)
                              VALUES(?,?,?,?,?,?,?,?,?,?,?)""",
                           (plan_id, position + offset, item["title"], item["instructions"],
                            item["acceptance"], dumps(deps), status, item["assignee"], source,
                            stamp, stamp))
        ids.append(cur.lastrowid)
    return ids


# ---------------------------------------------------------------- worker hooks

def on_task_completed(conn: sqlite3.Connection, task: sqlite3.Row, answer: str) -> None:
    if task["kind"] == "chunk" and task["chunk_id"] is not None:
        chunk = conn.execute("""SELECT c.chunk_id, c.task_id, p.auto_accept FROM chunks c
                                JOIN plans p ON p.plan_id=c.plan_id WHERE c.chunk_id=?""",
                             (task["chunk_id"],)).fetchone()
        if chunk is None or chunk["task_id"] != task["task_id"]:
            return  # the chunk was re-run with another task meanwhile
        new_status = "done" if chunk["auto_accept"] else "review"
        conn.execute("UPDATE chunks SET status=?, result_summary=?, updated_at=? WHERE chunk_id=?",
                     (new_status, summary_of(answer), now(), chunk["chunk_id"]))
    elif task["kind"] == "propose" and task["plan_id"] is not None:
        _store_proposal(conn, task, answer)


def on_proposal_failed(conn: sqlite3.Connection, task: sqlite3.Row, error: str) -> None:
    proposal = {"task_id": task["task_id"], "status": "error", "error": error}
    conn.execute("UPDATE plans SET proposal=?, updated_at=? WHERE plan_id=?",
                 (dumps(proposal), now(), task["plan_id"]))


def _store_proposal(conn: sqlite3.Connection, task: sqlite3.Row, answer: str) -> None:
    proposal: dict[str, Any] = {"task_id": task["task_id"], "status": "parsed"}
    try:
        items, warnings = normalize_chunk_list(parse_json_loose(answer))
    except ValueError as exc:
        proposal.update(status="invalid", error=f"model output was not a usable chunk list: {exc}",
                        hint="use action=feedback on the task_id to ask for valid JSON, "
                             "or add chunks yourself with chunk_add")
        log.warning("proposal for plan %s unusable: %s", task["plan_id"], exc)
    else:
        # A new proposal replaces earlier un-accepted drafts; accepted chunks are kept.
        conn.execute("DELETE FROM chunks WHERE plan_id=? AND status='proposed'", (task["plan_id"],))
        ids = insert_chunk_list(conn, task["plan_id"], items, "proposed", "ollama")
        proposal.update(chunk_ids=ids, warnings=warnings)
    conn.execute("UPDATE plans SET proposal=?, updated_at=? WHERE plan_id=?",
                 (dumps(proposal), now(), task["plan_id"]))


# ---------------------------------------------------------------- plan actions

def plan_create(p: dict[str, Any]) -> dict[str, Any]:
    items, warnings = [], []
    if p.get("chunks") is not None:
        try:
            items, warnings = normalize_chunk_list(p["chunks"])
        except ValueError as exc:
            raise ActionError(f"chunks: {exc}")
    stamp = now()
    with db() as conn:
        cur = conn.execute("""INSERT INTO plans(title, goal, context, status, notes, auto_accept,
                                  model, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?)""",
                           (p["title"], p["goal"], p.get("context"), "draft", p.get("notes"),
                            int(bool(p.get("auto_accept"))), p.get("model"), stamp, stamp))
        plan_id = cur.lastrowid
        ids = insert_chunk_list(conn, plan_id, items, "todo", "planner") if items else []
    return {"ok": True, "plan_id": plan_id, "status": "draft", "chunk_ids": ids,
            "warnings": warnings,
            "next": "plan_propose to get draft chunks from the local model, or chunk_add"}


def plan_list(p: dict[str, Any]) -> dict[str, Any]:
    sql, args = "SELECT * FROM plans", []
    if p.get("status"):
        sql += " WHERE status=?"
        args.append(_validate_status(p["status"], PLAN_STATUSES, "plan status"))
    sql += " ORDER BY plan_id DESC LIMIT ?"
    args.append(int(p.get("limit") or 50))
    with db() as conn:
        plans = []
        for row in conn.execute(sql, args).fetchall():
            counts = _counts(_chunks(conn, row["plan_id"]))
            plans.append({"plan_id": row["plan_id"], "title": row["title"],
                          "status": row["status"], "updated_at": row["updated_at"],
                          "chunks": counts})
    return {"ok": True, "plans": plans}


def plan_get(p: dict[str, Any]) -> dict[str, Any]:
    with db() as conn:
        plan = get_plan(conn, p["plan_id"])
        rows = _chunks(conn, plan["plan_id"])
    return {"ok": True, "plan": plan_dict(plan), "progress": _counts(rows),
            "chunks": [chunk_dict(r) for r in rows]}


def plan_update(p: dict[str, Any]) -> dict[str, Any]:
    fields: dict[str, Any] = {}
    if p.get("status"):
        fields["status"] = _validate_status(p["status"], PLAN_STATUSES, "plan status")
    for name in ("title", "goal", "context", "notes", "model"):
        if p.get(name) is not None:
            fields[name] = p[name]
    for name in parse_clear(p, ("notes", "context", "model"), "plan"):
        fields[name] = None
    if p.get("auto_accept") is not None:
        fields["auto_accept"] = int(bool(p["auto_accept"]))
    if not fields:
        raise ActionError("nothing to update: give status, notes, title, goal, context, "
                          "model, clear or auto_accept")
    with db() as conn:
        plan = get_plan(conn, p["plan_id"])
        sets = ", ".join(f"{k}=?" for k in fields)
        conn.execute(f"UPDATE plans SET {sets}, updated_at=? WHERE plan_id=?",
                     (*fields.values(), now(), plan["plan_id"]))
    return {"ok": True, "plan_id": plan["plan_id"], "updated": sorted(fields)}


def resolve_model(p: dict[str, Any], chunk: sqlite3.Row | None = None,
                  plan: sqlite3.Row | None = None) -> tuple[str, str]:
    """The model to run with, and where it came from: the call's own model, then the chunk's
    default model, then the plan's, then the server's OLLAMA_MODEL."""
    if p.get("model"):
        return p["model"], "given"
    for source, row in (("chunk", chunk), ("plan", plan)):
        if row is not None and row["model"]:
            return row["model"], source
    return ollama_api.DEFAULT_MODEL, "server"


def plan_propose(p: dict[str, Any]) -> dict[str, Any]:
    max_chunks = max(1, min(int(p.get("max_chunks") or 8), MAX_CHUNKS))
    with db() as conn:
        plan = get_plan(conn, p["plan_id"])
        model, _ = resolve_model(p, plan=plan)
        if plan["status"] in ("done", "cancelled"):
            raise ActionError(f"plan is {plan['status']}")
        busy = conn.execute("""SELECT task_id FROM tasks WHERE plan_id=? AND kind='propose'
                               AND status IN ('queued','running')""",
                            (plan["plan_id"],)).fetchone()
        if busy:
            raise ActionError(f"a proposal is already in progress: task {busy['task_id']}")
        existing = [r for r in _chunks(conn, plan["plan_id"]) if r["status"] != "proposed"]
        prompt = [f"# Goal\n{plan['goal']}"]
        if plan["context"]:
            prompt.append(f"# Context\n{plan['context']}")
        if existing:
            prompt.append("# Chunks that already exist (do not repeat them)\n" + "\n".join(
                f"- {r['title']} [{r['status']}]" for r in existing))
        if p.get("prompt"):
            prompt.append(f"# Extra guidance from the planner\n{p['prompt']}")
        prompt.append(f"Propose at most {max_chunks} chunks. JSON only.")
        options = ollama_api.resolve_options(p)
        task_id = create_task(conn, "\n\n".join(prompt), model, options, kind="propose",
                              system=PROPOSE_SYSTEM_PROMPT, plan_id=plan["plan_id"])
        conn.execute("UPDATE plans SET proposal=?, updated_at=? WHERE plan_id=?",
                     (dumps({"task_id": task_id, "status": "pending"}), now(), plan["plan_id"]))
    worker.enqueue(task_id)
    return {"ok": True, "plan_id": plan["plan_id"], "task_id": task_id, "status": "queued",
            "next": "poll status with task_id; when completed, plan_get shows the 'proposed' "
                    "chunks; accept them with plan_accept (or edit with chunk_update)"}


def plan_accept(p: dict[str, Any]) -> dict[str, Any]:
    with db() as conn:
        plan = get_plan(conn, p["plan_id"])
        wanted = parse_id_list(p.get("chunk_ids"), "chunk_ids")
        sql = "UPDATE chunks SET status='todo', updated_at=? WHERE plan_id=? AND status='proposed'"
        args: list[Any] = [now(), plan["plan_id"]]
        if wanted:
            sql += f" AND chunk_id IN ({','.join('?' * len(wanted))})"
            args += wanted
        accepted = conn.execute(sql, args).rowcount
        if plan["status"] == "draft":
            conn.execute("UPDATE plans SET status='active', updated_at=? WHERE plan_id=?",
                         (now(), plan["plan_id"]))
    return {"ok": True, "plan_id": plan["plan_id"], "accepted": accepted,
            "plan_status": "active" if plan["status"] == "draft" else plan["status"]}


# ---------------------------------------------------------------- chunk actions

def chunk_add(p: dict[str, Any]) -> dict[str, Any]:
    status = _validate_status(p.get("status") or "todo", ("todo", "ready", "blocked", "proposed"),
                              "initial chunk status")
    assignee = _validate_status(p.get("assignee") or "ollama", ASSIGNEES, "assignee")
    with db() as conn:
        plan = get_plan(conn, p["plan_id"])
        deps = _check_deps(conn, plan["plan_id"], None,
                           parse_id_list(p.get("depends_on"), "depends_on"))
        position = int(p["order"]) if p.get("order") is not None else \
            _next_position(conn, plan["plan_id"])
        stamp = now()
        cur = conn.execute("""INSERT INTO chunks(plan_id, position, title, instructions, acceptance,
                                  depends_on, status, assignee, notes, model, created_at,
                                  updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
                           (plan["plan_id"], position, p["title"], p.get("instructions") or "",
                            p.get("acceptance") or "", dumps(deps), status, assignee,
                            p.get("notes"), p.get("model"), stamp, stamp))
    return {"ok": True, "chunk_id": cur.lastrowid, "plan_id": plan["plan_id"], "status": status}


def chunk_update(p: dict[str, Any]) -> dict[str, Any]:
    fields: dict[str, Any] = {}
    for name in ("title", "instructions", "acceptance", "notes", "result_summary", "model"):
        if p.get(name) is not None:
            fields[name] = p[name]
    # clear=[...]: NULL, or '' for the NOT NULL text columns.
    for name in parse_clear(p, ("notes", "instructions", "acceptance", "result_summary",
                                "model"), "chunk"):
        fields[name] = "" if name in ("instructions", "acceptance") else None
    if p.get("order") is not None:
        fields["position"] = int(p["order"])
    if p.get("assignee"):
        fields["assignee"] = _validate_status(p["assignee"], ASSIGNEES, "assignee")
    if p.get("status"):
        status = _validate_status(p["status"], CHUNK_STATUSES, "chunk status")
        if status in ACTIVE:
            raise ActionError("status queued/running is set by chunk_run; use chunk_run")
        fields["status"] = status
    with db() as conn:
        chunk = get_chunk(conn, p["chunk_id"])
        if p.get("depends_on") is not None:
            fields["depends_on"] = dumps(_check_deps(
                conn, chunk["plan_id"], chunk["chunk_id"],
                parse_id_list(p["depends_on"], "depends_on")))
        if not fields:
            raise ActionError("nothing to update: give title, instructions, acceptance, "
                              "depends_on, order, status, assignee, notes, result_summary, "
                              "model or clear")
        if chunk["status"] in ACTIVE and set(fields) - {"notes"}:
            raise ActionError(f"chunk is {chunk['status']}; only notes can change now "
                              "(cancel its task first)")
        sets = ", ".join(f"{k}=?" for k in fields)
        conn.execute(f"UPDATE chunks SET {sets}, updated_at=? WHERE chunk_id=?",
                     (*fields.values(), now(), chunk["chunk_id"]))
    return {"ok": True, "chunk_id": chunk["chunk_id"], "updated": sorted(fields)}


def build_chunk_prompt(conn: sqlite3.Connection, plan: sqlite3.Row, chunk: sqlite3.Row) -> str:
    parts = [f"# Plan: {plan['title']}", f"## Goal\n{plan['goal']}"]
    if plan["context"]:
        parts.append(f"## Context\n{plan['context']}")
    deps = loads(chunk["depends_on"], [])
    if deps:
        parts.append("## Results of the chunks this one depends on")
        for dep_id in deps:
            dep = conn.execute("""SELECT c.chunk_id, c.title, c.result_summary, t.last_response
                                  FROM chunks c LEFT JOIN tasks t ON t.task_id=c.task_id
                                  WHERE c.chunk_id=?""", (dep_id,)).fetchone()
            if dep is None:
                continue
            body = dep["result_summary"] or ""
            if dep["last_response"]:
                body += "\n\n" + excerpt(dep["last_response"], 3000)
            parts.append(f"### Chunk {dep['chunk_id']}: {dep['title']}\n{body.strip() or '(no result recorded)'}")
    parts.append(f"## Your chunk: {chunk['title']}")
    parts.append(f"### Instructions\n{chunk['instructions'] or chunk['title']}")
    if chunk["acceptance"]:
        parts.append(f"### Acceptance criteria\n{chunk['acceptance']}")
    if chunk["notes"]:
        parts.append(f"### Notes from the planner\n{chunk['notes']}")
    parts.append("Deliver this chunk now. Finish with the SUMMARY: line.")
    return "\n\n".join(parts)


def chunk_run(p: dict[str, Any]) -> dict[str, Any]:
    force = bool(p.get("force"))
    with db() as conn:
        chunk = get_chunk(conn, p["chunk_id"])
        plan = get_plan(conn, chunk["plan_id"])
        model, model_source = resolve_model(p, chunk=chunk, plan=plan)
        if plan["status"] in ("done", "cancelled"):
            raise ActionError(f"plan is {plan['status']}")
        if chunk["status"] in ACTIVE:
            raise ActionError(f"chunk is already {chunk['status']} (task {chunk['task_id']})")
        if chunk["status"] == "proposed" and not force:
            raise ActionError("chunk is still 'proposed': accept it first (plan_accept) "
                              "or pass force=true")
        if chunk["assignee"] != "ollama" and not force:
            raise ActionError(f"chunk is assigned to {chunk['assignee']}, not ollama; "
                              "reassign it (chunk_update assignee=ollama) or pass force=true")
        deps = loads(chunk["depends_on"], [])
        if deps:
            open_deps = [r["chunk_id"] for r in conn.execute(
                f"SELECT chunk_id FROM chunks WHERE chunk_id IN ({','.join('?' * len(deps))}) "
                "AND status != 'done'", deps)]
            if open_deps and not force:
                raise ActionError(f"dependencies not done yet: {open_deps} (or pass force=true)")
        prompt = build_chunk_prompt(conn, plan, chunk)
        options = ollama_api.resolve_options(p)
        task_id = create_task(conn, prompt, model, options, kind="chunk",
                              system=CHUNK_SYSTEM_PROMPT, plan_id=plan["plan_id"],
                              chunk_id=chunk["chunk_id"])
        conn.execute("UPDATE chunks SET status='queued', task_id=?, updated_at=? WHERE chunk_id=?",
                     (task_id, now(), chunk["chunk_id"]))
        if plan["status"] == "draft":
            conn.execute("UPDATE plans SET status='active', updated_at=? WHERE plan_id=?",
                         (now(), plan["plan_id"]))
    worker.enqueue(task_id)
    return {"ok": True, "chunk_id": chunk["chunk_id"], "task_id": task_id, "status": "queued",
            "model": model, "model_source": model_source, "prompt_chars": len(prompt),
            "next": "poll status with task_id; then chunk_review"}


def chunk_next(p: dict[str, Any]) -> dict[str, Any]:
    assignee = _validate_status(p["assignee"], ASSIGNEES, "assignee") if p.get("assignee") else None
    with db() as conn:
        if p.get("plan_id") is not None:
            plan_ids = [get_plan(conn, p["plan_id"])["plan_id"]]
        else:
            plan_ids = [r[0] for r in conn.execute(
                "SELECT plan_id FROM plans WHERE status IN ('draft','active') ORDER BY plan_id")]
        waiting: dict[str, int] = {}
        for plan_id in plan_ids:
            rows = _chunks(conn, plan_id)
            done = {r["chunk_id"] for r in rows if r["status"] == "done"}
            for r in rows:
                if r["status"] not in RUNNABLE:
                    if r["status"] in ("queued", "running", "review", "failed", "blocked"):
                        waiting[r["status"]] = waiting.get(r["status"], 0) + 1
                    continue
                if assignee and r["assignee"] != assignee:
                    continue
                if all(d in done for d in loads(r["depends_on"], [])):
                    return {"ok": True, "chunk": chunk_dict(r),
                            "next": "chunk_run" if r["assignee"] == "ollama" else
                                    f"assigned to {r['assignee']}: do it, then chunk_review accept"}
    return {"ok": True, "chunk": None, "waiting": waiting,
            "message": "no runnable chunk: dependencies not done, or work is queued/in review"}


def chunk_review(p: dict[str, Any]) -> dict[str, Any]:
    verdict = _validate_status(p["verdict"], ("accept", "reject"), "verdict")
    reviewer = p.get("reviewer") or "planner"
    to_enqueue = None
    with db() as conn:
        chunk = get_chunk(conn, p["chunk_id"])
        if chunk["status"] in ACTIVE:
            raise ActionError(f"chunk is {chunk['status']}; wait for its task to finish")
        stamp = now()
        conn.execute("""INSERT INTO reviews(chunk_id, task_id, verdict, feedback, reviewer,
                            created_at) VALUES(?,?,?,?,?,?)""",
                     (chunk["chunk_id"], chunk["task_id"], verdict, p.get("feedback"),
                      reviewer, stamp))
        if verdict == "accept":
            conn.execute("""UPDATE chunks SET status='done', updated_at=?,
                            result_summary=COALESCE(?, result_summary) WHERE chunk_id=?""",
                         (stamp, p.get("result_summary"), chunk["chunk_id"]))
            new_status = "done"
        else:
            if not p.get("feedback"):
                raise ActionError("feedback is required to reject a chunk")
            task = conn.execute("SELECT * FROM tasks WHERE task_id=?",
                                (chunk["task_id"],)).fetchone() if chunk["task_id"] else None
            if task is None or chunk["assignee"] != "ollama":
                conn.execute("""UPDATE chunks SET status='todo', updated_at=?,
                                notes=TRIM(COALESCE(notes,'') || char(10) || ?) WHERE chunk_id=?""",
                             (stamp, f"rejected by {reviewer}: {p['feedback']}", chunk["chunk_id"]))
                new_status = "todo"
            else:
                requeue_with_feedback(conn, task, f"Review feedback (rejected): {p['feedback']}")
                to_enqueue, new_status = task["task_id"], "queued"
    if to_enqueue:
        worker.enqueue(to_enqueue)
    return {"ok": True, "chunk_id": chunk["chunk_id"], "verdict": verdict, "status": new_status,
            "task_id": to_enqueue}


def plan_report(p: dict[str, Any]) -> dict[str, Any]:
    with db() as conn:
        plan = get_plan(conn, p["plan_id"])
        rows = _chunks(conn, plan["plan_id"])
        tasks = {r["task_id"]: r for r in conn.execute(
            "SELECT task_id, status, error, last_response FROM tasks WHERE plan_id=?",
            (plan["plan_id"],))}
    counts = _counts(rows)
    done = {r["chunk_id"] for r in rows if r["status"] == "done"}
    lines = [f"# Plan {plan['plan_id']}: {plan['title']} ({plan['status']})", "",
             f"**Goal:** {plan['goal']}", "",
             "**Progress:** " + ", ".join(f"{k} {v}" for k, v in counts.items() if k != "total")
             + f" (of {counts['total']})", ""]
    proposal = loads(plan["proposal"])
    if proposal and proposal.get("status") in ("pending", "invalid", "error"):
        lines += [f"**Proposal:** {proposal['status']} (task {proposal.get('task_id')}) "
                  f"{proposal.get('error') or ''}".rstrip(), ""]
    lines += ["| # | Chunk | Status | Assignee | Depends on |", "|---|---|---|---|---|"]
    for r in rows:
        deps = ", ".join(str(d) for d in loads(r["depends_on"], [])) or "-"
        lines.append(f"| {r['chunk_id']} | {r['title']} | {r['status']} | {r['assignee']} | {deps} |")
    attention, details = [], []
    for r in rows:
        task = tasks.get(r["task_id"]) if r["task_id"] else None
        if r["status"] == "failed":
            attention.append(f"- #{r['chunk_id']} **failed**: {task['error'] if task else ''} "
                             "-> fix and chunk_run again, or chunk_update")
        elif r["status"] == "blocked":
            attention.append(f"- #{r['chunk_id']} **blocked**: {r['notes'] or 'no reason given'}")
        elif r["status"] == "review":
            attention.append(f"- #{r['chunk_id']} **waiting for review** -> chunk_review "
                             "accept/reject")
        elif r["status"] == "proposed":
            attention.append(f"- #{r['chunk_id']} proposed, not accepted -> plan_accept")
        summary = r["result_summary"] or ""
        quote = excerpt(task["last_response"] if task else "", 400)
        if quote and summary and quote.startswith(summary[:60].rstrip(" .")):
            quote = ""  # the summary already is the start of the answer
        if summary or quote:
            body = summary + ("\n\n> " + quote.replace("\n", "\n> ") if quote else "")
            details.append(f"### #{r['chunk_id']} {r['title']} ({r['status']})\n{body.strip()}")
    runnable = [r for r in rows if r["status"] in RUNNABLE
                and all(d in done for d in loads(r["depends_on"], []))]
    if attention:
        lines += ["", "## Needs attention", *attention]
    lines += ["", "## Next"]
    if runnable:
        lines += [f"- #{r['chunk_id']} {r['title']} ({r['assignee']}) -> "
                  + ("chunk_run" if r["assignee"] == "ollama" else "do it, then chunk_review")
                  for r in runnable]
    elif counts["total"] and counts.get("done", 0) == counts["total"]:
        lines.append("- all chunks done -> plan_update status=done")
    elif not counts["total"]:
        lines.append("- no chunks yet -> plan_propose or chunk_add")
    else:
        lines.append("- nothing runnable right now (waiting on queued/running/review work)")
    if details:
        lines += ["", "## Results", *details]
    return {"ok": True, "plan_id": plan["plan_id"], "counts": counts,
            "markdown": "\n".join(lines)}
