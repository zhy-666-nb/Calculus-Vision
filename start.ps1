$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  Calculus Vision 空间数学实验室 - 一键启动" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "未检测到 Node.js，请先安装 Node.js 18+。"
    exit 1
}

if (-not (Test-Path "node_modules")) {
    Write-Host "[信息] 首次运行，正在安装依赖..." -ForegroundColor Yellow
    npm install
    npm run sync:mediapipe
}

Write-Host "[信息] 正在启动本地服务，就绪后将自动打开 http://localhost:5173/ ..." -ForegroundColor Green
Write-Host "[提示] 请勿直接双击 index.html；打开页面后点击顶部「开启摄像头体感」即可体验本地手势交互。" -ForegroundColor Cyan
Write-Host "[隐私] 所有摄像头视频与手部关键点推理均在浏览器本地完成，不会上传服务器。" -ForegroundColor DarkGray
npm run dev -- --open
