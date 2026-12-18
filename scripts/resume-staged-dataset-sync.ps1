$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$tokenPath = Join-Path $projectRoot '.cache\dataset-sync\runtime-token.txt'
if (-not (Test-Path -LiteralPath $tokenPath)) {
  throw 'Token local ausente. Configure um novo segredo DATASET_SYNC_TOKEN no Worker e salve o mesmo valor em .cache\dataset-sync\runtime-token.txt.'
}

$env:DATASET_SYNC_URL = 'https://vigilant-public-data.tersandropbs.workers.dev/_ops/datasets/sync'
$env:DATASET_SYNC_TOKEN = [System.IO.File]::ReadAllText($tokenPath).Trim()
$env:R2_BUCKET_NAME = 'parauapebas-public-sources'
$env:DATASET_SYNC_MAX_NEW_ROWS = '75000'

Push-Location $projectRoot
try {
  npm run datasets:sync -- --apply --skip-r2
  if ($LASTEXITCODE -eq 75) {
    Write-Warning 'A sincronização está pausada pela cota diária do D1. Os arquivos importados permanecem aproveitáveis. Execute este script novamente após a renovação da cota.'
    return
  }
  if ($LASTEXITCODE -ne 0) { throw 'A retomada da sincronização falhou. Consulte o log acima antes de repetir.' }
} finally {
  Pop-Location
}
