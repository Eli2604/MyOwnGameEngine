"""Ollama Manage MCP: one tool, `ollama_manage`, for local-model tasks and planner workflows.

Modules: db.py (SQLite + migrations), ollama_api.py (HTTP client, options),
worker.py (serial background worker), tasks.py (task actions), plans.py (plans/chunks),
testplans.py (runs a package's test plan, no model).
"""
from __future__ import annotations

import logging
import sys
from pathlib import Path
from typing import Any, Callable

sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastmcp import FastMCP  # noqa: E402

import plans  # noqa: E402
import tasks  # noqa: E402
import testplans  # noqa: E402
import worker  # noqa: E402
from db import ActionError, log  # noqa: E402

APP_NAME = "ollama-manage"
mcp = FastMCP(APP_NAME)

OPTS = ["model", "num_predict", "temperature", "num_ctx"]

# action -> (handler, required fields, optional fields, one-line help)
ACTIONS: dict[str, tuple[Callable[[dict[str, Any]], dict[str, Any]], list[str], list[str], str]] = {
    "help": (lambda p: {}, [], [], "list actions and their fields"),
    "health": (tasks.health, [], [], "check Ollama, installed models, queue"),
    "models": (tasks.models, [], [], "list locally installed models"),
    "memory": (tasks.memory_report, [], [],
               "free RAM, the loaded models and the memory guard's fallbacks"),
    "unload": (tasks.unload, [], ["model"],
               "unload a model (or every loaded one) from Ollama's memory"),
    "submit": (tasks.submit, ["prompt"], OPTS + ["title", "wait"],
               "queue a free-form task for the local model (wait = seconds to wait for the answer)"),
    "digest": (tasks.digest, ["question"], ["path", "paths", "lines", "title", "wait", "model",
                                            "num_predict", "num_ctx"],
               "the local model reads files (read-only; a log, a large source file) and answers "
               "the question about them, so the agent does not read them; waits up to 300 s"),
    "stats": (tasks.stats, [], ["days"],
              "what the local model did: tokens generated and read, speed (tokens/s), by model "
              "and kind, the tokens it saved the agents, and the test-plan runs"),
    "feedback": (tasks.feedback, ["task_id", "feedback"], OPTS[1:],
                 "append feedback to a finished task and run another iteration"),
    "status": (tasks.status, ["task_id"], [], "task state, last response, metrics"),
    "history": (tasks.history, ["task_id"], [], "all persisted turns of a task"),
    "cancel": (tasks.cancel, ["task_id"], [],
               "cancel a queued task; a running one is discarded when it returns"),
    "plan_create": (plans.plan_create, ["title", "goal"],
                    ["context", "chunks", "auto_accept", "model", "notes"],
                    "create a plan; optional chunks list (depends_on = 1-based list positions); "
                    "model = the plan's default model"),
    "plan_list": (plans.plan_list, [], ["status", "limit"], "list plans with chunk counts"),
    "plan_get": (plans.plan_get, ["plan_id"], [], "plan, its chunks and progress counts"),
    "plan_update": (plans.plan_update, ["plan_id"],
                    ["status", "notes", "title", "goal", "context", "auto_accept", "model",
                     "clear"],
                    "update a plan (status: draft|active|done|cancelled; "
                    "clear: [notes, context, model])"),
    "plan_propose": (plans.plan_propose, ["plan_id"], OPTS + ["max_chunks", "prompt"],
                     "ask the local model for draft chunks (stored as status 'proposed')"),
    "plan_accept": (plans.plan_accept, ["plan_id"], ["chunk_ids"],
                    "accept proposed chunks (all, or chunk_ids) -> todo; plan -> active"),
    "plan_report": (plans.plan_report, ["plan_id"], [],
                    "markdown follow-up report: status per chunk, attention, next steps"),
    "chunk_add": (plans.chunk_add, ["plan_id", "title"],
                  ["instructions", "acceptance", "depends_on", "order", "assignee", "status",
                   "notes", "model"], "add a chunk (depends_on = chunk ids; model = its default)"),
    "chunk_update": (plans.chunk_update, ["chunk_id"],
                     ["title", "instructions", "acceptance", "depends_on", "order", "status",
                      "assignee", "notes", "result_summary", "model", "clear"],
                     "edit a chunk (clear: list of text fields to empty)"),
    "chunk_run": (plans.chunk_run, ["chunk_id"], OPTS + ["force"],
                  "run a chunk on the local model (prompt = goal + chunk + dependency results; "
                  "model: given > chunk's > plan's > OLLAMA_MODEL)"),
    "chunk_next": (plans.chunk_next, [], ["plan_id", "assignee"],
                   "next runnable chunk (deps done, status todo/ready)"),
    "chunk_review": (plans.chunk_review, ["chunk_id", "verdict"],
                     ["feedback", "result_summary", "reviewer"],
                     "accept (-> done) or reject with feedback (-> re-queued)"),
    "testplan_list": (testplans.testplan_list, [], [],
                      "the test plans in test-plans/ (name, worktree, sha, commands, results filled)"),
    "testplan_run": (testplans.testplan_run, ["name"], ["only", "timeout_s", "dry_run"],
                     "run a test plan's How to test commands (allowlisted, no shell, no model) in "
                     "its worktree, one run at a time; writes its Results and Notes; only = command "
                     "numbers (1-based), timeout_s per command (600), dry_run = list, run nothing"),
    "testplan_result": (testplans.testplan_result, ["name"], [],
                        "a test plan's Results as written, and its last run (runs nothing)"),
}


