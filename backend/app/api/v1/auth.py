"""Authentication endpoints for registration, login, refresh rotation, logout, and profile."""

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import Settings, get_settings
from app.core.security import (
    enforce_auth_rate_limit,
    generate_csrf_token,
    verify_csrf_tokens,
)
from app.database.session import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthTokenResponse,
    LoginRequest,
    LogoutResponse,
    RegisterRequest,
    UserResponse,
)
from app.services.auth_service import (
    authenticate_user,
    register_user,
    revoke_refresh_session,
    rotate_refresh_session,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _refresh_cookie_path(settings: Settings) -> str:
    return f"{settings.API_V1_PREFIX}/auth"


def _set_auth_cookies(
    *,
    response: Response,
    raw_refresh_token: str,
    settings: Settings,
) -> None:
    max_age = settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60
    csrf_token = generate_csrf_token()

    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        max_age=max_age,
        path=_refresh_cookie_path(settings),
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )
    response.set_cookie(
        key=settings.CSRF_COOKIE_NAME,
        value=csrf_token,
        max_age=max_age,
        path="/",
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )


def _clear_auth_cookies(*, response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path=_refresh_cookie_path(settings),
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )
    response.delete_cookie(
        key=settings.CSRF_COOKIE_NAME,
        path="/",
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )


@router.post(
    "/register",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user account",
    dependencies=[Depends(enforce_auth_rate_limit)],
)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    """Create a user account, allocate storage quota, and start an authenticated session."""
    client_ip = request.client.host if request.client else None
    issued = register_user(
        db=db,
        full_name=payload.full_name,
        email=str(payload.email),
        password=payload.password,
        settings=settings,
        ip_address=client_ip,
    )
    _set_auth_cookies(
        response=response,
        raw_refresh_token=issued.raw_refresh_token,
        settings=settings,
    )
    return AuthTokenResponse(
        access_token=issued.access_token,
        expires_in=issued.expires_in,
        user=UserResponse.model_validate(issued.user),
    )


@router.post(
    "/login",
    response_model=AuthTokenResponse,
    summary="Authenticate user credentials",
    dependencies=[Depends(enforce_auth_rate_limit)],
)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    """Authenticate an existing user and issue short-lived access + HttpOnly refresh cookie."""
    client_ip = request.client.host if request.client else None
    issued = authenticate_user(
        db=db,
        email=str(payload.email),
        password=payload.password,
        settings=settings,
        ip_address=client_ip,
    )
    _set_auth_cookies(
        response=response,
        raw_refresh_token=issued.raw_refresh_token,
        settings=settings,
    )
    return AuthTokenResponse(
        access_token=issued.access_token,
        expires_in=issued.expires_in,
        user=UserResponse.model_validate(issued.user),
    )


@router.post(
    "/refresh",
    response_model=AuthTokenResponse,
    summary="Rotate refresh session and issue a new access token",
    dependencies=[Depends(enforce_auth_rate_limit)],
)
async def refresh(
    request: Request,
    response: Response,
    x_csrf_token: str | None = Header(default=None, alias="X-CSRF-Token"),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    """Validate CSRF token and HttpOnly refresh cookie, then rotate session."""
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    csrf_cookie = request.cookies.get(settings.CSRF_COOKIE_NAME)

    if not raw_refresh:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh session cookie is missing.",
        )

    if not verify_csrf_tokens(csrf_cookie, x_csrf_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed.",
        )

    issued = rotate_refresh_session(
        db=db,
        raw_refresh_token=raw_refresh,
        settings=settings,
    )
    _set_auth_cookies(
        response=response,
        raw_refresh_token=issued.raw_refresh_token,
        settings=settings,
    )
    return AuthTokenResponse(
        access_token=issued.access_token,
        expires_in=issued.expires_in,
        user=UserResponse.model_validate(issued.user),
    )


@router.post(
    "/logout",
    response_model=LogoutResponse,
    summary="Revoke active refresh session and clear auth cookies",
)
async def logout(
    request: Request,
    response: Response,
    x_csrf_token: str | None = Header(default=None, alias="X-CSRF-Token"),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> LogoutResponse:
    """Revoke the current refresh session if present and clear auth cookies."""
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    csrf_cookie = request.cookies.get(settings.CSRF_COOKIE_NAME)

    if raw_refresh:
        if not verify_csrf_tokens(csrf_cookie, x_csrf_token):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF validation failed.",
            )
        revoke_refresh_session(
            db=db,
            raw_refresh_token=raw_refresh,
            ip_address=request.client.host if request.client else None,
        )

    _clear_auth_cookies(response=response, settings=settings)
    return LogoutResponse(message="Logged out successfully.")


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get current authenticated user profile",
)
async def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    """Return the currently authenticated user's profile and storage quota."""
    return UserResponse.model_validate(current_user)
