@echo off
setlocal
set "SCRIPT=%~dp0..\sokoban\daemon.js"
deno run --allow-net "%SCRIPT%" %*
exit /b %ERRORLEVEL%
