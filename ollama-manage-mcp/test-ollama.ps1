$ErrorActionPreference = "Stop"
$Base = if ($env:OLLAMA_HOST) { $env:OLLAMA_HOST.TrimEnd("/") } else { "http://127.0.0.1:11434" }

Write-Host "Checking Ollama at $Base"
try {
    $Version = Invoke-RestMethod -Uri "$Base/api/version" -TimeoutSec 5
    Write-Host "Ollama version: $($Version.version)"
    $Tags = Invoke-RestMethod -Uri "$Base/api/tags" -TimeoutSec 10
    Write-Host "Installed models:"
    $Tags.models | Select-Object name, size, modified_at | Format-Table -AutoSize
} catch {
    Write-Error "Could not reach Ollama. Check that Ollama is running and OLLAMA_HOST is correct. $($_.Exception.Message)"
}
