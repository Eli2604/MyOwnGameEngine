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

## Next milestones (not implemented)

- Add request correlation and richer timing/token metrics.
- Add a `cancel` operation backed by cancellable worker subprocesses or request timeouts.
- Add explicit task-level model parameters.
- Add a separately permissioned command-execution adapter, with allowlists and approval gates.
- Add a remote Streamable HTTP transport only when remote access is required.
