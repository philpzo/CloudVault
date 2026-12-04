"""Health check endpoint for CloudVault API v1."""

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.schemas.health import HealthResponse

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
