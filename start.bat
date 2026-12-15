@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title CloudVault - One-Click Local Preview

echo ============================================================================
echo   CloudVault - One-Click Local Preview Launcher
echo   Frontend: http://localhost:5173   ^|   Backend: http://localhost:8000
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
    echo [INFO] Update default secrets in .env before non-local use.
    echo.
)

REM 2. Verify Docker Desktop CLI and Compose availability
set "USE_DOCKER_EXE=0"
if not exist "C:\Program Files\Docker\Docker\resources\bin\docker.exe" goto check_docker_path
set "PATH=C:\Program Files\Docker\Docker\resources\bin;%PATH%"

:check_docker_path
where docker.exe >nul 2>&1
if not errorlevel 1 (
    set "USE_DOCKER_EXE=1"
    goto docker_cli_ok
)

if exist "C:\Program Files\Docker\Docker\Docker Desktop.exe" (
    echo [ERROR] Docker Desktop installation is incomplete or corrupted: docker.exe is missing.
    echo         Expected: C:\Program Files\Docker\Docker\resources\bin\docker.exe
    echo.
    echo   Fix order for Docker mode:
    echo     1. Run Docker Desktop Uninstall.exe or Apps ^& Features uninstall, then delete C:\Program Files\Docker
    echo     2. Reinstall Docker Desktop as Administrator, then reboot Windows
    echo     3. Open Docker Desktop first and wait until Engine is running
    echo     4. Re-run start.bat
    echo.
    echo   Or double-click start-no-docker.bat now to preview without Docker.
    pause
    exit /b 1
)

where docker-compose.exe >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker CLI was not found on PATH.
    echo         Install Docker Desktop, OR run start-no-docker.bat instead.
    pause
    exit /b 1
)

:docker_cli_ok

REM 3. Check Node.js and npm.cmd availability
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

REM 4. Ensure backend virtual environment and dependencies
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

REM 5. Ensure frontend node_modules exist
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

REM 6. Ensure Docker Desktop engine is running
echo [1/5] Checking Docker engine...
call :run_compose ps >nul 2>&1
if not errorlevel 1 goto docker_ready

if not exist "C:\Program Files\Docker\Docker\Docker Desktop.exe" (
    echo [ERROR] Docker daemon is not responding and Docker Desktop.exe was not found.
    echo         Start Docker Engine manually or use start-no-docker.bat.
    pause
    exit /b 1
)

echo [INFO] Docker engine is not running yet. Launching Docker Desktop...
start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
set /a DOCKER_WAIT=0

:wait_docker
set /a DOCKER_WAIT+=1
call :run_compose ps >nul 2>&1
if not errorlevel 1 goto docker_ready
if !DOCKER_WAIT! geq 30 (
    echo [ERROR] Timed out waiting for Docker Desktop engine after 60 seconds.
    echo         Ensure Docker Desktop finishes starting without errors, then re-run start.bat.
    pause
    exit /b 1
)
timeout /t 2 /nobreak >nul
goto wait_docker

:docker_ready

REM 7. Start PostgreSQL, MinIO (with private bucket init), and Redis
echo [2/5] Starting PostgreSQL, MinIO, and Redis containers...
call :run_compose up -d postgres minio minio-init redis
if errorlevel 1 (
    echo [ERROR] Failed to start Docker infrastructure. Check .env and Docker Desktop.
    pause
    exit /b 1
)

REM 8. Wait for PostgreSQL readiness before migrating
echo [3/5] Waiting for PostgreSQL to become ready...
set /a PG_RETRIES=0

:wait_pg
set /a PG_RETRIES+=1
call :run_compose exec -T postgres pg_isready -q >nul 2>&1
if not errorlevel 1 goto pg_ready
if !PG_RETRIES! geq 20 (
    echo [WARN] PostgreSQL readiness probe timed out; attempting migration anyway...
    goto pg_ready
)
timeout /t 2 /nobreak >nul
goto wait_pg

:pg_ready
echo [4/5] Applying Alembic database migrations...
pushd backend
.venv\Scripts\python.exe -m alembic upgrade head
if errorlevel 1 (
    popd
    echo [ERROR] Alembic migration failed. Verify DATABASE_URL in .env matches POSTGRES_* settings.
    pause
    exit /b 1
)
popd

REM 9. Launch Backend API, Celery Worker, and Frontend Dev Server
echo [5/5] Launching FastAPI backend, Celery worker, and Vite frontend...
start "CloudVault Backend API" /D "%~dp0backend" cmd /k ".venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
start "CloudVault Celery Worker" /D "%~dp0backend" cmd /k ".venv\Scripts\python.exe -m celery -A app.workers.celery_app:celery_app worker --loglevel=info --pool=solo"
start "CloudVault Frontend" /D "%~dp0frontend" cmd /k "npm.cmd run dev"

echo [INFO] Waiting for http://localhost:8000/api/v1/health and http://localhost:5173 ...
powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(40); while ((Get-Date) -lt $deadline) { try { $b = Invoke-WebRequest -UseBasicParsing http://localhost:8000/api/v1/health -TimeoutSec 2; $f = Invoke-WebRequest -UseBasicParsing http://localhost:5173 -TimeoutSec 2; if ($b.StatusCode -eq 200 -and $f.StatusCode -eq 200) { break } } catch {}; Start-Sleep -Seconds 2 }"

start "" "http://localhost:5173"

echo.
echo ============================================================================
echo   CloudVault Preview Ready:
echo     Web App:      http://localhost:5173
echo     API Health:   http://localhost:8000/api/v1/health
echo     Swagger Docs: http://localhost:8000/docs
echo     MinIO UI:     http://localhost:9001
echo.
echo   To stop preview: close the 3 launched service windows and run:
echo     docker compose --env-file .env -f infrastructure\docker-compose.yml down
echo ============================================================================
echo.
pause
exit /b 0

:run_compose
if "%USE_DOCKER_EXE%"=="1" (
    docker.exe compose --env-file .env -f infrastructure\docker-compose.yml %*
) else (
    docker-compose.exe --env-file .env -f infrastructure\docker-compose.yml %*
)
exit /b %errorlevel%
