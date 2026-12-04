"""API v1 root router."""

from fastapi import APIRouter

from app.api.v1.auth import router as auth_router
from app.api.v1.dashboard import activity_router, dashboard_router
from app.api.v1.files import router as files_router
from app.api.v1.folders import router as folders_router
from app.api.v1.health import router as health_router
from app.api.v1.jobs import router as jobs_router
from app.api.v1.permissions import router as permissions_router
from app.api.v1.shares import public_shares_router, shares_router

api_v1_router = APIRouter()
api_v1_router.include_router(health_router)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(files_router)
api_v1_router.include_router(folders_router)
api_v1_router.include_router(permissions_router)
api_v1_router.include_router(shares_router)
api_v1_router.include_router(public_shares_router)
api_v1_router.include_router(dashboard_router)
api_v1_router.include_router(activity_router)
api_v1_router.include_router(jobs_router)
