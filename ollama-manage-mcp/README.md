# Ollama Manage MCP — contained prototype

A single-tool MCP server for planner agents — Freebuff, GitHub Copilot (VS Code agent mode)
and Claude Code. It submits prompts to a local Ollama model, persists task conversations in
SQLite, and supports iterative feedback. On top of that, a planner can make a high-level
**plan**, split it into **chunks** that run one by one on the local model, review each
result and follow up with a progress report.

## Deliberate scope boundary

This prototype exposes exactly **one MCP tool**: `ollama_manage`.

It can:
- check Ollama health;
- list locally installed models;
- submit a prompt to a local model (per-task model, `num_predict`, `temperature`, `num_ctx`);
- append feedback to a completed task and run another iteration;
- retrieve task status, persisted conversation history and token/timing metrics: tokens
  generated and read, and their speed in tokens a second, per answer and per task;
- `stats`: totals of what the local model did (by model and kind) and the tokens it saved the
  agents;
- `digest`: let the local model **read files** (read-only) and answer a question about them, so
  the agent reads only the answer, not a long test log or a large source file;
- cancel a task;
- keep plans and chunks (with dependencies, assignees and reviews) and run chunks on the
  local model.

It cannot:
- execute PowerShell, CMD, Python or arbitrary shell commands;
- write or edit files, or read any outside the readable folders (`OLLAMA_MCP_READ_ROOTS`,
  default: this repository, worktrees included) or any secrets file (`.env`, keys, `mcp.json`,
  credentials, `.claude.json`, ...);
- access Git repositories;
- install, delete or modify Ollama models.

The model may suggest commands, but this prototype does not execute them.

## Labels: every call says what it is for

Every action takes `title`. On plans and chunks it is their title; on the other actions (`chunk_run`, `status`,
`chunk_review`, `feedback`, `memory` …) it is only a label for the call, echoed back as `label` and never stored, so
the client shows what each call is for: `chunk_run(chunk_id=9, title="run chunk 9: flagColour on qwen2.5-coder:7b")`,
`status(task_id=…, title="flagColour: done yet?")`, `chunk_review(chunk_id=9, verdict="accept", title="accept flagColour:
correct after one round")`. Agents should always pass one.

## Requirements

- Windows 10/11
- Python 3.11+
- Ollama running locally
- A model installed in Ollama (default: `qwen3-coder:30b`)
- Freebuff Desktop with local MCP/STDIO support enabled

## Install

1. Extract this folder somewhere stable, for example `C:\AI\ollama-manage-mcp`.
2. Open PowerShell in that folder.
3. Run:

   ```powershell
   Set-ExecutionPolicy -Scope Process Bypass
   .\install.ps1
   ```

4. Verify Ollama:

   ```powershell
   .\test-ollama.ps1
   ```

5. If your model tag differs, set `OLLAMA_MODEL` in the MCP server environment. The default is `qwen3-coder:30b`.

## Configure Freebuff

Freebuff's documented MCP configuration is `~\.agents\mcp.json` (Desktop also keeps approval state in `~\.freebuff\mcp.json`).

Do not overwrite an existing MCP configuration. Merge this server entry into the existing `mcpServers` object:

```json
{
  "mcpServers": {
    "ollama_manage": {
      "command": "C:\\AI\\ollama-manage-mcp\\.venv\\Scripts\\python.exe",
      "args": [
        "C:\\AI\\ollama-manage-mcp\\server.py"
      ]
    }
  }
}
```

Replace the paths with the actual installation path. If Freebuff offers tool-level approval, approve only `ollama_manage`.

## Configure GitHub Copilot (VS Code agent mode)

VS Code keeps user-level MCP servers in `%APPDATA%\Code\User\mcp.json` (command palette:
*MCP: Open User Configuration*). Do not overwrite the file: merge this entry into its
existing `"servers"` object.

```json
"ollama_manage": {
  "type": "stdio",
  "command": "C:\\AI\\ollama-manage-mcp\\.venv\\Scripts\\python.exe",
  "args": ["C:\\AI\\ollama-manage-mcp\\server.py"]
}
```

