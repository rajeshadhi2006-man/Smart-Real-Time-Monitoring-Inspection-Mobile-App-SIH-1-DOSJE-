# Deploy MoSJE Nirikshan User App (Flutter Web) to Vercel 24/7 Cloud
param(
    [string]$ApiBaseUrl = "https://sih-command-backend.onrender.com/api"
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   MoSJE NIRIKSHAN USER APP - 24/7 CLOUD DEPLOYMENT       " -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "[1/3] Building Flutter Web release with Cloud API: $ApiBaseUrl" -ForegroundColor White

flutter build web --release --dart-define=API_BASE_URL=$ApiBaseUrl
if ($LASTEXITCODE -ne 0) {
    Write-Host "[!] Flutter Web build failed." -ForegroundColor Red
    exit 1
}

# Copy SPA rewrite config into build/web for direct Vercel static deploy
@"
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
"@ | Set-Content -Path "$PSScriptRoot\build\web\vercel.json" -Encoding UTF8

Write-Host "[2/3] Deploying User App Web bundle to Vercel Production..." -ForegroundColor Green
vercel deploy "$PSScriptRoot\build\web" --prod --yes
