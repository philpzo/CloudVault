"""Health check response schemas."""

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Standard health status payload for /api/v1/health."""

    status: str = Field(..., examples=["healthy"])
    application: str = Field(..., examples=["CloudVault"])


class DatabaseHealthResponse(BaseModel):
    """Database connectivity status payload for /api/v1/health/db."""

    status: str = Field(..., examples=["healthy"])
    database: str = Field(..., examples=["connected"])
