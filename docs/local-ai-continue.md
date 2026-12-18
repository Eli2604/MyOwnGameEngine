# Fixing tests with a local AI (Continue + Ollama)

How this repo is set up so that [Continue](https://continue.dev) in VS Code, running a local model
through Ollama, fixes failing tests by itself: it runs the test, reads the code, edits it and runs
the test again, without you typing the commands.

## What is where

| File | What it does |
|---|---|
| [.continue/rules/project.md](../.continue/rules/project.md) | Rules sent with every chat in this repo: the layout, how to run one test, never edit `vendor/`, fix the code not the test, use the tools instead of handing out steps. |
| [.continue/rules/context-budget.md](../.continue/rules/context-budget.md) | Rules sent with every chat: the model's token budget, check sizes before reading, split the work, hand over before it runs out, and when to ask for a bigger model. |
| [.continue/prompts/fix-test.md](../.continue/prompts/fix-test.md) | The `/fix-test` command: run → read → edit → rerun (3 tries at most) → report. No commit. |
| [.continue/prompts/resume.md](../.continue/prompts/resume.md) | The `/resume` command: carry on from `.continue/handoff.md` (in a new chat, or after switching models). |
| [.continue/failing-tests.md](../.continue/failing-tests.md) | One brief per failing test, easiest first: the command to run, the error, the files to look at. |
| `.continue/handoff.md` | Written by the model when it hands a task over (not in git). |
| [scripts/ctx.mjs](../scripts/ctx.mjs) | `npm run ctx -- size / lines / find`: bounded views of the code (sizes in tokens, at most 150 lines, at most 40 matches), so one read cannot fill the model's memory. |
| [.continue/mcpServers/engine.yaml](../.continue/mcpServers/engine.yaml) | The engine editor's tools for the model, through [scripts/mcp-server.mjs](../scripts/mcp-server.mjs): see *The engine's tools (MCP)*. |
| `~/.continue/.env` | Your secrets (not in the repo): `ENGINE_MCP_TOKEN` (the editor bridge's token), `ANTHROPIC_API_KEY`. |
| `~/.continue/config.yaml` | Your own Continue config (not in the repo): the models and their context size. |

## Intent routing and task-specific models

Large requests should not be sent as one oversized agent turn. Use `/route-task` before the first code read:

```text
/route-task
Fix the failing materials test, then review the same change in the editor because it affects
the opened crate in 📦 Objects.
```

The command runs `scripts/intent-router.mjs` with the cheap `routerModel` configured in
[.continue/intent-router.json](../.continue/intent-router.json). The router:

1. Finds the intent and whether it is codebase context, implementation, review, research, browser use,
   hosting, tests, editor, Objects, generation, motion, notes or files.
2. Splits it into short subtasks.
3. Assigns each subtask a task model from `taskModels`.
4. Assigns a small engine MCP tool subset from `engineGroups`.
5. If the router model fails, tries the local models in `routerFallbacks`, then a word-based fallback.

Example:

```json
{
  "routerModel": "qwen2.5-coder:1.5b",
  "routerFallbacks": [],
  "taskModels": {
    "coding": "qwen3-coder-agent",
    "test": "qwen3-coder-agent",
    "implementation": "qwen3-coder-agent",
    "context": "qwen3-coder-agent",
    "review": "qwen3-coder-agent",
    "research": "qwen3-coder-agent",
    "browser": "qwen3-coder-agent",
    "hosting": "qwen3-coder-agent",
    "strong": "qwen3-coder-agent-40k",
    "editor": "qwen3-coder-agent"
  },
  "engineGroups": {
    "scene": "look,scene",
    "objects": "look,objects",
    "generation": "look,generate"
  }
}
```

Run it manually with:

```powershell
npm run intent-route -- "Fix test/materials.test.js"
npm run intent-route -- "Bevel the opened crate" --model qwen2.5-coder:1.5b
```

### Crash and context-overflow fallback

The editor pane (🤖 Assistant) runs its own router and subtasks, so it shows a live card per agent with
the prompt, elapsed time, tokens/s and CPU/GPU share. If a subtask crashes with a context overflow
(or a tool, server or model error), the pane retries it on another model: first the local models in
the **Fallbacks** field, then the **Online fallback** (an OpenAI-compatible endpoint such as OpenRouter
for Claude) when the allow box is ticked. A retry uses a short conversation (system prompt + that
subtask) so the larger window does not fill up again.

In Continue the model cannot change during a turn. On a context-overflow error the agent stops,
writes `.continue/handoff.md` and tells you to switch to **Qwen3 Coder 30B - 40k (more memory)** or
**Claude Opus 5.5 - online** in the model menu, then type `/resume`. The diagrams of both flows are in
[assistant-architecture.md](engine/assistant-architecture.md#intent-routing-and-subtask-budgets).

Continue cannot change model roles by itself once the agent turn has started. When the route names a model
different from the one selected in Continue, switch to that model in the Continue model menu and resume with
`/resume` or `/route-task`. The model menu choice is the explicit human approval boundary for paid or stronger
models. Use the same router for the editor pane: set **Router** to a cheap Ollama model and JSON **Task-specific
models** to names for `general`, `editor`, `objects`, `generation`, `animation`, `annotations` or `coding`.

Tool subsets are also part of routing. Continue's [engine.yaml](../.continue/mcpServers/engine.yaml) should stay
small and list only groups common to its current task. Regenerate or update the `--tools` argument instead of
loading every engine tool. The `/route-task` plan says which groups are needed; code-only tasks use no engine
groups. Engine edits remain previews and must not be applied by the task agent unless the user has enabled the
editor preview's Apply action or the MCP tool call has `apply: true`.

## Rented GPU server (offload when wanted)

To run Qwen (or TRELLIS.2) on a rented GPU such as Thunder Compute instead of this laptop, add an
OpenAI-compatible model for the GPU server's vLLM/Ollama endpoint to `~/.continue/config.yaml` and
switch to it in the model menu; the pane's **Online / GPU endpoint** plus `online:<model>` in
**Task-specific models** does the same for one role. TRELLIS.2 uses the 📦 Objects **Model server**
and **Allow a rented GPU server** box. Thunder Compute's MCP server (OAuth, no token) lets an agent
create and delete the instance. Setup, configs and safety notes: [gpu-offload.md](engine/gpu-offload.md).

## Subagent progress

The editor assistant shows live subagent cards while a routed request runs:

- router model and intent
- subtask number and role
- task model selected
- current phase (classifying, Ollama generation, tool call, response)
- tool name and bounded arguments
- completed or failed state

The cards are informational. They do not expose hidden chain-of-thought or a model's internal reasoning;
they show only the model name, task, tool activity and result state.

## Small window: budget, handover, bigger models

A local model has about 20 000 tokens of context. It cannot see how much it has used, nor enlarge
it, so the rules make it work like someone with a small notebook:

- **Budget**: it estimates what it has read (1 token ≈ 3.5 characters), checks a file's size before
  reading it (`npm run ctx -- size`), reads big files in parts (`find`, then `lines`), and never
  runs a command with long output.
- **Split**: it breaks the task into small steps and checks each before the next.
- **Handover**: at about three quarters of its budget (or ~12 tool calls) it writes
  `.continue/handoff.md` (task, done, found with file:line, next steps, what it needs) and stops.
- **Escalate**: the handover says what it needs, and its last message says what to do:
  - *nothing more*: start a new chat (same model), type `/resume`.
  - *more memory*: pick **Qwen3 Coder 30B - 40k (more memory)** in the model menu, type `/resume`.
    Same model, 40 960 tokens, ~2 GB more RAM (close other programs; on 28 GB it is tight).
  - *a stronger model*: pick **Claude Opus 5.5 - online**, type `/resume`.

You can also switch the model in the menu in the middle of a chat: the new model gets the whole
chat so far. A new chat with `/resume` is cheaper, since it starts from the short handover instead.

**Claude (online)**: Claude Opus 5.5 through the Anthropic API (`provider: anthropic`), billed per
token: $4 per million in, $20 out; with `cacheBehavior` on, re-sent context is read from the cache at
$0.20 per million. Its window is capped at 200 000 tokens in the config. It needs an API key: create
one in the Claude Console (console.anthropic.com, *API keys*; a Console account is separate from
claude.ai) and put it in `~/.continue/.env` as `ANTHROPIC_API_KEY=sk-ant-...` (the config reads it
with `${{ secrets.ANTHROPIC_API_KEY }}`). The config sends no temperature and no thinking setting:
Opus 5.5 rejects both; left out, it decides itself how much to think.

## The model and the machine

- Agent model: `qwen3-coder-agent`, which is `qwen3-coder:30b` (Q4_K_M, 18 GB on disk; a mixture
  of experts, ~3B of its 30B parameters active per token) with a 20480-token context built in,
  served by Ollama. It supports tool calls (`ollama show qwen3-coder:30b` lists `tools`). Made once
  with this Modelfile (it shares the weights, no extra disk):

  ```text
  FROM qwen3-coder:30b
  PARAMETER num_ctx 20480
  PARAMETER temperature 0.1
  ```

  `ollama pull qwen3-coder:30b`, then `ollama create qwen3-coder-agent -f Modelfile`
- Autocomplete `qwen2.5-coder:1.5b`; embeddings `nomic-embed-text`.
- This PC: AMD Radeon 780M (integrated) and 28 GB RAM. Ollama runs the model on the CPU
  (`size_vram: 0` in `curl localhost:11434/api/ps`), about 21 GB in RAM at 20480. A step takes
  10–60 s (most of it reading the prompt; Ollama caches what it read before), the first after
  loading about 80 s.

### AMD CPU vs GPU

This laptop has no NVIDIA GPU and no `nvidia-smi`; Ollama uses the visible AMD Radeon 780M iGPU for
other workloads only when the loaded model/backend has AMD GPU support. `ollama ps` currently reports
`qwen3-coder:30b` as `100% CPU`, so this coding agent is executing entirely on CPU. That is consistent
with the 21 GB RAM process, not evidence that a subagent stopped or crashed.

Run `npm run agent-status` to show in the terminal:

- Ollama's loaded model rows
- Ollama's CPU/GPU processor label
- the active `.continue/handoff.md`, if one exists
- the Continue sessions folder

Continue itself does not expose a live subagent card in its chat; only the Copilot runner or a custom
Continue prompt can display model/tool progress. Use `ollama ps` or `npm run agent-status` in a second
terminal to see the active local model in real time. The editor Assistant pane shows a subagent card
before and during routed Ollama task calls.

## The settings that matter

In `~/.continue/config.yaml`, under the agent model:

```yaml
  - name: Qwen3 Coder 30B - Coding Agent
    provider: openai                     # not "ollama": see below
    model: qwen3-coder-agent
    apiBase: http://localhost:11434/v1   # Ollama's OpenAI-compatible endpoint
    apiKey: ollama                       # any value
    capabilities:
      - tool_use          # without this Continue does not give the model its tools
    chatOptions:
      baseAgentSystemMessage: |
        You are a coding agent in agent mode, working in the user's open workspace.
        Act only by calling the provided tools: ...
        Never write commands, tool arguments or code changes as text or code blocks for the user to apply.
        Keep going, one tool call after another, until the task is done; then reply briefly with what you did.
    defaultCompletionOptions:
      contextLength: 20480
      temperature: 0.1
      maxTokens: 4096
```

- **provider: openai** with Ollama's `/v1` endpoint, not `provider: ollama`. Continue 2.0's Ollama
  provider sends the tools only when the last message is the user's
  (`if (options.tools?.length && ollamaMessages.at(-1)?.role === "user")`), so after the first
  command's output the model gets no tools: it writes the next call as text
  (`[{"name": "read_file", …}]`) and the agent stops after one step. Its OpenAI provider sends them
  every turn. The `/v1` endpoint ignores a context size sent with the request, hence
  `qwen3-coder-agent` with `num_ctx` in its Modelfile; keep `contextLength` below equal to it.
- **baseAgentSystemMessage** replaces Continue's own agent instructions. Those tell the model how
  to format code blocks, and Devstral (the model used before) then wrote its tool calls as a JSON code block in its text
  ("let's run the test: ```json {"command": …}```") instead of calling the tool, so Continue runs
  nothing and the turn ends. Found on 2026-12-10 by replaying Continue's request to Ollama: with
  Continue's text no tool call, with this one `run_terminal_command` with the right command. The
  project rules are still added after it.
- **contextLength** becomes Ollama's `num_ctx`. At 8192 the agent's instructions and tool
  definitions take most of it, and the model forgets it has tools: it answers with steps for you
  to do by hand. 20480 leaves room for a test, a source file and the command output. The model
  supports far more, but the memory grows with it: about 21 GB in RAM at 20480 on 28 GB. Go
  higher only with other programs closed.
- **maxTokens** is the most the model may write in one answer. Continue reserves it out of the
  context, so it must stay well below `contextLength`. (At 16384 with a context of 8192 there was
  no room left for your message at all.)
- A copy of the config before these changes: `~/.continue/config.yaml.bak-2026-12-10`.
- Benchmark of Hybrid GPU vs CPU-only, the results, and the best performance settings:
  [local-ai-benchmark.md](local-ai-benchmark.md).

## Using it

1. Start Ollama (it runs as a service; check with `ollama ps`).
2. In VS Code, reload Continue (or the window) after changing the config.
3. In the Continue panel, pick **Agent** mode (the mode switch under the input box; Chat and Plan
   cannot edit files or run commands) and the model **Qwen3 Coder 30B - Coding Agent**.
4. Let it act without asking every time: open the tools menu in the Continue input bar and set
   the terminal command and file edit tools to **Automatic**. Left on "Ask first", you click
   *Accept* for each command and edit. In the same menu set the tools this task never needs to
   **Excluded** (`search_web`, `fetch_url_content`, `read_skill`, `read_currently_open_file`,
   `view_diff`): fewer tools, a shorter prompt, a model that stalls less.

   **Automatic is not enough for every command.** Continue checks each terminal command itself
   and asks anyway unless the command is on its built-in safe list (`ls`, `cat`, `head`,
   `git status|log|diff|show|branch`, `npm|yarn|pnpm test|run|build|start <something>`, …).
   `node --test …` is not on it, so it always asks. That is why the tests run through
   `npm run test:file -- …` (a script in `package.json`, `node --test` with the arguments passed
   on): on the safe list, it runs without asking.
5. **Start a new chat** (the `+` at the top) for each test. Old messages and tool output from a
   previous task fill the context and the model loses the thread.
6. Type `/fix-test`, then paste one block from [failing-tests.md](../.continue/failing-tests.md)
   (from `## n.` to the next `---`), and send.
7. When it reports, check the change in the Source Control view (`git diff`) and rerun the test
   yourself: `npm run test:file -- test/NAME.test.js`. Keep it or discard it there; nothing is
   committed.

### Why switching to qwen3-coder:30b may make a chat crash or stop

The model switch alone is not a context reset. Continue keeps the old conversation and adds all rules,
project context and currently offered tools to the new model. The 30B agent uses about 21 GB of RAM at
a 20k context and is near the 28 GB machine limit. A prompt already near 15k–17k tokens becomes unstable
when VS Code, browser, Ollama, another model or MCP tool output is also in memory.

Verified telemetry from 2026-12-10 shows `qwen3-coder-agent` using the OpenAI-compatible `/v1` endpoint and
continuing across tool results. It failed when prompts grew from 10k to 15k–17k, at which point the likely
cause is context pressure or generated output limits, not missing tools. The OpenAI provider is required:
Continue's Ollama provider drops tools after the first tool result in the version tested.

Use this sequence:

1. Start a new chat; do not switch models inside an already oversized chat.
2. Run `/route-task` first so code, editor and 3D work are separate.
3. Exclude unneeded MCP groups and `read_file`; use the bounded `npm run ctx` commands.
4. Keep `qwen3-coder-agent` at 20k for normal work. Use 40k only with other memory-heavy programs closed;
   more context means more RAM, not more reliability.
5. If the chat reports a provider or context error, remove the model switch and start `/resume` from
   `.continue/handoff.md`, rather than retrying the old conversation.

## When it still only describes the steps

- It does the first step (runs the test) and then writes `[{"name": …}]` as text: the model is
  on `provider: ollama` again (see above).
- It writes the command in a ```json block and stops: the `baseAgentSystemMessage` above is
  missing or Continue did not reload the config.
- The mode is not **Agent**, or the model has no `tool_use` capability in the config.
- Continue logs every request it sends, with the tools it offered and the answer, in
  `~/.continue/dev_data/0.2.0/chatInteraction.jsonl`; Ollama logs each call (tokens in, time) in
  `%LOCALAPPDATA%\Ollama\server.log`.
- It gives an empty answer after a tool result and the turn ends (seen 2026-12-10 after it read
  `test/materials.test.js`; the same request replayed to Ollama by hand went on with the right
  next step, with and without the old messages): exclude the unneeded tools (step 4), start a new
  chat, and type "continue" to give it another turn.
- After "Compact conversation" (or a long chat) it loses the plot, writes `<tool_call>` as text and
  stops (seen 2026-12-10). Continue fits a long chat into the window by dropping the oldest
  messages, or replacing them with a summary in the system message, and the user's task goes with
  them. In that run the overflow came from `read_file`: Continue's read_file has only `filepath`
  and always returns the whole file; the model asked three times for `"lines": "[360, 370]"` of
  `src/render/dogs.js` and got all 21 500 characters each time (80 000 characters of tool output in
  one chat). Now the rules say read_file has no range (use `npm run ctx -- lines`), `/fix-test`
  first writes the brief to `.continue/handoff.md`, and a model that no longer sees its task reads
  it from there. To rule it out completely, set **read_file** to *Excluded* in the tools menu: the
  model then reads only through `npm run ctx`, which is always bounded.
- Ollama is very slow (minutes for a step that took seconds): the PC is out of memory and
  swapping. Qwen at 20k takes ~21 GB of the 28; with VS Code, a browser and the rest, free memory
  fell to 0.5 GB on 2026-12-10. Close other programs; check with Task Manager (Memory).
- "Message exceeds context limit": one command printed more than fits in 20 000 tokens (seen
  2026-12-10: `git show` of a commit that touched 136 files, 72 000 characters). The rules forbid
  such commands; a brief that names the files and lines to change saves the model the search
  that leads to them. Start a new chat afterwards: the big output stays in the old one.
- The chat is long: start a new one.
- A big file got pulled in whole (`src/scenarios.js` has lines of thousands of characters): ask it
  to search the file instead.
- Check the request it got: Continue keeps each chat in `~/.continue/sessions/*.json`; an
  assistant message with `toolCalls` used its tools, one without only wrote text.
- Check that tool calling works at all, outside Continue:

  ```bash
  curl -s localhost:11434/api/chat -d '{"model":"qwen3-coder-agent","stream":false,
    "messages":[{"role":"user","content":"Run the test file test/materials.test.js."}],
    "tools":[{"type":"function","function":{"name":"run_terminal_command","description":"Run a shell command",
      "parameters":{"type":"object","properties":{"command":{"type":"string"}},"required":["command"]}}}]}'
  ```

  The answer should hold `tool_calls` with `run_terminal_command`, not a text reply.

## The engine's tools (MCP)

[.continue/mcpServers/engine.yaml](../.continue/mcpServers/engine.yaml) starts the engine's MCP server
([scripts/mcp-server.mjs](../scripts/mcp-server.mjs)) when Continue loads, so the model can look at and
change the scene in the running editor: `getScene`, `describe`, `placeObject`, `setParams`, `undo`…

### The token: `~/.continue/.env`

The bridge between the server and the editor page needs a token; Continue gives the server the one in
**`C:\Users\<you>\.continue\.env`**: your *user* folder's `.continue`, not the project's
`.continue/` (that one holds the rules and prompts and is in git; the token must not be).

```
ENGINE_MCP_TOKEN=<8–128 of A-Z a-z 0-9 _ ->
```

Open it with `code $env:USERPROFILE\.continue\.env` (PowerShell), or type `%USERPROFILE%\.continue` in
Explorer's address bar. Missing? Make one:
`node -e "require('fs').appendFileSync(require('os').homedir() + '/.continue/.env', '\nENGINE_MCP_TOKEN=' + require('crypto').randomBytes(18).toString('base64url') + '\n')"`
(not PowerShell's `>>`: Windows PowerShell writes UTF-16, which Continue cannot read).
The same file holds `ANTHROPIC_API_KEY=…` for the Claude model. After changing it, reload VS Code
(*Developer: Reload Window*).

### The server in Continue

- **See it:** Continue's sidebar › the gear (*Open settings*) at the top › tab **Tools**
  (“Manage MCP servers and tool policies”). Under **MCP Servers** is `engine`: a green dot when it runs,
  its tools when expanded, a reload button, and its error (red) when it failed to start.
- **The tool policies:** in the same tab, or in the chat box (Agent mode) the tools button
  (*Configure tools*): per tool *Ask first*, *Automatic* or *Excluded*. Set the engine tools you use
  to *Automatic*; *Excluded* ones are not sent at all (saves tokens).
- **Agent mode only:** in *Chat* mode no tools are sent; *Plan* mode sends only read-only ones.
- **Changed engine.yaml or .env?** Use the reload button by the server, or reload the window.
- **Its log:** the server's messages (its port and token, “connected”) show in the error text when it fails;
  otherwise *View › Output* › *Continue*.

### Connect the editor and use it

1. Start the editor: `npm run serve`, open http://localhost:5173/?mode=edit.
2. In it: 🤖 Assistant › 🔌 MCP bridge › port `5245`, the token from `ENGINE_MCP_TOKEN` › Connect.
   The pane remembers both; the token stays the same across restarts.
3. In Continue (Agent mode) ask e.g. “what is selected in the editor?” or “put a crate next to the
   selected wall”. If the model says the editor is not connected, it calls `bridgeStatus`, which tells why.

An edit tool only previews (`applyPreview` / `discardPreview`) unless called with `apply: true`; each applied
edit is one undo step.

**Only some tools.** The whole tool list goes with every request; all 102 tools are ~26 200 tokens,
more than the local model's window. `--tools` in engine.yaml picks tool groups and names. The sizes
are one measure for every group: the JSON of the group's tools as `tools/list` sends them, at ~4
characters a token (`node scripts/mcp-server.mjs --sizes` prints them; `bridgeStatus` adds ~85).
What the model reads is a little less (Continue passes it the name, description and schema, not the
titles and hints: `look,scene,world` is ~3 250 of its ~4 150).

| Group | Tools | ≈ tokens (chars/4) | before GH | Qwen3 Coder's own tokens |
|---|---|---|---|---|
| `look` | getScene, getSelection, describe, listObjectTypes, listMaterials, help, select, groundAt, screenshot | 1 050 | 1 150 | not measured yet |
| `scene` | placeObject, moveObject, deleteObject, setParams, setMaterial, applyPreview, discardPreview, undo, redo | 1 350 | 1 500 | not measured yet |
| `world` | weather, time of day, terrain, forests, play, pause, setMode, setPanes, listPeople | 1 700 | 2 000 | not measured yet |
| `files` | newScene, loadScene, exportScene, the examples, export and import an item | 1 300 | 1 600 | not measured yet |
| `notes` | the annotations: list, get, add, reply, resolve | 1 050 | 1 200 | not measured yet |
| `agents` | the agents' library: new, delete, kit, body, voice, skills, looks, showAgent | 2 100 | 2 600 | not measured yet |
| `body` | designBody, sculptBody, sculptFace, setAgentSculpt, groomBrush, dressAgent, garments | 3 800 | 4 600 | not measured yet |
| `animation` | listClips, getClip, makeClip, keyClip | 950 | 1 050 | not measured yet |
| `groups` | the 👥 Groups library | 1 050 | 1 250 | not measured yet |
| `materials` | the material library | 1 200 | 1 400 | not measured yet |
| `objects` | the 📦 Objects module: getObject, setObjectView, editMesh, previewBoolean, importTexture, setMaterialLayers, unwrapUV | 2 450 | 2 500 (3 100 before GG) | not measured yet |
| `movie` | the film script, shots, camera, playMovie, record | 2 050 | 2 500 | not measured yet |
| `scripts` | scripts: steps, events, dialogue, play | 6 350 | 6 350 (7 200 before GG) | not measured yet |
| `all` | all 102 (for Claude) | 26 200 | 29 500 (32 000 before GG) | not measured yet |

PLAN3 GH trimmed every group's descriptions and argument texts (defaults in brackets, no prose the
schema already says); the schemas are the same (types, enums, ranges, required).

**In the model's own tokens.** chars/4 is an estimate; the model's tokenizer decides. With Ollama
running and the model pulled, `node scripts/toolTokens.mjs` (or `node scripts/mcp-server.mjs --sizes
--ollama qwen3-coder-agent`) sends each group's tools to the model as Continue sends them (OpenAI
function tools, with `apply`), reads Ollama's `prompt_eval_count`, and takes off the same request
without tools; a nonce at the start of each request keeps Ollama's prompt cache from shortening the
count. `--api openai --base <url>` counts on an OpenAI-style server instead (`usage.prompt_tokens`),
`--groups look+objects,body` measures only those. The last column is to be filled from that run:
Ollama was not installed on the machine where GH was done, so the script was only tested against a
mocked server (test/toolTokens.test.js); the real numbers are not measured yet.

Ready-made `--tools` lines (with `bridgeStatus`):

| For | `--tools` | ≈ tokens |
|---|---|---|
| placing and changing things, weather, terrain (the default) | `look,scene,world` | 4 150 (was 4 700) |
| 📦 Objects work: read and show the object, edit its mesh, booleans, uv, textures, material layers | `look,objects` | 3 600 (was 3 700) |
| … with the material library | `look,objects,materials` | 4 700 (was 5 000) |
| … and placing it in the scene | `look,scene,objects` | 4 950 (was 5 200) |

The groups are `TOOL_GROUPS` in [src/editor/assistantTools.js](../src/editor/assistantTools.js). One
server listens on port 5245, and the config applies to every model, so for Claude change the args to
`all` (Continue restarts the server when the file changes), and back for Qwen. Or set single tools to
*Excluded* in Continue's tool settings: an excluded tool is not sent. `getScene` on a big scene is
long: let the model `describe` or `select` one thing instead.

**Tools loaded on demand (not in Continue).** Started with a `--tools` subset, the server also offers
`loadTools` and `unloadTools` (PLAN3 GG): the model adds or drops groups mid-chat, as the editor
pane's `moreTools` does, and the server tells the client its list changed
(`notifications/tools/list_changed`, `tools.listChanged: true`). Continue does not act on that: it
lists an MCP server's tools once, when it connects (`core/context/mcp/MCPConnection.ts` calls
`listTools` in `connectClient` only; registering notification handlers is a TODO there, and the CLI's
`MCPService.ts` is the same; continuedev/continue main, checked 2026-12-12). So engine.yaml passes
`--no-load` (the model is not offered a tool that would not help it) and the way for Continue stays
the static `--tools` line above: change it and reload the server. Clients that re-read their list
(Claude Code does) can start with `--tools look` and load the rest.

**The editor's own Chat** (🤖 Assistant, a model in Ollama) picks its tools from the question: *Tools ›
Picked from the question* (the default) sends `look` and the groups the question's words call for
(`pickToolGroups`: “add a jet on the deck” → look + scene, ~2 400 tokens; “make it rain” → look + world;
“make the lid thicker” → look + objects, but “build a bridge over the river” not: a word the 📦 Objects
share with the world counts only beside an object’s word, PLAN3 GH),
plus `moreTools`, with which the model loads a group the words missed. The groups stay for the rest of the
conversation (🗑 clears them). *All* sends every tool: only for a big model, on a CPU a local model
reads 30 000 tokens for ~15 minutes before it answers.

If Continue shows the server as failed: port 5245 in use (another `node scripts/mcp-server.mjs`, e.g.
Claude Code's), or `ENGINE_MCP_TOKEN` missing from `~/.continue/.env` (the server needs 8–128 of
`A-Z a-z 0-9 _ -`).

## Running the tests (for you and for it)

- One file: `npm run test:file -- test/NAME.test.js`; one test in it:
  `npm run test:file -- --test-name-pattern=start.of.its.name test/NAME.test.js`.
- All: `npm test` (`node --test "test/**/*.test.js"`; a folder, `node --test test/`, no longer
  works on Node 24).
- `test/camp.test.js` needs the `vendor/drones` submodule: `git submodule update --init`.

## Why not Devstral (replaced 2026-12-10)

The first agent model was `devstral:24b` (Q4_K_M). With every setting above in place and
Continue's requests captured through a logging proxy, it got two steps into a fix (ran the test,
read the test file) and broke down at the third, differently on different runs: an empty answer
(one token, then end), or a made-up tool *result* (`[TOOL_CALLS]{"content": "…/src/sim/creatures.js:new
THREE.MeshStandardMaterial(…"`, files that do not exist) that went on for 27 minutes. At ~2
tokens/s on this CPU each step also took 1–3 minutes. It was removed.

`qwen3-coder:30b` given the same three captured requests (Continue's exact messages and tools)
answered each with the right tool call, the third three times out of three: run the test, read
the test file, then `git log -S "new THREE.MeshStandardMaterial(" …` as the brief says. To repeat
that check with another model: capture Continue's requests through a small logging proxy (point
`apiBase` at it), then send them again with `"model"` changed and `max_tokens` capped.

Also on Windows: npm drops the quotes around an argument it passes on, so
`npm run test:file -- --test-name-pattern="a b"` reaches node as `--test-name-pattern=a b`.
Write test-name patterns without spaces (`a.b`; it is a regular expression).

## What a small local model does well, and not

The briefs 1–8 in `failing-tests.md` are local fixes in one or two files: good tasks for it.
The later ones (the frigate battle, save and load) need following state across many files and
long, slow tests; a bigger model does those better.
