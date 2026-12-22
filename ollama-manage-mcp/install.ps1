```powershell
$ErrorActionPreference = "Stop"

$Root = $PSScriptRoot
$VenvPython = Join-Path $Root ".venv\Scripts\python.exe"
$Requirements = Join-Path $Root "requirements.txt"

Write-Host "`n=== Ollama Manage MCP installer ===" -ForegroundColor Cyan

# Locate Python through the Windows Python Launcher
$PyLauncher = Get-Command py.exe -ErrorAction SilentlyContinue

if (-not $PyLauncher) {
    throw "Python Launcher (py.exe) not found. Install Python from python.org."
}

Write-Host "Using Python launcher: $($PyLauncher.Source)"

& $PyLauncher.Source -3 --version

if ($LASTEXITCODE -ne 0) {
    throw "Python 3 could not be started."
}

# Create virtual environment
if (-not (Test-Path $VenvPython)) {
    Write-Host "`nCreating virtual environment..."
    & $PyLauncher.Source -3 -m venv (Join-Path $Root ".venv")

    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $VenvPython)) {
        throw "Virtual environment creation failed."
    }
}

# Verify virtual environment
Write-Host "`nVerifying virtual environment..."
& $VenvPython --version

if ($LASTEXITCODE -ne 0) {
    throw "Virtual environment Python failed."
}

# Install dependencies
Write-Host "`nUpgrading pip..."
& $VenvPython -m pip install --upgrade pip

if ($LASTEXITCODE -ne 0) {
    throw "Pip upgrade failed."
}

Write-Host "`nInstalling dependencies..."
& $VenvPython -m pip install -r $Requirements

if ($LASTEXITCODE -ne 0) {
    throw "Dependency installation failed."
}

Write-Host "`n=== Installation successful ===" -ForegroundColor Green

Write-Host "`nPython executable:"
Write-Host $VenvPython

Write-Host "`nMCP server:"
Write-Host (Join-Path $Root "server.py")