Optional: add `"env": {"OLLAMA_MODEL": "qwen3-coder:30b"}` to choose the default model.
Then start the server from the MCP view (or *MCP: List Servers*) and enable the
`ollama_manage` tool in the agent-mode tool picker.

## Configure Claude Code

User scope, so every project sees it:

```powershell
claude mcp add --scope user ollama_manage -- "C:\AI\ollama-manage-mcp\.venv\Scripts\python.exe" "C:\AI\ollama-manage-mcp\server.py"
```

Add `-e OLLAMA_MODEL=qwen3-coder:30b` before `--` to choose the default model. Check with
`claude mcp list`.

## Use from Freebuff

Example requests:

- "Use `ollama_manage` with action `health`."
- "Submit this task to my local Qwen model: explain the purpose of the current Ollama model configuration."
- "Check the status of task `<task_id>`."
- "Retrieve the history of task `<task_id>`."
- "Give task `<task_id>` this feedback: make the answer shorter and include a PowerShell verification command."

The first `submit` call returns a task ID immediately. Poll `status` until `completed` or `error`, then retrieve `history` or `last_response`. Use `feedback` to start another persisted iteration. `cancel` stops a queued task; a running one is discarded when the model returns (the HTTP call itself cannot be interrupted).

## Actions

Call `action="help"` for the live list with required/optional fields. Missing fields give
an error that lists them; fields an action does not use are reported under `warnings`.

