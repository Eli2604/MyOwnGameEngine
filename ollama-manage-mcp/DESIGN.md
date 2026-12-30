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

## Test-plan runner (testplans.py, no model)

Package agents do not run tests: each writes `test-plans/WP-<NAME>.md` (Where, What changed,
How to test, How to verify, Results). `testplan_run name=WP-<NAME>` runs it without any model,
so no tokens are spent on running tests:

1. Parses the plan: the worktree and commit from Where, the commands of How to test (one per
   line in the fenced block), the Expected column of How to verify.
2. Checks each command against the allowlist (below); a refused one is written as
   "skipped: not allowed". The worktree must exist inside the repository (or its
   `.claude/worktrees`).
3. Runs the allowed commands one after another in the worktree: `shlex.split` (posix) and
   `subprocess` with `shell=False`, `NODE_OPTIONS=--max-old-space-size=3072` for node, 600 s
   each (`timeout_s`); on a timeout only the started process's tree is killed (`taskkill /T /F
   /PID`). Before each command free RAM must be >= 4 GB (`OLLAMA_MCP_TESTPLAN_MIN_FREE_GB`);
   it waits up to 60 s, else "skipped: low memory". One run at a time (a lock).
4. Reads node:test's summary (`ℹ pass N`, `ℹ fail N`; TAP `# pass N` too) and checkDocLinks'
   `N broken`. A failing `node --test` command's failing file(s) are rerun once alone (timing
   flakes): both runs are reported, "pass on rerun" if the reruns pass.
5. Compares each result with its How to verify row (same command, a prefix of it, or the row
   naming its test files) where the Expected cell gives `pass N`, `fail N`, `all pass` or
   `N broken`.
6. Writes the Results table and the Notes line back into the plan; every other byte is kept,
   the file's line endings (CRLF or LF) included. The run is stored in `testplan_runs`
   (schema v4); `stats` counts the runs.

`testplan_list` lists the plans (`OLLAMA_MCP_TESTPLANS_DIR`, default `../test-plans` next to the
repository; `OLLAMA_MCP_REPO_ROOT` overrides the repository); `testplan_result` returns a plan's
Results without running anything; `dry_run=true` lists the commands and whether each is allowed.

Allowlist (exact first words; no shell syntax: `;`, `&`, `|`, `>`, `<`, backticks, `$(`;
nothing naming msedge, chrome, firefox or a URL):

- `node --test <files under test/>`
- `node scripts/checkDocLinks.mjs`
- `node scripts/planSync.mjs` (or `--changed [ref]`)
- `node scripts/scenes.mjs check` (or `--no-drift`)
- `node scripts/bakeFigureParts.mjs` (`--check`, `--only x`, `--lod x`)
- `git diff --stat ...`, `git log ...` (no `--output`, `--ext-diff`), `git status` (`-s`,
  `--short`, `-b`, `--porcelain`)

Later, with a stronger local model (foreseen, not built): a digest of failing output, and fixes
proposed in a sandbox.

## Next milestones (not implemented)

- True interruption of a running model call (streaming request that can be closed, or a
  subprocess per call) instead of discard-on-return.
- Request correlation ids across planner -> task -> turn for tracing.
- Priorities in the queue (e.g. a planner's quick question ahead of a long chunk).
- A separately permissioned execution adapter (apply a diff) with allowlists and approval
  gates, so chunks can be verified locally instead of only reviewed (running tests: the
  test-plan runner above).
- Remote Streamable HTTP transport only when remote access is required.
