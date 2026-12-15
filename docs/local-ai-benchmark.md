# Ollama benchmark: Hybrid GPU vs CPU-only

How to run the benchmark script [ollama-final-benchmark.ps1](../ollama-final-benchmark.ps1), what it
measures, the results of the run on 2026-12-15, and the settings that give the best performance.

## What the script does

It sends a long, fixed code-review prompt to Ollama's `/api/generate` endpoint and measures:

- **Prompt tokens per second** (how fast the model reads the prompt)
- **Generation tokens per second** (how fast it writes the answer)
- **Load time**, prompt time, generation time and total time
- **Free RAM** and **GPU shared memory** every 2 seconds while the run is in progress

It tests two modes: **Hybrid** (part of the model on the GPU) and **CPU-only** (`num_gpu = 0`).
It tests three context sizes: **8192**, **12288** and **16384** tokens.
Each configuration runs twice. Run 1 loads the model; run 2 is the warm run.

To make every run fair, the prompt starts with a unique random string. That stops Ollama from
reusing the prompt cache from the previous run.

## Requirements

- Windows with PowerShell 5.1 or newer
- Ollama running at `http://localhost:11434`
- The model `qwen3-coder-hybrid-8k` pulled (or change `$Model` at the top of the script)
- Enough free RAM: CPU-only Qwen 30B needs about 19 GB

The script stops with an error if Ollama is not reachable.

## How to run it

From the project folder:

```powershell
powershell -ExecutionPolicy Bypass -File ollama-final-benchmark.ps1
```

Show progress, keep the terminal open, and let it finish. With the default settings it runs
12 configurations: 2 modes x 3 context sizes x 2 runs. That takes about 30-45 minutes.

The script writes its files to a new folder named `ollama-final-benchmark-YYYYMMDD-HHMMSS`
(for example [ollama-final-benchmark-20261215-075621](../ollama-final-benchmark-20261215-075621)).
It saves the results after each run, so data is kept if you stop it early.

## Settings at the top of the script

| Variable | Default | What it does |
|---|---|---|
| `$Model` | `qwen3-coder-hybrid-8k` | Model name to test |
| `$OllamaUrl` | `http://localhost:11434` | Ollama API address |
| `$Contexts` | `8192, 12288, 16384` | Context sizes (`num_ctx`) to test |
| `$Modes` | `Hybrid`, `CPU-only` | Modes to test |
| `$RunsPerConfiguration` | `2` | Runs per configuration |
| `$OutputTokens` | `1024` | Maximum tokens to generate (`num_predict`) |
| `$SampleIntervalSeconds` | `2` | Seconds between RAM samples |
| `$KeepAlive` | `10m` | How long Ollama keeps the model loaded |
| `$MinimumFreeRAMToStartCPU_GB` | `5.0` | CPU-only runs are skipped below this free RAM |
| `$CriticalFreeRAM_GB` | `1.5` | The run is flagged `CriticalRAM` below this free RAM |
| `$HardAbortFreeRAM_GB` | `0.75` | CPU-only runs are cancelled below this free RAM for 3 samples in a row |
| `$UnloadWaitSeconds` | `120` | Max wait for RAM to come back after unloading the model |

Each request uses `temperature = 0` and `seed = 42` so that the answers are repeatable.

Before the CPU-only phase, the script runs `ollama stop $Model` and waits for free RAM to
return. This releases the GPU and CPU memory of the Hybrid run.

## Output files

| File | Content |
|---|---|
| `results.csv`, `results.json` | One row per finished run: tokens, speeds, times, `DoneReason`, whether critical RAM was seen, and `ollama ps` after the run |
| `memory-samples.csv`, `monitoring.json` | One row per RAM sample (every 2 seconds): free RAM, total RAM, GPU shared memory, `CriticalRAM` flag, `ollama ps` |
| `errors.json` | Runs that failed, were skipped or were cancelled |

Note: the CSV and JSON files are written by Windows PowerShell with a UTF-8 byte order mark.
If a Node script reads them, remove the BOM first (`text.replace(/^\uFEFF/, '')`).

## Results of 2026-12-15

Machine: AMD Radeon 780M integrated GPU, 28 GB RAM (27.6 GB visible), Windows.
Model: `qwen3-coder-hybrid-8k`, prompt of about 3740 tokens.

### Finished runs

| Mode | Context | Run | Load (s) | Prompt (s) | Prompt tok/s | Gen (s) | Gen tok/s | Total (s) |
|---|---|---|---|---|---|---|---|---|
| Hybrid | 8192 | 1 | 47.51 | 197.50 | 18.94 | 127.05 | 8.06 | 372.13 |
| Hybrid | 8192 | 2 | 0.02 | 85.70 | 43.69 | 121.50 | 8.43 | 207.37 |
| Hybrid | 12288 | 1 | 40.39 | 144.73 | 25.86 | 124.02 | 8.26 | 309.20 |
| Hybrid | 12288 | 2 | 0.01 | 87.80 | 42.67 | 120.94 | 8.47 | 208.91 |
| Hybrid | 16384 | 1 | 38.63 | 129.44 | 28.92 | 123.45 | 8.30 | 291.55 |
| Hybrid | 16384 | 2 | 0.02 | 102.80 | 36.40 | 121.22 | 8.45 | 224.26 |
| CPU-only | 8192 | 1 | 31.01 | 51.40 | 72.78 | 88.56 | 11.56 | 171.02 |

