"""Health check response schema."""

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Standard health status payload for /api/v1/health."""

    status: str = Field(..., examples=["healthy"])
    application: str = Field(..., examples=["CloudVault"])
