# Ollama Manage MCP — contained prototype

A single-tool MCP server for Freebuff. It submits prompts to a local Ollama model,
persists task conversations in SQLite, and supports iterative feedback.

## Deliberate scope boundary

This prototype exposes exactly **one MCP tool**: `ollama_manage`.

It can:
- check Ollama health;
- list locally installed models;
- submit a prompt to a local model;
- append feedback to a completed task and run another iteration;
- retrieve task status and persisted conversation history.

It cannot:
- execute PowerShell, CMD, Python or arbitrary shell commands;
- read, write or inspect project files;
- access Git repositories;
- install, delete or modify Ollama models.

The model may suggest commands, but this prototype does not execute them.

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

## Use from Freebuff

Example requests:

- "Use `ollama_manage` with action `health`."
- "Submit this task to my local Qwen model: explain the purpose of the current Ollama model configuration."
- "Check the status of task `<task_id>`."
- "Retrieve the history of task `<task_id>`."
- "Give task `<task_id>` this feedback: make the answer shorter and include a PowerShell verification command."

The first `submit` call returns a task ID immediately. Poll `status` until `completed` or `error`, then retrieve `history` or `last_response`. Use `feedback` to start another persisted iteration.

## Persistence

By default, the SQLite database is stored at:

`%USERPROFILE%\.ollama-manage-mcp\orchestrator.sqlite3`

Override with environment variable `OLLAMA_MCP_DATA_DIR`.

Other optional environment variables:

- `OLLAMA_HOST` — default `http://127.0.0.1:11434`
- `OLLAMA_MODEL` — default `qwen3-coder:30b`
- `OLLAMA_KEEP_ALIVE` — default `5m`
- `OLLAMA_NUM_PREDICT` — default `2048`

## Important implementation notes

- The worker is deliberately serial: one Qwen request at a time, appropriate for a single local GPU/CPU setup.
- Queued/running tasks are recovered as queued after a server restart.
- Task turns and model responses are persisted before being returned.
- A task is a persistent conversation with Qwen, not a filesystem coding agent.
- The prototype uses a background worker so MCP submission returns quickly.
- This is a development prototype, not a hardened multi-user service.

## Troubleshooting

- If Freebuff cannot start the server, verify the absolute Python and script paths.
- Run `.\test-ollama.ps1` to verify the Ollama API.
- If the model is missing, run `ollama list` and set `OLLAMA_MODEL` to the exact tag.
- MCP uses stdout for protocol messages. Do not add `print()` debugging to `server.py`; use stderr logging instead.
