@echo off
setlocal
set "SCRIPT=%~dp0..\sokoban\client-cli.js"
deno run --allow-net --allow-run "%SCRIPT%" %*
exit /b %ERRORLEVEL%
