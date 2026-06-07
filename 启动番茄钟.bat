@echo off
chcp 65001 >nul
title 🍅 番茄钟

:: 尝试启动 Electron 版本
set APP_DIR=%~dp0pomodoro-electron
if exist "%APP_DIR%\node_modules\electron\dist\electron.exe" (
    start "" "%APP_DIR%\node_modules\electron\dist\electron.exe" "%APP_DIR%"
    goto end
)

:: 回退到 Python 版本
if exist "%~dp0pomodoro.py" (
    start "" pythonw "%~dp0pomodoro.py"
    goto end
)

echo 未找到番茄钟应用，请确保 Node.js 已安装
pause

:end
exit
