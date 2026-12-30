# GPU offload: rented GPU servers (Thunder Compute and other)

The engine stays local. Its assistant, editor and MCP bridge run in the browser and on this
machine; nothing leaves the machine unless the user points a tool at a GPU service of their own.
This page describes how to add a **rented GPU server** as that service, so heavy work can be
offloaded when wanted: Qwen (Continue and the editor pane) and TRELLIS.2 3D generation.

| Local by default | Rented GPU server (opt-in) |
|---|---|
| Ollama Qwen, the editor page, the engine's MCP bridge (`127.0.0.1:5245`), matting (BiRefNet), point-cloud meshing, motion capture | vLLM or Ollama with Qwen over an OpenAI-compatible API; `trellis-server` (TRELLIS.2) on CUDA; optional Thunder Compute MCP to create, watch and delete the instance |

The rule from [assistant-architecture.md](assistant-architecture.md) does not change: the
engine's own code keeps no new npm dependencies, and big GPU work runs outside it as a separate
service reached through the assistant's tool table.

```mermaid
flowchart LR
  subgraph Local["This machine (always)"]
    VS["VS Code + Continue<br/>tool loop, project files"]
    Pane["Editor 🤖 Assistant pane<br/>router, subtasks, tools"]
    Page["Engine page<br/>assistantTools.js<br/>Objects panel"]
    Ollama["Ollama (local Qwen)<br/>127.0.0.1:11434"]
    Bridge["Engine MCP bridge<br/>127.0.0.1:5245"]
    Matte["Matte service (BiRefNet)<br/>127.0.0.1:8081"]
  end

  subgraph Rent["Rented GPU instance (Thunder Compute, …)"]
    Inference["Qwen3-Coder<br/>vLLM / Ollama<br/>OpenAI /v1"]
    Trellis["trellis-server (CUDA)<br/>TRELLIS.2 /jobs, /generate"]
  end

  VS -- "OpenAI /v1 (opt-in model)" --> Inference
  VS -- "/route-task" --> Bridge
  VS -- "MCP tools" --> Bridge
  Bridge -- "SSE + token" --> Page
  Pane -- "local: /api/chat" --> Ollama
  Pane -- "online/GPU endpoint (opt-in)" --> Inference
  Pane -- "tools" --> Page
  Page -- "modelFromPhoto → POST /jobs" --> Trellis
  Page -- "cutout first (local)" --> Matte
  Agent["MCP client (Claude Code,<br/>Continue)"] -- "Thunder MCP (OAuth)" --> Thunder["Thunder Compute API<br/>create / list / delete / run_command"]

  classDef opt stroke-dasharray: 5 5;
  class Inference,Trellis,Thunder opt;
```

## What can be offloaded, and how it is enabled

### 1. Qwen coding model (Continue and the editor pane)

Any OpenAI-compatible endpoint works: vLLM's server, Ollama's `/v1`, or a proxy in front of
them. Point the client at it and pick the model in the client's own model menu (the explicit
human boundary for paid or remote models).

- **Continue**: add a model to `~/.continue/config.yaml` next to the local one, with
  `apiBase` at the GPU server's `/v1` (or `http://localhost:11434/v1` through an SSH tunnel):

  ```yaml
  - name: Qwen3 Coder 30B - Rented GPU
    provider: openai
    model: qwen3-coder-agent          # the name the GPU's server serves
    apiBase: https://<instance-host>/v1
    apiKey: ${{ secrets.GPU_API_KEY }} # any value if the server has no key
    capabilities:
      - tool_use
    defaultCompletionOptions:
      contextLength: 40960            # set on the GPU server (num_ctx / max_model_len)
      temperature: 0.1
      maxTokens: 4096
  ```

  Keep `provider: openai` for the same reason as the local setup: Continue's Ollama provider
  drops tools after the first tool result (docs/local-ai-continue.md). To make a routed role
  use the rented model, put its name in `.continue/intent-router.json` under `taskModels`, or
  switch to it in the model menu. The GPU server must serve a tool-calling model with a
  context at least as large as `contextLength`.
- **Editor pane**: fill in the **Online / GPU endpoint** section (URL, model, key, allow box).
  A role value written `online:<model>` or `remote:<model>` in **Task-specific models** runs
  that role on this endpoint first; without the prefix it stays a fallback after a crash.
  Other roles stay on local Ollama.
- **Intent router**: keep it on the cheap local model (`routerModel`); it only classifies.
  Do not send the router to the rented GPU.

### 2. TRELLIS.2 3D generation

Run the same `trellis-server` contract on the GPU instance (`GET /health`, `POST /jobs` and
`GET /jobs/{id}`, or `POST /generate`; see [local-3d-generation.md](local-3d-generation.md)).
The editor uses `/jobs` when it exists, else `/generate`.

There are two ways to connect the editor:

1. **SSH tunnel (recommended)**: forward the instance's local port to this machine and keep
   the editor's default address. No public port, no CORS setup, no opt-in box needed:
   `ssh -N -L 8080:127.0.0.1:8080 <user>@<instance-host>`, then **Model server** stays
   `http://127.0.0.1:8080`.
2. **Direct https URL**: put the instance's `https://…:8080` in **Model server** and tick
   **Allow a rented GPU server** in 📦 Objects. The server must allow the editor's origin
   (trellis.cpp sends `Access-Control-Allow-Origin: *`; behind a proxy, allow
   `http://localhost:5173`). Plain `http://` to another host is refused.

The assistant's `modelFromPhoto` tool can carry `server: "<url>"`; **the ticked box in
📦 Objects is still the user's permission**. Without it, a remote URL fails with a message
that says to tick the box (and the model cannot tick it). Matting stays local: the photo is
cut out here (BiRefNet or its own alpha), only the cut-out PNG goes to the GPU and the GLB
comes back.