def describe_actions() -> dict[str, Any]:
    return {name: {"required": req, "optional": opt, "description": desc}
            for name, (_, req, opt, desc) in ACTIONS.items()}


def dispatch(action: str, params: dict[str, Any]) -> dict[str, Any]:
    action = (action or "").strip().lower()
    if action not in ACTIONS:
        return {"ok": False, "error": f"unsupported action '{action}'",
                "allowed_actions": list(ACTIONS)}
    handler, required, optional, _ = ACTIONS[action]
    given = {k: (v.strip() if isinstance(v, str) else v) for k, v in params.items()}
    # null, empty and omitted all mean "not given" (some clients send null for every field);
    # clearing a field is explicit, with clear=[...] in plan_update/chunk_update.
    given = {k: v for k, v in given.items() if v is not None and v != ""}
    missing = [f for f in required if given.get(f) is None]
    if missing:
        return {"ok": False, "error": f"missing required field(s) for {action}: "
                                      f"{', '.join(missing)}",
                "required": required, "optional": optional}
    if action == "help":
        out = {"ok": True, "actions": describe_actions()}
        if given.get("title"):
            out["label"] = given["title"]
        return out
    try:
        out = handler(given)
    except ActionError as exc:
        out = {"ok": False, "error": str(exc)}
    except Exception as exc:  # unexpected: log details to stderr, return a clean error
        log.exception("action %s failed", action)
        out = {"ok": False, "error": f"internal error in {action}: {type(exc).__name__}: {exc}"}
    # title on an action that has none is the call's label: what it is for, shown by the client
    # (every call can say what it does: "run chunk 9: flagColour", "status of flagColour"); echoed
    # (submit and digest store their title and echo it too)
    if "title" in given and (action in ("submit", "digest") or ("title" not in required and "title" not in optional)):
        if isinstance(out, dict):
            out.setdefault("label", given["title"])
        given.pop("title")
    # (title: what the call is for, accepted on every action and stored on submit/digest; never an ignored field)
    ignored = sorted(set(given) - set(required) - set(optional) - {"title"})
    if ignored:
        out.setdefault("warnings", []).append(
            f"ignored field(s) for {action}: {', '.join(ignored)}")
    return out


