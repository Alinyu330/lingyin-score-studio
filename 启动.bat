@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   聆音谱坊 · 本地服务
echo   通过 localhost 打开可启用麦克风录音
echo ============================================
echo.
where py >nul 2>nul
if not errorlevel 1 (
  start "Lingyin Score Server" /min py -m http.server 8765
  goto :started
)
where python >nul 2>nul
if not errorlevel 1 (
  start "Lingyin Score Server" /min python -m http.server 8765
  goto :started
)
echo 未找到 Python。你仍然可以直接双击 index.html 使用（麦克风不可用）。
echo.
pause
exit /b 1

:started
timeout /t 2 >nul
start "" "http://localhost:8765/index.html"
echo 服务地址：http://localhost:8765
echo 关闭网页后，可在任务栏关闭 "Lingyin Score Server" 窗口停止服务。
echo.
pause
