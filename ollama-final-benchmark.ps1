# ============================================================
# Ollama Qwen3-Coder final benchmark: Hybrid GPU vs CPU-only
# Tests: hybrid 8K/12K/16K and CPU-only 8K/12K/16K
# Windows PowerShell 5.1+
# ============================================================

$ErrorActionPreference = "Stop"

# ---------------- CONFIGURATION ----------------
$Model = "qwen3-coder-hybrid-8k"
$OllamaUrl = "http://localhost:11434"
$Contexts = @(8192, 12288, 16384)
$Modes = @("Hybrid", "CPU-only")
$RunsPerConfiguration = 2
$OutputTokens = 1024
$SampleIntervalSeconds = 2
$KeepAlive = "10m"

# Safety: warn and skip starting a CPU-only configuration if free RAM
# is below this amount. CPU-only Qwen 30B can require substantial RAM.
$MinimumFreeRAMToStartCPU_GB = 5.0
# During inference, mark the run as memory-critical if available RAM
# falls below this threshold. The script does not forcibly kill Ollama.
$CriticalFreeRAM_GB = 1.5
$HardAbortFreeRAM_GB = 0.75
$HardAbortConsecutiveSamples = 3
$UnloadWaitSeconds = 120

$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$OutputDir = Join-Path $PWD "ollama-final-benchmark-$Stamp"
New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null

# ---------------- PROMPT WORKLOAD ----------------
$CorePrompt = @'
You are a senior TypeScript engineer reviewing a production-grade,
multi-tenant energy management system.

ARCHITECTURE:
- Node.js and TypeScript backend
- Domain-driven design
- MariaDB persistence
- MQTT device communication
- Homey local device integration
- MILP optimisation engine with 15-minute intervals
- Multi-tenant cloud architecture

DOMAIN:
Solar PV, home batteries, EV chargers, heat pumps, HVAC,
household consumption, grid import/export and dynamic tariffs.

REQUIREMENTS:
1. Enforce device power and SoC constraints.
2. EVs meet requested departure SoC when feasible.
3. Grid import respects contracted connection limits.
4. Missing or stale telemetry is never silently treated as zero.
5. Optimisation outputs are reproducible and auditable.
6. MQTT commands cannot cross tenant boundaries.
7. Concurrent optimisation requests cannot publish conflicting schedules.
8. Device failures preserve valid historical measurements.
9. Persist input snapshots, solver version, tariffs and constraints.
10. Detect infeasibility and provide actionable diagnostics.

EXISTING TYPESCRIPT:

interface Device {
  id: string;
  tenantId: string;
  type: "battery" | "ev" | "pv" | "heatpump";
  maxPower: number;
  minPower?: number;
  soc?: number;
  enabled: boolean;
}

interface Telemetry {
  deviceId: string;
  timestamp: number;
  power: number;
}

async function optimise(
  tenantId: string,
  devices: Device[],
  telemetry: Telemetry[]
) {
  const active = devices.filter(d => d.enabled);

  const totalPower = active.reduce((sum, device) => {
    const reading = telemetry.find(t => t.deviceId === device.id);
    return sum + (reading?.power || 0);
  }, 0);

  return { tenantId, totalPower, devices: active };
}

REVIEW TASK:
Analyse correctness, security, reliability, scalability and performance.
For every issue, explain the failure scenario, business impact,
technical remedy and tests. Include TypeScript interfaces and
pseudocode for a production-ready optimisation workflow.
Prioritise the ten highest-impact changes. Avoid generic advice.
'@

$ScenarioPrompt = @'
ADDITIONAL SCENARIOS:

1. Battery SoC is 70% at 10:00; next telemetry arrives at 10:45.
The optimizer runs every 15 minutes. Explain time-series alignment,
missing intervals, stale thresholds, estimation and safe fallback.

2. EV connects at 18:00 with 25% SoC, 60 kWh capacity, 11 kW charger,
and must reach 80% by 07:30. Account for efficiency, competing loads,
grid limits and infeasibility.

3. Two optimisation jobs start simultaneously for one tenant and publish
charging schedules. Address versioning, locking, idempotency, transaction
boundaries, cancellation and command ordering.

4. A device is wrongly assigned to another tenant. Enforce ownership at
repository, application, domain and messaging boundaries, not only
at initial device-list filtering.

5. PV telemetry stops while battery and EV telemetry continue. Preserve
history, mark uncertainty, degrade gracefully and prevent unsafe actions.

6. MILP solver reports infeasible. Distinguish invalid inputs, conflicting
constraints, unavailable assets and physical infeasibility. Suggest
diagnostics and recovery.