| Action | Required | Optional |
|---|---|---|
| `health`, `models`, `help`, `memory` | – | – |
| `unload` | – | `model` (default: every loaded model) |
| `submit` | `prompt` | `model`, `num_predict`, `temperature`, `num_ctx`, `title`, `wait` (seconds: return the answer in this call) |
| `digest` | `question` and `path` or `paths` | `lines` (`"120-260"`), `title`, `wait` (default 300 s), `model` (default `OLLAMA_DIGEST_MODEL`, `qwen2.5-coder:7b`), `num_predict`, `num_ctx` (default: sized to the files) |
| `stats` | – | `days` (default: all time) |
| `feedback` | `task_id`, `feedback` | `num_predict`, `temperature`, `num_ctx` |
| `status`, `history`, `cancel` | `task_id` | – (`status` also returns `files`: the answer's `FILE: path` code blocks as `[{path, code}]`) |
| `plan_create` | `title`, `goal` | `context`, `chunks`, `auto_accept`, `model` (the plan's default), `notes` |
| `plan_list` | – | `status`, `limit` |
| `plan_get`, `plan_report` | `plan_id` | – |
| `plan_update` | `plan_id` | `status` (draft/active/done/cancelled), `notes`, `title`, `goal`, `context`, `auto_accept`, `model`, `clear` |
| `plan_propose` | `plan_id` | `model`, options, `max_chunks`, `prompt` (extra guidance) |
| `plan_accept` | `plan_id` | `chunk_ids` (default: all proposed) |
| `chunk_add` | `plan_id`, `title` | `instructions`, `acceptance`, `depends_on`, `order`, `assignee`, `status`, `notes`, `model` (the chunk's default) |
| `chunk_update` | `chunk_id` | `title`, `instructions`, `acceptance`, `depends_on`, `order`, `status`, `assignee`, `notes`, `result_summary`, `model`, `clear` |
| `chunk_run` | `chunk_id` | `model`, options, `force` |
| `chunk_next` | – | `plan_id`, `assignee` |
| `chunk_review` | `chunk_id`, `verdict` (accept/reject) | `feedback` (required to reject), `result_summary`, `reviewer` |

- `title`: what the call is for. Accepted on every action without a warning; stored on the
  task by `submit` and `digest` and listed by `stats`.
- **Speed**: `status` returns `last_metrics` (`tokens_generated`, `tokens_per_second`,
  `prompt_eval_count`, `prompt_tokens_per_second`, `load_duration_ms`, ...) and `task_totals`.
  `stats` gives the totals overall, `by_model` and `by_kind`, the last ten answers, and
  `saved_estimate`: `output_tokens` (generated here, not by the agent) and
  `input_tokens_not_read` (a digest's files, about 4 characters a token, less its answer). With
  `OLLAMA_MCP_PRICE_OUT` and `OLLAMA_MCP_PRICE_IN` (dollars per million tokens of the agents'
  model) it adds `usd`.
- **digest**: the files are given to the model with line numbers; it answers with `path:line`
  quotes, or for a log only what failed. At most `OLLAMA_MCP_READ_MAX_CHARS` (120 000)
  characters per call. Typical use: `node --test x.test.js > log.txt 2>&1`, then
  `digest(question="which tests failed and why?", path="log.txt")`. On this machine
  (qwen2.5-coder:7b, Radeon 780M) it reads about 270 tokens/s and writes about 8 tokens/s; a
  cold model load adds about 25 s.
- Chunk status: `proposed` (draft from `plan_propose`), `todo`, `ready`, `queued`, `running`,
  `review`, `done`, `failed`, `blocked`. Assignee: `ollama`, `claude`, `copilot`, `freebuff`,
  `human`.
- `depends_on` holds **chunk ids** in `chunk_add`/`chunk_update`, but **1-based positions**
  (or titles) of earlier items inside a `chunks` list given to `plan_create`.
- **Models**: a plan and a chunk may each name a default `model`. `chunk_run` uses the model
  given in the call, else the chunk's, else the plan's, else the server's `OLLAMA_MODEL`, and
  returns it with `model_source` (given/chunk/plan/server). `plan_propose` uses the given model,
  else the plan's, else `OLLAMA_MODEL`.
- **Clearing fields**: `null`, an empty string and an omitted field all mean "not given" (some
  MCP clients send `null` for every optional field). Clearing is explicit: `plan_update` takes
  `clear: ["notes", "context", "model"]` (any of them) and `chunk_update` takes `clear` with
  `notes`, `instructions`, `acceptance`, `result_summary`, `model`. `instructions` and
  `acceptance` clear to an empty string, the rest to NULL. An unknown field in `clear`, or a field
  both given a value and listed in `clear`, is an error. `title` and `goal` cannot be cleared.
- `chunk_run` builds the prompt from the plan goal and context, the results of the chunks it
  depends on, and the chunk's instructions, acceptance criteria and notes. It refuses when
  dependencies are not done, the chunk is still `proposed`, or it is assigned to someone else
  than `ollama` (override with `force=true`).
- When a chunk's task completes the chunk goes to `review` (or straight to `done` when the plan
  has `auto_accept`); the model's final `SUMMARY:` line becomes `result_summary`.
- `chunk_review` with `verdict=reject` appends the feedback to the chunk's task and re-queues it.
- `plan_propose` asks the model for strict JSON. The answer is repaired and validated (code
  fences, `<think>` blocks, trailing commas, unknown assignees and forward/unknown dependencies
  are handled and reported as `warnings`); usable chunks are stored as `proposed` and replace
  earlier un-accepted proposals. If nothing usable comes back, `plan_get` shows
  `proposal.status = invalid`: send `feedback` to the proposal task or add chunks yourself.

## Where agents spend tokens: `scripts/tool_usage.py`

    .venv\Scripts\python.exe scripts\tool_usage.py [--projects DIR] [--days N]

Reads the Claude Code transcripts (`~/.claude/projects`, subagents included), puts each tool
call in a category (tests run, searches, large file reads, test files written, docs, ...) and
reports per category the calls, the tokens spent writing them and the size of what came back,
next to what the local model did (this server's database). Categories the local model could
take over are listed under "Could go local". It writes `tool-usage-<date>.json`/`.md` under
`<data dir>/reports` and changes nothing. Run regularly; a category that grows is a candidate
for a new action here.

Pictures read back (`read: image`) count at about 1600 tokens each, what they cost the model,
not by their base64 length. Reads over 20,000 characters are listed by file under "Large files
read whole": the files agents should digest instead of reading.

## How a planner uses it

The loop:

1. `plan_create` (title, goal, context) — optionally with your own `chunks`.
2. `plan_propose` → poll `status` → `plan_get` to see the `proposed` chunks; edit them with
   `chunk_update`, add with `chunk_add`, then `plan_accept`. (Or skip and use `chunk_add`.)
3. `chunk_next` (optionally `assignee=ollama`) → `chunk_run` → poll `status` (one task at a
   time: the worker is serial).
4. Check the answer (`status.last_response` / `history`) against the acceptance criteria →
   `chunk_review` accept, or reject with concrete feedback (it re-runs).
5. Chunks assigned to `claude`/`copilot`/`freebuff`/`human`: do them yourself (or hand them
   over) and close them with `chunk_review verdict=accept result_summary=...`.
6. `plan_report` for the markdown follow-up; `plan_update status=done` at the end.

The local model never touches files: the planner applies the delivered code itself and
records what happened in `notes` / `result_summary`.

System-prompt snippet for a planner (Copilot custom instructions, `CLAUDE.md`, a Freebuff
agent prompt):

```text
You can delegate work to a local Ollama model through the MCP tool `ollama_manage`
(one tool, many actions; call action="help" for fields). For multi-step work:
plan_create -> plan_propose (or chunk_add) -> review/edit -> plan_accept; then repeat
chunk_next -> chunk_run -> poll status every ~10 s -> check last_response against the
chunk's acceptance criteria -> chunk_review accept, or reject with specific feedback.
Keep chunks small (one file or function each) and self-contained; the local model cannot
read files or run commands, so put the code it needs in instructions/notes and apply its
output yourself. Use plan_report to summarise progress and decide the next step.
Do the chunks that need tools, judgement or credentials yourself (assignee=claude/copilot/
freebuff/human).
```

## Tests

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v      # fake Ollama, temp DB
.\.venv\Scripts\python.exe tests\smoke_real_ollama.py llama3.2:1b  # real Ollama via STDIO, temp DB
```

## Persistence

By default, the SQLite database is stored at:

`%USERPROFILE%\.ollama-manage-mcp\orchestrator.sqlite3`

Override with environment variable `OLLAMA_MCP_DATA_DIR`.

Other optional environment variables:

- `OLLAMA_HOST` — default `http://127.0.0.1:11434`
- `OLLAMA_MODEL` — default `qwen3-coder:30b`
- `OLLAMA_KEEP_ALIVE` — default `5m`
- `OLLAMA_NUM_PREDICT` — default `2048`
- `OLLAMA_TEMPERATURE` — default `0.2`
- `OLLAMA_NUM_CTX` — default unset (the model's own context size)
- `OLLAMA_TIMEOUT` — seconds per model call, default `900`
- `OLLAMA_MEMORY_GUARD` — default on; `0` turns it off. Before a task runs, a model that is
  not loaded and whose size × `OLLAMA_MEM_FACTOR` (default `1.15`) + `OLLAMA_MEM_RESERVE_GB`
  (default `1.0`) does not fit in free RAM is swapped for the first fitting model of
  `OLLAMA_FALLBACK_MODELS` (default `qwen2.5-coder:7b,qwen2.5-coder:3b,qwen2.5-coder:1.5b`); if none fits, the
  smallest installed one. The chunk's notes say so, and `status` shows the model used.
  `memory` reports free RAM and the loaded models; `unload` frees a model's memory.

The schema is migrated in place on first use (`PRAGMA user_version`); old tasks and turns
are kept. Tables: `tasks` (+ kind, options, plan/chunk link, cancel flag), `turns`
(+ model, token counts, durations), `plans`, `chunks`, `reviews`.

## Important implementation notes

- The worker is deliberately serial: one Qwen request at a time, appropriate for a single local GPU/CPU setup. Plans, proposals and chunks all share that one queue.
- Queued/running tasks are recovered as queued after a server restart.
- Task turns and model responses are persisted before being returned.
- A task is a persistent conversation with Qwen, not a filesystem coding agent.
- The prototype uses a background worker so MCP submission returns quickly.
- This is a development prototype, not a hardened multi-user service.

## Troubleshooting

- If Freebuff cannot start the server, verify the absolute Python and script paths.
- Run `.\test-ollama.ps1` to verify the Ollama API.
- If the model is missing, run `ollama list` and set `OLLAMA_MODEL` to the exact tag.
- MCP uses stdout for protocol messages. Do not add `print()` debugging to the server modules; use the `ollama-manage` logger (stderr) instead.
- Code layout: `server.py` (tool + dispatch), `tasks.py`, `plans.py`, `worker.py`, `db.py`, `ollama_api.py`.
