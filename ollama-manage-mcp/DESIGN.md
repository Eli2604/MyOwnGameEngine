# Design notes

## Request flow

1. Freebuff calls the sole MCP tool `ollama_manage`.
2. `submit` creates a UUID task and persists the system/user turns in SQLite.
3. The task ID is queued for the local worker.
4. The worker sends persisted messages to Ollama `/api/chat`.
5. The assistant response is persisted and task status becomes `completed`.
6. Freebuff polls `status` and retrieves `history`.
7. `feedback` appends another user turn and queues the next iteration.

## Why this is intentionally not an autonomous shell agent

The initial goal is to validate the MCP → orchestrator → Ollama → persistence → feedback loop.
Allowing model-generated shell commands to execute would add a separate security and approval
problem. Keep command execution outside this prototype until the request/response loop is proven.

## Planner workflow (plans and chunks)

A planner agent (Freebuff, Copilot, Claude Code) owns the plan; the local model does the
chunks. Everything is persisted in the same SQLite file and goes through the same serial
worker queue.

1. `plan_create` stores title/goal/context (`plans`), optionally with chunks.
2. `plan_propose` queues a `kind=propose` task with a JSON-only system prompt and Ollama
   `format=json`. On completion the answer is parsed leniently, validated (titles, lengths,
   assignees, dependencies only on earlier items, max 30) and stored as `proposed` chunks.
3. `plan_accept` turns proposed chunks into `todo`; the plan becomes `active`.
4. `chunk_next` returns the first `todo`/`ready` chunk whose dependencies are `done`.
5. `chunk_run` queues a `kind=chunk` task linked to the chunk; its prompt contains the goal,
   context, dependency results and the chunk's instructions/acceptance/notes.
6. The worker moves the chunk `queued -> running -> review` (`done` with `auto_accept`,
   `failed` on errors) and stores the `SUMMARY:` line as `result_summary`.
7. `chunk_review` records a row in `reviews`; reject appends feedback to the task and
   re-queues it.
8. `plan_report` renders markdown: table, attention list, next runnable chunks, results.

## Done

- Timing/token metrics per assistant turn (`eval_count`, `prompt_eval_count`,
  `total_duration_ms`, `eval_duration_ms`).
- `cancel`: queued tasks are cancelled; a running task is flagged and its result discarded
  when the model returns.
- Per-task model and options (`num_predict`, `temperature`, `num_ctx`).
- Plans, chunks, reviews, proposals and reports (above), with schema migrations from the
  prototype database.
- Unit tests with a fake Ollama; a real smoke run through the STDIO transport.

## Next milestones (not implemented)

- True interruption of a running model call (streaming request that can be closed, or a
  subprocess per call) instead of discard-on-return.
- Request correlation ids across planner -> task -> turn for tracing.
- Priorities in the queue (e.g. a planner's quick question ahead of a long chunk).
- A separately permissioned execution adapter (apply a diff, run tests) with allowlists and
  approval gates, so chunks can be verified locally instead of only reviewed.
- Remote Streamable HTTP transport only when remote access is required.
