@echo off
start "" http://127.0.0.1:4310
node --disable-warning=ExperimentalWarning server/index.js
pause