7. Query loads 200 devices x 96 quarter-hour readings. Explain indexes,
query plans, batching, aggregation and validation.

8. MQTT reconnects after outage and queued commands are replayed.
Address expiry, sequence numbers, idempotency, acknowledgements and
stale-command rejection.

9. Customer edits EV departure while an optimisation is in progress.
Address configuration versions, cancellation, rescheduling and atomic
result publication.

10. Reproduce an optimisation six months later. Persist input snapshot,
solver version, parameters, seed, tariffs, constraints and outputs.

11. MariaDB transaction commits but MQTT publication fails. Propose
outbox/inbox patterns, retry policies, delivery guarantees and
observability.

12. An asset reports physically impossible power or SoC values.
Propose validation, quarantine, quality flags and operator visibility.

13. An optimisation request arrives with a large portfolio and limited
compute budget. Discuss admission control, deadlines, prioritisation,
solver time limits and graceful degradation.

14. Tenant data is cached in a shared service. Explain cache key design,
authorization checks, invalidation and leakage prevention.

15. DST transition creates a local day with 23 or 25 hours. Explain
UTC storage, local schedules, quarter-hour indexing and tariff alignment.
'@

# Repetition makes the prompt large enough to exercise prompt ingestion.
$BaseWorkload = $CorePrompt + "`n`n"
for ($i = 1; $i -le 6; $i++) {
    $BaseWorkload += "DEEP REVIEW PASS $i`n" + $ScenarioPrompt + "`n"
}
$BaseWorkload += @'
FINAL RESPONSE:
Return an ordered top-10 remediation plan, concise TypeScript interfaces,
workflow pseudocode, test strategy, failure handling and observability.
Be specific and technically rigorous.
'@

# ---------------- HELPER FUNCTIONS ----------------
function Get-SystemMemory {
    $os = Get-CimInstance Win32_OperatingSystem
    [PSCustomObject]@{
        AvailableRAM_GB = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
        TotalRAM_GB = [math]::Round($os.TotalVisibleMemorySize / 1MB, 2)
    }
}

function Get-GPUSharedMemory {
    try {
        $counter = Get-Counter '\GPU Adapter Memory(*)\Shared Usage' -ErrorAction Stop
        $totalBytes = ($counter.CounterSamples | Measure-Object -Property CookedValue -Sum).Sum
        [math]::Round($totalBytes / 1GB, 2)
    }
    catch {
        $null
    }
}

function Get-OllamaPS {
    try { (& ollama ps 2>&1 | Out-String).Trim() }
    catch { "ollama ps unavailable: $($_.Exception.Message)" }
}

function Write-JsonFile($Data, $Path) {
    $Data | ConvertTo-Json -Depth 10 | Set-Content -Path $Path -Encoding UTF8
}

# ---------------- RUNNER ----------------
$Results = [System.Collections.Generic.List[object]]::new()
$Samples = [System.Collections.Generic.List[object]]::new()
$Errors = [System.Collections.Generic.List[object]]::new()

try { $null = Invoke-RestMethod "$OllamaUrl/api/tags" -TimeoutSec 10 }
catch { throw "Ollama API is not reachable at $OllamaUrl. Start Ollama and retry." }

Write-Host "Model: $Model" -ForegroundColor Cyan
Write-Host "Prompt characters: $($BaseWorkload.Length)"
Write-Host "Output folder: $OutputDir"
Write-Host "Configurations: Hybrid and CPU-only at 8K, 12K, 16K" -ForegroundColor Cyan

