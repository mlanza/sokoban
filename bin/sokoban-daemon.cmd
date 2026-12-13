@echo off
setlocal
set "SCRIPT=%~dp0sokoban-daemon.js"
deno run --allow-net --allow-read "%SCRIPT%" %*
exit /b %ERRORLEVEL%