Every run stopped at `DoneReason = length` (1024 generated tokens).

The run folder has **7 of the 12 expected results**. CPU-only at 8192 run 2, and CPU-only at
12288 and 16384, are not in the folder. There is no `errors.json`, so the script was probably
stopped before it finished those configurations. Treat the CPU-only numbers as one sample only.

### Memory

| Mode | Context | Run | Min free RAM (GB) | Free RAM after (GB) | Max GPU shared (GB) | Samples below 1.5 GB |
|---|---|---|---|---|---|---|
| Hybrid | 8192 | 1 | 0.04 | 0.90 | 1.69 | 86 of 115 |
| Hybrid | 8192 | 2 | 0.48 | 0.53 | 1.70 | 64 of 64 |
| Hybrid | 12288 | 1 | 0.39 | 0.43 | 1.75 | 74 of 97 |
| Hybrid | 12288 | 2 | 0.40 | 0.53 | 1.74 | 66 of 66 |
| Hybrid | 16384 | 1 | 0.17 | 0.52 | 1.79 | 68 of 91 |
| Hybrid | 16384 | 2 | 0.40 | 1.08 | 1.79 | 70 of 70 |
| CPU-only | 8192 | 1 | 1.01 | 1.03 | 0.47 | 44 of 54 |

`ollama ps` reported the model at `20%/80% CPU/GPU` (8192), `26%/74%` (12288) and `31%/69%`
(16384) in Hybrid, and `100% CPU` with 19 GB size in CPU-only.

## What the results show

1. **CPU-only was faster than Hybrid in this run.** At 8192, CPU-only generation was 11.56
   tokens/s against 8.06-8.43 for Hybrid. Prompt reading was 72.78 tokens/s against
   18.94-43.69. Total time was 171 s against 207-372 s. The Radeon 780M is an integrated GPU
   with only about 1.7 GB of shared memory, so most of the model stays on the CPU anyway.
   This agrees with [local-ai-continue.md](local-ai-continue.md): `ollama ps` showed
   `qwen3-coder:30b` at `100% CPU`.
2. **Warm runs are much faster.** Run 1 pays 31-48 s of load time; run 2 loads in 0.01-0.02 s.
   Run 1 also reads the prompt slower (19-29 tok/s against 36-44 tok/s).
3. **Context size changes memory more than speed.** Generation speed is almost the same at
   8K, 12K and 16K in Hybrid (8.26-8.47 tok/s). The model size grows from 4.3 GB at 8192 to
   5.1 GB at 16384, and free RAM drops.
4. **RAM was critical in every run.** All 7 runs went below 1.5 GB free RAM. Hybrid reached
   0.04-0.48 GB minimum. Close other programs before you run a model of this size.

## Ollama environment variables on Windows

The script sets `num_ctx`, `num_predict` and `num_gpu` for each request. Ollama itself has
server settings, which are environment variables. Ollama reads them only at start.

### Set a variable with PowerShell

`[Environment]::SetEnvironmentVariable` writes to the Windows environment. The third
argument is the scope:

- `"User"`: your account only. No administrator rights needed.
- `"Machine"`: all users on the PC. Needs an administrator PowerShell.
- `"Process"`: the current PowerShell window only. Ollama does not see it.

Example for the integrated GPU:

```powershell
[Environment]::SetEnvironmentVariable(
    "OLLAMA_IGPU_ENABLE",
    "1",
    "Machine"
)
```

Set more variables the same way:

```powershell
[Environment]::SetEnvironmentVariable("OLLAMA_LLM_LIBRARY", "vulkan", "Machine")
[Environment]::SetEnvironmentVariable("OLLAMA_KEEP_ALIVE", "30m", "Machine")
```

### Set a variable in the Windows GUI

Settings -> System -> About -> Advanced system settings -> Environment Variables.
Add or edit the variable under **User variables** or **System variables**.
This is the same as `"User"` and `"Machine"` in PowerShell.

### Restart Ollama after a change

1. Quit Ollama from the tray icon (right-click -> **Quit Ollama**).
2. Start Ollama again from the Start menu. If Ollama runs as a Windows service:
   `Restart-Service ollama` (in an administrator PowerShell).
3. Check the value in a **new** PowerShell window: `$env:OLLAMA_IGPU_ENABLE`.
   A variable set with `"Machine"` is also visible here.
