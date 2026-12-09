@echo off
setlocal
set "SCRIPT=%~dp0..\sokoban\daemon-admin.js"
deno run --allow-net "%SCRIPT%" %*
exit /b %ERRORLEVEL%
