@echo off
setlocal
set "SCRIPT=%~dp0client-cli.js"
deno run --allow-net --allow-run "%SCRIPT%" %*
exit /b %ERRORLEVEL%
