@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title CloudVault - No-Docker Local Preview

echo ============================================================================
echo   CloudVault - Local Preview Launcher without Docker
echo   Database: SQLite in infrastructure\data\cloudvault_preview.db
echo   Worker Mode: Inline Eager Processing, no Redis required
echo ============================================================================
echo.

REM 1. Ensure .env exists
if not exist ".env" (
    if not exist ".env.example" (
        echo [ERROR] Neither .env nor .env.example was found in %cd%.
        pause
        exit /b 1
    )
    copy ".env.example" ".env" >nul
    echo [INFO] Created .env from .env.example.
    echo.
)

REM 2. Check Node.js and npm.cmd availability
where node.exe >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js was not found on PATH. Install Node.js 20+ and retry.
    pause
    exit /b 1
)
where npm.cmd >nul 2>&1
if errorlevel 1 (
    echo [ERROR] npm.cmd was not found on PATH. Verify Node.js installation and retry.
    pause
    exit /b 1
)

REM 3. Ensure backend virtual environment and dependencies
if exist "backend\.venv\Scripts\python.exe" goto venv_ready
echo [INFO] Creating Python virtual environment in backend\.venv...
where python.exe >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python was not found on PATH. Install Python 3.11+ and retry.
    pause
    exit /b 1
)
pushd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
if errorlevel 1 (
    popd
    echo [ERROR] Failed to install backend Python dependencies.
    pause
    exit /b 1
)
popd
:venv_ready

REM 4. Ensure frontend node_modules exist
if exist "frontend\node_modules" goto node_modules_ready
echo [INFO] Installing frontend dependencies via npm install...
pushd frontend
call npm.cmd install
if errorlevel 1 (
    popd
    echo [ERROR] npm install failed inside frontend\.
    pause
    exit /b 1
)
popd
:node_modules_ready

REM 5. Configure local SQLite + inline Celery eager mode in this session only
if not exist "infrastructure\data" mkdir "infrastructure\data"
set "DATABASE_URL=sqlite:///d:/PROJECTS/Projects/cloudvault/infrastructure/data/cloudvault_preview.db"
set "CELERY_TASK_ALWAYS_EAGER=true"

REM 6. Optional: launch standalone native minio.exe if installed on PATH
set "MINIO_RUNNING=0"
where minio.exe >nul 2>&1
if errorlevel 1 goto minio_absent
echo [INFO] Found native minio.exe on PATH. Launching MinIO on port 9000...
if not exist "infrastructure\data\minio" mkdir "infrastructure\data\minio"
set "MINIO_API_CORS_ALLOW_ORIGIN=http://localhost:5173,http://127.0.0.1:5173"
start "CloudVault Native MinIO" /D "%~dp0" cmd /k "minio.exe server infrastructure\data\minio --address :9000 --console-address :9001"
set "MINIO_RUNNING=1"
timeout /t 2 /nobreak >nul
goto minio_done

:minio_absent
echo [NOTE] Native minio.exe is not installed.
echo        UI, Auth, Dashboard, Folders, Security, and Activity Logs will work,
echo        but file upload and download require MinIO running on localhost:9000.
echo.

:minio_done

REM 7. Apply Alembic migrations to local SQLite DB
echo [1/3] Preparing local SQLite database schema...
pushd backend
.venv\Scripts\python.exe -m alembic upgrade head
if errorlevel 1 (
    popd
    echo [ERROR] Alembic migration failed on SQLite preview database.
    pause
    exit /b 1
)
popd

REM 8. Launch FastAPI Backend + Vite Frontend
echo [2/3] Launching FastAPI backend on :8000 and Vite frontend on :5173...
start "CloudVault Backend API" /D "%~dp0backend" cmd /k ".venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
start "CloudVault Frontend" /D "%~dp0frontend" cmd /k "npm.cmd run dev"

echo [3/3] Waiting for http://localhost:8000/api/v1/health and http://localhost:5173 ...
powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(40); while ((Get-Date) -lt $deadline) { try { $b = Invoke-WebRequest -UseBasicParsing http://localhost:8000/api/v1/health -TimeoutSec 2; $f = Invoke-WebRequest -UseBasicParsing http://localhost:5173 -TimeoutSec 2; if ($b.StatusCode -eq 200 -and $f.StatusCode -eq 200) { break } } catch {}; Start-Sleep -Seconds 2 }"

start "" "http://localhost:5173"

echo.
echo ============================================================================
echo   CloudVault No-Docker Preview Ready:
echo     Web App:      http://localhost:5173
echo     API Health:   http://localhost:8000/api/v1/health
echo     Swagger Docs: http://localhost:8000/docs
if "%MINIO_RUNNING%"=="1" echo     MinIO UI:     http://localhost:9001
echo.
echo   Close the launched service windows when done previewing.
echo ============================================================================
echo.
pause