foreach ($Mode in $Modes) {

    # Unload the previous runner before switching execution mode.
    # This releases its GPU/CPU allocations and makes CPU-only preflight meaningful.
    if ($Mode -eq "CPU-only") {
        Write-Host "`nUnloading model before CPU-only tests..." -ForegroundColor Cyan
        try { & ollama stop $Model 2>&1 | Out-Host } catch {}

        $Waited = 0
        do {
            $MemAfterUnload = Get-SystemMemory
            Write-Host ("Waiting for memory release: {0} GB available" -f `
                $MemAfterUnload.AvailableRAM_GB) -ForegroundColor DarkGray
            if ($MemAfterUnload.AvailableRAM_GB -ge $MinimumFreeRAMToStartCPU_GB) { break }
            Start-Sleep -Seconds 5
            $Waited += 5
        } while ($Waited -lt $UnloadWaitSeconds)

        if ($MemAfterUnload.AvailableRAM_GB -lt $MinimumFreeRAMToStartCPU_GB) {
            Write-Warning "Available RAM did not recover to $MinimumFreeRAMToStartCPU_GB GB after unload. CPU-only tests may be skipped by preflight."
        }
    }

    foreach ($Context in $Contexts) {
        for ($Run = 1; $Run -le $RunsPerConfiguration; $Run++) {

            $Before = Get-SystemMemory
            if ($Mode -eq "CPU-only" -and $Before.AvailableRAM_GB -lt $MinimumFreeRAMToStartCPU_GB) {
                $warning = "SKIPPED CPU-only ctx=$Context run=$Run; available RAM=$($Before.AvailableRAM_GB) GB (threshold $MinimumFreeRAMToStartCPU_GB GB)."
                Write-Warning $warning
                $Errors.Add([PSCustomObject]@{Mode=$Mode; Context=$Context; Run=$Run; Error=$warning})
                continue
            }

            Write-Host "`n--- $Mode | context $Context | run $Run/$RunsPerConfiguration ---" -ForegroundColor Yellow

            # Unique nonce at the START of each request deliberately invalidates
            # prefix KV cache so prompt-evaluation speeds are comparable.
            $RunNonce = [guid]::NewGuid().ToString()
            $Prompt = "Benchmark run nonce: $RunNonce. Treat it as metadata only.`n`n" + $BaseWorkload

            $Options = @{
                num_ctx = $Context
                num_predict = $OutputTokens
                temperature = 0
                seed = 42
            }
            if ($Mode -eq "CPU-only") {
                $Options.num_gpu = 0
            }

            $Body = @{
                model = $Model
                prompt = $Prompt
                stream = $false
                keep_alive = $KeepAlive
                options = $Options
            } | ConvertTo-Json -Depth 8

            $Job = Start-Job -ArgumentList $OllamaUrl, $Body -ScriptBlock {
                param($Url, $RequestBody)
                try {
                    $response = Invoke-RestMethod -Uri "$Url/api/generate" `
                        -Method Post -ContentType "application/json" `
                        -Body $RequestBody -TimeoutSec 2400
                    return @{ Success=$true; Response=$response; Error=$null }
                }
                catch {
                    return @{ Success=$false; Response=$null; Error=$_.Exception.Message }
                }
            }

            $SampleNo = 0
            $CriticalSeen = $false
            $LowRAMSamples = 0
            $HardAbortCount = 0
            $HardAbortTriggered = $false

            while ($Job.State -eq "Running") {
                $SampleNo++
                $Mem = Get-SystemMemory
                $Gpu = Get-GPUSharedMemory
                $PsText = Get-OllamaPS

                if ($Mem.AvailableRAM_GB -lt $CriticalFreeRAM_GB) {
                    $CriticalSeen = $true
                    $LowRAMSamples++
                }

                if ($Mode -eq "CPU-only" -and $Mem.AvailableRAM_GB -lt $HardAbortFreeRAM_GB) {
                    $HardAbortCount++
                } else {
                    $HardAbortCount = 0
                }

                $Samples.Add([PSCustomObject]@{
                    Mode = $Mode
                    Context = $Context
                    Run = $Run
                    Sample = $SampleNo
                    Time = (Get-Date).ToString("o")
                    AvailableRAM_GB = $Mem.AvailableRAM_GB
                    TotalRAM_GB = $Mem.TotalRAM_GB
                    GPUSharedMemory_GB = $Gpu
                    CriticalRAM = ($Mem.AvailableRAM_GB -lt $CriticalFreeRAM_GB)
                    OllamaPS = $PsText
                })

                Write-Host ("RAM free {0} GB | GPU shared {1} GB | {2}" -f `
                    $Mem.AvailableRAM_GB, $Gpu, $Mode) -ForegroundColor DarkGray

                if ($Mode -eq "CPU-only" -and $HardAbortCount -ge $HardAbortConsecutiveSamples) {
                    $HardAbortTriggered = $true
                    Write-Warning "CPU-only run is being cancelled: available RAM stayed below $HardAbortFreeRAM_GB GB for $HardAbortConsecutiveSamples samples."
                    # Terminate the PowerShell client job to close its HTTP connection.
                    # Ollama should stop work when the client disconnects; verify runner status afterward.
                    Stop-Job $Job -Force -ErrorAction SilentlyContinue
                    break
                }

                Start-Sleep -Seconds $SampleIntervalSeconds
            }

            if ($HardAbortTriggered) {
                $JobResult = $null
                Remove-Job $Job -Force -ErrorAction SilentlyContinue
                $Errors.Add([PSCustomObject]@{
                    Mode=$Mode; Context=$Context; Run=$Run;
                    Error="Cancelled due to critical low available RAM."
                })
                try { & ollama stop $Model 2>&1 | Out-Host } catch {}
                Start-Sleep -Seconds 10
                continue
            }

            Wait-Job $Job | Out-Null
            $JobResult = Receive-Job $Job
            Remove-Job $Job

            if (-not $JobResult.Success) {
                $Errors.Add([PSCustomObject]@{
                    Mode=$Mode; Context=$Context; Run=$Run; Error=$JobResult.Error
                })
                Write-Warning "Request failed: $($JobResult.Error)"
                continue
            }

            $R = $JobResult.Response
            $PromptTPS = if ($R.prompt_eval_duration -gt 0) {
                [math]::Round($R.prompt_eval_count / ($R.prompt_eval_duration / 1e9), 2)
            } else { 0 }
            $GenerationTPS = if ($R.eval_duration -gt 0) {
                [math]::Round($R.eval_count / ($R.eval_duration / 1e9), 2)
            } else { 0 }

            $Result = [PSCustomObject]@{
                Mode = $Mode
                Context = $Context
                Run = $Run
                PromptTokens = $R.prompt_eval_count
                GeneratedTokens = $R.eval_count
                PromptTokensPerSecond = $PromptTPS
                GenerationTokensPerSecond = $GenerationTPS
                LoadSeconds = [math]::Round($R.load_duration / 1e9, 2)
                PromptEvalSeconds = [math]::Round($R.prompt_eval_duration / 1e9, 2)
                GenerationSeconds = [math]::Round($R.eval_duration / 1e9, 2)
                TotalSeconds = [math]::Round($R.total_duration / 1e9, 2)
                DoneReason = $R.done_reason
                OutputCharacters = $R.response.Length
                CriticalRAMObserved = $CriticalSeen
                CriticalRAMSampleCount = $LowRAMSamples
                OllamaPSAfter = (Get-OllamaPS)
                AvailableRAMAfter_GB = (Get-SystemMemory).AvailableRAM_GB
            }
            $Results.Add($Result)

            Write-Host "`nRESULT:" -ForegroundColor Green
            $Result | Format-List

            # Incremental save to retain data if a later CPU run is skipped/fails.
            $Results | Export-Csv (Join-Path $OutputDir "results.csv") -NoTypeInformation -Encoding UTF8
            $Samples | Export-Csv (Join-Path $OutputDir "memory-samples.csv") -NoTypeInformation -Encoding UTF8
            Write-JsonFile $Results (Join-Path $OutputDir "results.json")
            Write-JsonFile $Samples (Join-Path $OutputDir "monitoring.json")
            Write-JsonFile $Errors (Join-Path $OutputDir "errors.json")
        }
    }
}

# ---------------- FINAL SUMMARY ----------------
Write-Host "`n========== FINAL RESULTS (all runs) ==========" -ForegroundColor Cyan
$Results | Sort-Object Mode, Context, Run |
    Format-Table Mode, Context, Run, PromptTokens,
        PromptTokensPerSecond, GenerationTokensPerSecond,
        LoadSeconds, TotalSeconds, CriticalRAMObserved, DoneReason -AutoSize

Write-Host "`n========== WARM RUNS (run 2) ==========" -ForegroundColor Cyan
$Results | Where-Object { $_.Run -eq 2 } | Sort-Object Mode, Context |
    Format-Table Mode, Context, PromptTokens,
        PromptTokensPerSecond, GenerationTokensPerSecond,
        LoadSeconds, TotalSeconds, CriticalRAMObserved -AutoSize

Write-Host "`n========== MEMORY SUMMARY ==========" -ForegroundColor Cyan
$Samples | Group-Object Mode, Context, Run | ForEach-Object {
    $G = @($_.Group)
    $Ram = @($G | Where-Object { $null -ne $_.AvailableRAM_GB } |
        ForEach-Object { $_.AvailableRAM_GB })
    $Gpu = @($G | Where-Object { $null -ne $_.GPUSharedMemory_GB } |
        ForEach-Object { $_.GPUSharedMemory_GB })
    [PSCustomObject]@{
        Configuration = $_.Name
        Samples = $G.Count
        MinAvailableRAM_GB = if ($Ram.Count) { ($Ram | Measure-Object -Minimum).Minimum } else { $null }
        MaxGPUSharedMemory_GB = if ($Gpu.Count) { ($Gpu | Measure-Object -Maximum).Maximum } else { $null }
        CriticalRAMSamples = @($G | Where-Object { $_.CriticalRAM }).Count
    }
} | Format-Table -AutoSize

Write-Host "`nDone. Files saved to: $OutputDir" -ForegroundColor Green
Write-Host "Note: critical low RAM is flagged; script intentionally does not forcibly terminate Ollama." -ForegroundColor Yellow
