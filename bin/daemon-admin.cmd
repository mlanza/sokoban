@echo off
setlocal
set "SCRIPT=%~dp0daemon-admin.js"
deno run --allow-net "%SCRIPT%" %*
exit /b %ERRORLEVEL%