4. Check the log `%LOCALAPPDATA%\Ollama\server.log`. The `server config` line lists
   every value Ollama read.
5. Run `ollama ps` and look at the `PROCESSOR` column: `100% CPU` or `20%/80% CPU/GPU`.

### Remove a variable

```powershell
[Environment]::SetEnvironmentVariable("OLLAMA_IGPU_ENABLE", $null, "Machine")
```

Then restart Ollama again.

### Variables that matter here

| Variable | Default | What it does |
|---|---|---|
| `OLLAMA_IGPU_ENABLE` | unset | Allow Ollama to select an integrated GPU. Default: Ollama drops integrated GPUs (for example Radeon 780M) and runs on the CPU. The log says `dropping integrated GPU; to enable, set OLLAMA_IGPU_ENABLE=1`. |
| `OLLAMA_VULKAN` | on | Use the Vulkan backend. On an AMD integrated GPU, Vulkan is often the only backend that works. |
| `OLLAMA_LLM_LIBRARY` | automatic | Force one backend, for example `vulkan` or `cpu`. |
| `OLLAMA_KEEP_ALIVE` | `5m` | How long Ollama keeps the model loaded when no request uses it. Set it longer to avoid the 31-48 s load time. |
| `OLLAMA_FLASH_ATTENTION` | automatic | Faster attention with less memory. Uses less memory for a long context. |
| `OLLAMA_KV_CACHE_TYPE` | `f16` | Memory per cached token: `f16`, `q8_0` or `q4_0`. `q8_0` uses about half the memory. |
| `OLLAMA_CONTEXT_LENGTH` | unset | Default context size when a request does not set `num_ctx`. |
| `OLLAMA_NUM_PARALLEL` | automatic | How many requests Ollama runs at once. Set `1` to give one request all the memory and speed. |
| `OLLAMA_MAX_LOADED_MODELS` | automatic | How many models stay loaded. Set `1` if RAM is tight. |
| `OLLAMA_HOST` | `127.0.0.1:11434` | Address and port of the API. The benchmark script uses `http://localhost:11434`. |
| `OLLAMA_ORIGINS` | localhost only | Other web addresses that may call the API. The editor's assistant pane needs this if it is not on localhost. |
| `OLLAMA_DEBUG` | off | More detail in the log. Set `1` to find why the GPU was not used. |

### Effect on this benchmark

With `OLLAMA_IGPU_ENABLE` unset, the Radeon 780M is dropped and Ollama uses the CPU. That
matches the CPU-only results below. With `OLLAMA_IGPU_ENABLE=1`, Ollama splits the model
between CPU and iGPU: the record `20%/80% CPU/GPU` in `ollama ps`. The Hybrid run in the
benchmark measured that split. On this machine, Hybrid was **slower** than CPU-only (see
*What the results show*). Test the variable before you keep it, and remove it if answers get
slower.

## Best settings for performance

Based on these measurements and on [local-ai-continue.md](local-ai-continue.md):

- **Run on CPU (`num_gpu = 0`).** It gave the highest generation and prompt speed here, and it
  does not compete for the small shared GPU memory. Do not set `num_gpu` unless you have a
  dedicated GPU with enough VRAM for the model. On an integrated GPU, leave
  `OLLAMA_IGPU_ENABLE` unset (or set it to `0`). Set it to `1` only to test the Hybrid mode
  yourself, then measure with this script. Do not keep it if it is slower.
- **Keep the model loaded.** Set `keep_alive` to a longer time (for example `10m` or `30m`)
  while you work. Loading cost 31-48 s each time; a warm request costs almost nothing.
  For all requests, also set `OLLAMA_KEEP_ALIVE` (for example `30m`) as an environment
  variable. The script's `$KeepAlive` value overrides it for the benchmark requests only.
- **Use the smallest context that fits the task.** More context costs memory (4.3 GB to
  5.1 GB from 8K to 16K) but does not make generation faster. For Continue chat, the guide
  recommends 20480 (`contextLength`) because the agent needs room for instructions, tools,
  a file and command output. For a short chat or a one-off question, a smaller context saves
  memory.
- **Send fewer tokens.** Prompt reading is the slowest part: 3740 prompt tokens took
  51-197 s. Keep `maxTokens` below `contextLength` (the guide uses 4096), and exclude tools
  and MCP groups you do not need.
- **Repeat runs before you decide.** Compare warm runs only (run 2), one after the other on
  the same machine. Results swing with the load on the machine.
- **Close other programs.** Free RAM below 1.5 GB marks the run as critical, and below
  0.75 GB the script cancels a CPU-only run.

## See also

- [local-ai-continue.md](local-ai-continue.md): the Continue + Ollama setup, the model
  `qwen3-coder-agent`, and the Continue settings that matter.
- [Performance and rendering](engine/performance-and-rendering.md): performance of the engine
  itself and `scripts/bench.js`.