def ollama_manage(
    action: str,
    prompt: str | None = None,
    task_id: str | None = None,
    feedback: str | None = None,
    model: str | None = None,
    num_predict: int | None = None,
    temperature: float | None = None,
    num_ctx: int | None = None,
    plan_id: int | None = None,
    chunk_id: int | None = None,
    chunk_ids: list[int] | str | None = None,
    title: str | None = None,
    goal: str | None = None,
    context: str | None = None,
    chunks: list[Any] | str | None = None,
    instructions: str | None = None,
    acceptance: str | None = None,
    depends_on: list[int] | str | None = None,
    order: int | None = None,
    status: str | None = None,
    assignee: str | None = None,
    notes: str | None = None,
    result_summary: str | None = None,
    verdict: str | None = None,
    reviewer: str | None = None,
    auto_accept: bool | None = None,
    force: bool | None = None,
    max_chunks: int | None = None,
    limit: int | None = None,
    clear: list[str] | str | None = None,
    question: str | None = None,
    path: str | None = None,
    paths: list[str] | str | None = None,
    lines: str | None = None,
    wait: float | None = None,
    days: float | None = None,
    name: str | None = None,
    only: list[int] | str | None = None,
    timeout_s: float | None = None,
    dry_run: bool | None = None,
) -> dict[str, Any]:
    """The sole Ollama orchestration tool. Call action="help" for every action and its fields.

    Tasks:  health, models, memory, unload([model]), submit(prompt, [title, wait]), status(task_id),
            history(task_id), feedback(task_id, feedback), cancel(task_id).
            Optional per task: model, num_predict, temperature, num_ctx. status and stats give
            tokens generated and tokens per second.
    Digest: digest(question, path|paths, [lines="a-b"]): the local model reads the files (a test
            log written to a file, a large source file) and answers; the agent reads only the
            answer. Read-only, inside OLLAMA_MCP_READ_ROOTS (default: this repository), never a
            secrets file. Waits up to 300 s (wait=...).
    Stats:  stats([days]): answers, tokens generated/read, speed, by model and kind, tokens saved.
    title:  what the call is for; accepted on every action.
    Plans:  plan_create(title, goal, [context, chunks, auto_accept, model]), plan_list, plan_get,
            plan_update(plan_id, status=draft|active|done|cancelled, notes, model),
            plan_propose(plan_id) -> local model drafts chunks, plan_accept(plan_id, [chunk_ids]),
            plan_report(plan_id) -> markdown follow-up.
    Chunks: chunk_add(plan_id, title, ...), chunk_update(chunk_id, ...), chunk_next([plan_id,
            assignee]), chunk_run(chunk_id), chunk_review(chunk_id, verdict=accept|reject,
            feedback). Chunk status: proposed|todo|ready|queued|running|review|done|failed|blocked.
            Assignee: ollama|claude|copilot|freebuff|human.
    Models: a plan and a chunk may name a default model; chunk_run uses the given model, else
            the chunk's, else the plan's, else the server's OLLAMA_MODEL.
    Labels: every action takes title = what this call is for ("run chunk 9: flagColour", "status
            of flagColour: is it done?"); on actions without a title of their own it is only a
            label, echoed back as "label", so each call shows its purpose in the client.
    Fields: null or empty means "not given". To empty a field, plan_update/chunk_update take
            clear=[...]: notes, context, model (plan); notes, instructions, acceptance,
            result_summary, model (chunk).
    Memory: before a task runs, a model that does not fit in free RAM is swapped for the first
            fitting one of OLLAMA_FALLBACK_MODELS (noted on the chunk; status shows the model
            used). status also returns `files`: the answer's `FILE: path` code blocks.
    Test plans: testplan_list, testplan_run(name, [only, timeout_s, dry_run]), testplan_result(name):
            runs a package's test plan (test-plans/WP-<NAME>.md) without a model: the How to
            test commands on the allowlist (node --test test/..., node scripts/checkDocLinks.mjs,
            planSync.mjs, scenes.mjs check, bakeFigureParts.mjs, git diff --stat, git log,
            git status), no shell, in the plan's worktree; fills its Results table and Notes.
    Planner loop: plan_create -> plan_propose (or chunk_add) -> plan_accept -> chunk_next ->
            chunk_run -> status (poll) -> chunk_review -> plan_report.

    Calls Ollama's HTTP API and a local SQLite file, and (digest) reads files read-only.
    testplan_run alone runs programs: only the allowlisted test commands, without a shell, and
    it writes only the Results section of the test plan it ran. Nothing else runs shell
    commands, writes files or changes git.
    """
    worker.start()
    params = dict(locals())
    params.pop("action")
    return dispatch(action, params)


mcp.tool(name="ollama_manage")(ollama_manage)


if __name__ == "__main__":
    # STDIO protocol owns stdout: all diagnostics go to stderr.
    logging.basicConfig(stream=sys.stderr, level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    worker.start()
    mcp.run(transport="stdio", show_banner=False)
