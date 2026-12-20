@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node >nul 2>nul || (echo Install Node.js 24 and restart. & pause & exit /b 1)
where git >nul 2>nul || (echo Install Git for Windows and restart. & pause & exit /b 1)
where pdfinfo >nul 2>nul || (echo Install Poppler pdfinfo.exe and restart. & pause & exit /b 1)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || (echo Update Node.js to version 24 or newer. & pause & exit /b 1)
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; if (-not $env:TEACHER_GITHUB_TOKEN) { $s=Read-Host 'GitHub token for students-26-27' -AsSecureString; $env:TEACHER_GITHUB_TOKEN=[Net.NetworkCredential]::new('', $s).Password }; if (-not $env:TEACHER_GITHUB_TOKEN) {exit 1}; try { node services/teacher/server.mjs --publish; exit $LASTEXITCODE } finally { Remove-Item Env:TEACHER_GITHUB_TOKEN -ErrorAction SilentlyContinue }"
if errorlevel 1 pause
popd
