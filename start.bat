@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   Calculus Vision 空间数学实验室 - 一键启动
echo ============================================

where node >nul 2>&1
if %errorlevel% neq 0 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 18+。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [信息] 首次运行，正在安装依赖...
  call npm install
  call npm run sync:mediapipe
)

echo [信息] 正在启动本地服务，就绪后将自动打开 http://localhost:5173/ ...
echo [提示] 请勿直接双击 index.html；打开页面后点击顶部「开启摄像头体感」即可使用本地手势识别。
echo [隐私] 所有摄像头视频与手部关键点推理均在浏览器本地完成，不会上传服务器。
call npm run dev -- --open
pause
