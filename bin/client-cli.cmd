@echo off
setlocal
set "SCRIPT=%~dp0client-cli.js"
deno run --allow-net --allow-run --allow-env "%SCRIPT%" %*
exit /b %ERRORLEVEL%
