@echo off
setlocal
set "SCRIPT=%~dp0..\sokoban\daemon.js"
deno run --allow-net --allow-read "%SCRIPT%" %*
exit /b %ERRORLEVEL%
