# Setup local dev for dingerbites-tcg-marketplace
$root = Split-Path -Parent $PSScriptRoot
$envLocal = Join-Path $root ".env.local"
$envBase = Join-Path $root ".env"

if (-not (Test-Path $envLocal) -and (Test-Path $envBase)) {
  Copy-Item $envBase $envLocal
  Write-Host "Created .env.local from .env"
}

function New-Secret { -join ((1..32) | ForEach-Object { "{0:x2}" -f (Get-Random -Maximum 256) }) }

$append = @"

# --- Marketplace TCG (added by setup-dev.ps1) ---
NEXT_PUBLIC_BASE_URL=http://localhost:3001
NEXT_PUBLIC_APP_URL=http://localhost:3001
DATABASE_URL=postgres://dingerbites:dingerbites@localhost:5433/dingerbites_marketplace
INTERNAL_SYNC_SECRET=$(New-Secret)
ECOMMERCE_SYNC_URL=http://localhost:3000/api/internal/sync/stock
MARKETPLACE_SYNC_URL=http://localhost:3001/api/internal/sync/stock
CRON_SECRET=$(New-Secret)
JWT_SECRET=$(New-Secret)
PLATFORM_FEE_PERCENT=10
SEED_ADMIN_EMAIL=admin@dingerbites.com
SEED_ADMIN_PASSWORD=Admin1234!
"@

$content = Get-Content $envLocal -Raw -ErrorAction SilentlyContinue
if ($content -notmatch 'DATABASE_URL=') {
  Add-Content -Path $envLocal -Value $append
  Write-Host "Appended marketplace variables to .env.local"
} else {
  Write-Host ".env.local already has DATABASE_URL"
}

Write-Host "Done. Start Postgres: docker compose up -d"
Write-Host "Then: npm run db:migrate && npm run db:seed && npm run dev -- -p 3001"
