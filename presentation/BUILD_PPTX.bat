@echo off
title CloudVault Presentation Builder
cd /d "%~dp0"
echo ============================================
echo  CLOUDVAULT - Building presentation...
echo ============================================
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js not found. Installing via winget...
  winget install OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  echo Please CLOSE and REOPEN this folder, then double-click BUILD_PPTX.bat again.
  pause & exit /b 1
)
if not exist node_modules\pptxgenjs (
  echo Installing pptxgenjs ^(one time^)...
  call npm install pptxgenjs
)
call node build.js
if errorlevel 1 (
  echo.
  echo BUILD FAILED - see error above. Common fix: ensure screenshots exist in uploads folder.
  pause & exit /b 1
)
echo.
echo SUCCESS: CLOUDVAULT_Presentation.pptx is ready in this folder.
start "" "CLOUDVAULT_Presentation.pptx"
pause
