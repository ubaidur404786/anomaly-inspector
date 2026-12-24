# Creates .venv and installs everything. Run from the project folder.
$ErrorActionPreference = "Stop"
$index = "https://download.pytorch.org/whl/cu130"   # PyTorch with NVIDIA GPU support
if (-not (Test-Path .venv)) { uv venv --python 3.12 .venv }
if (-not (Test-Path requirements.txt)) {
    uv pip compile requirements.in -o requirements.txt --python .venv --extra-index-url $index --index-strategy unsafe-best-match --emit-index-url
    if ($LASTEXITCODE -ne 0) { throw "Could not resolve the library versions" }
}
uv pip install --python .venv -r requirements.txt --index-strategy unsafe-best-match
if ($LASTEXITCODE -ne 0) { throw "Install failed" }
Write-Host "SETUP DONE"
