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
    ActionMessageResponse,
    AuthProvidersResponse,
    AuthTokenResponse,
    ChangePasswordRequest,
    EmailVerificationConfirmRequest,
    ForgotPasswordRequest,
    GoogleAuthCallbackRequest,
    GoogleAuthStartRequest,
    GoogleAuthStartResponse,
    GoogleAuthTokenResponse,
    LoginRequest,
    LogoutResponse,
    RegisterRequest,
    ResetPasswordRequest,
    UserResponse,
)
from app.services.auth_service import (
    authenticate_user,
    change_user_password,
    confirm_email_verification,
    register_user,
    request_email_verification,
    request_password_reset,
    reset_password_with_token,
    revoke_refresh_session,
    rotate_refresh_session,
    to_user_response,
)
from app.services.email_service import is_smtp_configured
from app.services.google_oauth_service import (
    complete_google_oauth,
    is_google_oauth_configured,
    start_google_oauth,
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
        user=to_user_response(db, issued.user),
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
        user=to_user_response(db, issued.user),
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
        user=to_user_response(db, issued.user),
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
async def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Return the currently authenticated user's profile and storage quota."""
    return to_user_response(db, current_user)


@router.get(
    "/providers",
    response_model=AuthProvidersResponse,
    summary="Check which authentication providers and email features are enabled",
)
async def get_auth_providers(
    settings: Settings = Depends(get_settings),
) -> AuthProvidersResponse:
    """Return non-secret capability flags for frontend auth UX."""
    return AuthProvidersResponse(
        google_enabled=is_google_oauth_configured(settings),
        smtp_enabled=is_smtp_configured(settings),
    )


@router.post(
    "/google/start",
    response_model=GoogleAuthStartResponse,
    summary="Initialize Google OAuth 2.0 / OIDC login flow",
    dependencies=[Depends(enforce_auth_rate_limit)],
)
async def google_oauth_start(
    payload: GoogleAuthStartRequest | None = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> GoogleAuthStartResponse:
    """Generate CSPRNG state/nonce/PKCE record and return Google authorization URL."""
    url = start_google_oauth(
        db=db,
        settings=settings,
        next_path=payload.next_path if payload else None,
    )
    db.commit()
    return GoogleAuthStartResponse(authorization_url=url)


@router.post(
    "/google/callback",
    response_model=GoogleAuthTokenResponse,
    summary="Exchange Google OAuth authorization code for a CloudVault session",
    dependencies=[Depends(enforce_auth_rate_limit)],
)
async def google_oauth_callback(
    payload: GoogleAuthCallbackRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> GoogleAuthTokenResponse:
    """Verify state, PKCE, and RS256 Google ID token, then issue CloudVault cookies and JWT."""
    client_ip = request.client.host if request.client else None
    issued, next_path = complete_google_oauth(
        db=db,
        settings=settings,
        code=payload.code,
        state=payload.state,
        ip_address=client_ip,
    )
    _set_auth_cookies(
        response=response,
        raw_refresh_token=issued.raw_refresh_token,
        settings=settings,
    )
    return GoogleAuthTokenResponse(
        access_token=issued.access_token,
        expires_in=issued.expires_in,
        user=to_user_response(db, issued.user),
        next_path=next_path,
    )


@router.post(
    "/verify-email/request",
    response_model=ActionMessageResponse,
    summary="Request a fresh email verification link",
    dependencies=[Depends(enforce_auth_rate_limit)],
)
async def request_email_verification_route(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ActionMessageResponse:
    """Send a single-use verification link to the authenticated user's email."""
    client_ip = request.client.host if request.client else None
    sent = request_email_verification(
        db=db,
        user=current_user,
        settings=settings,
        ip_address=client_ip,
    )
    if not sent:
        return ActionMessageResponse(message="Your email address is already verified.")
    return ActionMessageResponse(
        message="Verification link sent if email delivery is configured."
    )


@router.post(
    "/verify-email/confirm",
    response_model=UserResponse,
    summary="Confirm email verification using a single-use token",
    dependencies=[Depends(enforce_auth_rate_limit)],
)
async def confirm_email_verification_route(
    payload: EmailVerificationConfirmRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> UserResponse:
    """Verify email address, activate pending recipient invitations, and return profile."""
    client_ip = request.client.host if request.client else None
    user = confirm_email_verification(
        db=db,
        raw_token=payload.token,
        ip_address=client_ip,
    )
    return to_user_response(db, user)


@router.post(
    "/forgot-password",
    response_model=ActionMessageResponse,
    summary="Request a password reset email",
    dependencies=[Depends(enforce_auth_rate_limit)],
)
async def forgot_password_route(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ActionMessageResponse:
    """Always return generic acknowledgement without enumerating registered emails."""
    client_ip = request.client.host if request.client else None
    request_password_reset(
        db=db,
        email=str(payload.email),
        settings=settings,
        ip_address=client_ip,
    )
    return ActionMessageResponse(
        message="If an account with that email exists, a password reset link has been sent."
    )


@router.post(
    "/reset-password",
    response_model=ActionMessageResponse,
    summary="Reset password with a single-use reset token",
    dependencies=[Depends(enforce_auth_rate_limit)],
)
async def reset_password_route(
    payload: ResetPasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ActionMessageResponse:
    """Reset password and revoke all existing refresh sessions."""
    client_ip = request.client.host if request.client else None
    reset_password_with_token(
        db=db,
        raw_token=payload.token,
        new_password=payload.new_password,
        ip_address=client_ip,
    )
    _clear_auth_cookies(response=response, settings=settings)
    return ActionMessageResponse(message="Password has been reset successfully. Please sign in.")


@router.post(
    "/change-password",
    response_model=ActionMessageResponse,
    summary="Change or set password for the authenticated user",
    dependencies=[Depends(enforce_auth_rate_limit)],
)
async def change_password_route(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ActionMessageResponse:
    """Verify current password (if present), set new Argon2id password, and rotate sessions."""
    client_ip = request.client.host if request.client else None
    change_user_password(
        db=db,
        user=current_user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        ip_address=client_ip,
    )
    _clear_auth_cookies(response=response, settings=settings)
    return ActionMessageResponse(message="Password updated successfully. Please sign in again.")
