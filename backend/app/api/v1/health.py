"""Health check endpoints for CloudVault API v1."""

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.config import Settings, get_settings
from app.database.session import check_database_health
from app.schemas.health import DatabaseHealthResponse, HealthResponse

router = APIRouter(tags=["Health"])


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Service health check",
    description="Returns the operational status of the CloudVault backend API.",
)
async def get_health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return service health status and application name."""
    return HealthResponse(status="healthy", application=settings.APP_NAME)


@router.get(
    "/health/db",
    response_model=DatabaseHealthResponse,
    summary="Database health check",
    description="Verifies PostgreSQL connectivity using a lightweight SELECT 1 query.",
)
async def get_database_health() -> DatabaseHealthResponse:
    """Verify relational database availability."""
    healthy, detail = check_database_health()
    if not healthy:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database unhealthy: {detail}",
        )
    return DatabaseHealthResponse(status="healthy", database=detail)