## Thunder Compute (and other rented GPUs)

### Create the instance

Thunder Compute exposes an MCP server at `https://thundercompute.com/mcp` (Streamable HTTP,
OAuth in the browser, no API token). Its tools include `create_instance`, `list_instances`,
`modify_instance`, `delete_instance` and `run_command`, plus GPU pricing/availability and
snapshots; the agent can create an instance, run setup commands, watch the job and tear it
down. No local installation.

- **Claude Code**: `claude mcp add --transport http thunder-compute https://thundercompute.com/mcp`,
  then complete sign-in with `/mcp`.
- **Continue**: Continue supports remote entries (`type: streamable-http`, `url`), but its
  IDE OAuth flow is not documented for streamable HTTP. If the connect prompt cannot finish
  sign-in, use the Thunder CLI (`tnr`) or the Thunder web console to create the instance, and
  use the MCP server from Claude Code for the agent-driven path.
- **Cursor** (for reference): `.cursor/mcp.json` with
  `{ "mcpServers": { "thunder-compute": { "type": "http", "url": "https://thundercompute.com/mcp" } } }`.

Only enable the Thunder MCP server when you want an agent to manage paid GPU instances: it can
create billable instances and run commands on them. Delete the instance when the work is done
(or use a short-lived one); never leave a GPU running by accident. Provider prices change;
compare cost per workload (see the token/second and seconds-per-model measurements below),
not only the hourly rate.

### RunPod as the provider

RunPod (https://www.runpod.io/pricing) works the same way, without an MCP step: deploy a
GPU Pod from a CUDA template, open an SSH session, and follow the steps below. RunPod does
not need the Thunder MCP server; manage the Pod from the RunPod console (or its REST API).
On-demand Secure Cloud Pods, billed per second, checked December 2026: RTX 4090 24 GB
$0.89/h, L40S 48 GB $1.09/h, RTX 5090 32 GB $1.39/h, RTX A6000 48 GB $0.69/h, A100 PCIe
80 GB $2.09/h, A100 SXM 80 GB $2.19/h. Storage adds about $0.10/GB per month (idle volume
$0.20/GB per month). Use the Pod's exposed HTTPS port for the editor and Continue, or an
SSH tunnel to a localhost port.

### Prepare the instance

Pick the GPU class for the job (for example an RTX A6000 48 GB for a balance of VRAM and
price, a 4090/5090-class card for faster single jobs, or an A100 80 GB for larger models or
several agents at once). A CUDA Linux template with enough disk for the weights (TRELLIS.2 q4
is about 7 GB, plus the model and app) and enough RAM for the chosen Qwen context.

1. Serve Qwen with an OpenAI-compatible API, for example:
   - vLLM: `vllm serve <model> --served-model-name qwen3-coder-agent --max-model-len 40960`
   - or Ollama: `ollama pull qwen3-coder:30b`, create `qwen3-coder-agent` with
     `num_ctx 40960`, and expose `/v1` (`OLLAMA_HOST=0.0.0.0:11434` behind a reverse proxy,
     or keep it local and use an SSH tunnel).
   The model's VRAM plus KV cache must fit: an 18 GB (Q4) 30B model leaves little room for a
   long context on 24 GB; 48 GB gives headroom, and 80 GB is for several agents or bigger
   contexts. If TRELLIS.2 and Qwen share one GPU, size for both or run them one after the
   other.
2. Run TRELLIS.2: `trellis-server` from trellis.cpp's CUDA build, with the `ilintar/trellis2-gguf`
   `q4` weights (or the reference TRELLIS.2 service behind the same contract), listening on
   that machine's `127.0.0.1:8080`. Keep it on localhost and reach it with an SSH tunnel
   unless you put an authenticated HTTPS reverse proxy in front of it.
3. Put the API behind HTTPS for direct browser use (a TLS-terminating proxy on the instance,
   or the provider's exposed port) and do not expose the matte service or Ollama's admin
   API to the public internet.

Keep credentials out of the repo: `~/.continue/.env` for Continue secrets
(`GPU_API_KEY`), the pane's key in this browser's local storage only.

## Check that it is offloaded

- **Continue / pane**: the subagent card shows model, tokens/s and elapsed time; with a
  remote endpoint the prompt/result round trip is on the instance and the card's model name is
  the `online:` model. In Continue the model menu shows the rented model's name.
- **TRELLIS.2**: 📦 Objects › Import/Export › A photo to 3D says the server it used; the
  job's progress text comes from the remote `/jobs`. `curl http://127.0.0.1:8080/health`
  through the tunnel or `curl https://<host>/health` checks the server directly.
- **Cost**: count instance hours from the provider's console and delete idle instances.
  Measure before choosing a class: tokens/s for the exact Qwen quantization and context,
  seconds per generated model at 512/1024, and whether both workloads run together.

## Limits and safety

- Remote model and TRELLIS endpoints are opt-in in every client: the pane's allow box, the
  📦 Objects checkbox, and Continue's model choice. Nothing is sent to a rented GPU unless
  the user enables it.
- The editor's model server must be `https` unless it is `localhost` (use the SSH tunnel);
  plain HTTP to a remote host is refused.
- The engine's own MCP bridge still listens on `127.0.0.1` only and keeps its token; a rented
  GPU never connects back to the editor. The Thunder MCP server is a separate client-side
  connection from the agent to Thunder's API, not part of the engine's tool table.
- A rented instance is a machine you do not control: put only the cut-out image and prompts
  you are willing to send there, and tear the instance down when idle.
