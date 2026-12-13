@echo off
setlocal
set "SCRIPT=%~dp0sokoban.js"
deno run --allow-read --allow-net "%SCRIPT%" %*
exit /b %ERRORLEVEL%
