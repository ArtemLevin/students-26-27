@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node >nul 2>nul || (echo Install Node.js 24 and restart. & pause & exit /b 1)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || (echo Update Node.js to version 24 or newer. & pause & exit /b 1)
where git >nul 2>nul || (echo Install Git for Windows and restart. & pause & exit /b 1)
where pdfinfo >nul 2>nul || echo PDF preview requires Poppler pdfinfo.exe in PATH.
node services\teacher\server.mjs
if errorlevel 1 pause
popd
