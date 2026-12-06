Set-Location $PSScriptRoot

function Find-Python {
  $candidates = @(
    ".\backend\.venv\Scripts\python.exe",
    "python"
  )
  foreach ($c in $candidates) {
    if ($c -eq "python") { return $c }
    if (Test-Path $c) { return (Resolve-Path $c).Path }
  }
  return "python"
}

$python = Find-Python
if (-not (Test-Path ".\frontend\dist\index.html")) {
  Write-Host "frontend/dist not found. Building frontend..." -ForegroundColor Yellow
  if (Get-Command npm -ErrorAction SilentlyContinue) {
    Push-Location .\frontend
    npm install
    npm run build
    Pop-Location
  } else {
    Write-Host "npm not found. Install Node.js or keep an existing frontend/dist build." -ForegroundColor Red
  }
}

& $python ".\desktop_app.py"
if ($LASTEXITCODE -ne 0) {
  Write-Host ""
  Write-Host "App exited with code $LASTEXITCODE" -ForegroundColor Red
  Read-Host "Press Enter to close"
}
