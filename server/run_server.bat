@echo off
title YouTube MP3 Local Server

echo ====================================================
echo  YouTube MP3 Local Server
echo ====================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% equ 0 (
    set "NODE_CMD=node"
) else if exist "C:\Program Files\nodejs\node.exe" (
    set "NODE_CMD="C:\Program Files\nodejs\node.exe""
) else (
    echo [ERROR] Node.js was not found on this system.
    echo Please install Node.js from https://nodejs.org/
    echo.
    pause
    exit /b 1
)

where yt-dlp >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [NOTICE] yt-dlp is not installed yet.
    echo Would you like to install yt-dlp and ffmpeg automatically now?
    set /p "CHOICE=Install now with winget? (Y/N): "
    if /i "%CHOICE%"=="Y" (
        echo.
        echo Installing yt-dlp and ffmpeg... Please wait a moment...
        winget install yt-dlp.yt-dlp -e --accept-source-agreements --accept-package-agreements
        winget install Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements
        echo.
        echo Installation complete!
        echo.
    )
)

echo Starting server on http://127.0.0.1:8765 ...
echo Keep this window open while using the extension!
echo.

%NODE_CMD% "%~dp0server.js"

echo.
echo Server stopped.
pause
