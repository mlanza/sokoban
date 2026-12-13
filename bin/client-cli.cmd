@echo off
setlocal
set "SCRIPT=%~dp0..\sokoban\client-cli.js"
deno run --allow-net --allow-run --allow-env "%SCRIPT%" %*
exit /b %ERRORLEVEL%
