"""Authentication and user profile Pydantic schemas."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.core.security import normalize_email, validate_password_strength


class RegisterRequest(BaseModel):
    """User registration payload."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=10, max_length=128)
    confirm_password: str | None = Field(default=None, min_length=10, max_length=128)

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters long.")
        return cleaned

    @field_validator("email", mode="before")
    @classmethod
    def clean_email(cls, value: object) -> object:
        if isinstance(value, str):
            return normalize_email(value)
        return value

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)

    @model_validator(mode="after")
    def check_confirm_password(self) -> "RegisterRequest":
        if self.confirm_password is not None and self.confirm_password != self.password:
            raise ValueError("Passwords do not match.")
        return self


class LoginRequest(BaseModel):
    """User login payload."""

    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email", mode="before")
    @classmethod
    def clean_email(cls, value: object) -> object:
        if isinstance(value, str):
            return normalize_email(value)
        return value


class StorageQuotaResponse(BaseModel):
    """Serialized storage quota summary."""

    model_config = ConfigDict(from_attributes=True)

    max_storage_bytes: int
    used_storage_bytes: int
    updated_at: datetime


class UserResponse(BaseModel):
    """Serialized authenticated user profile."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: EmailStr
    account_status: str
    email_verified: bool = False
    has_password: bool = True
    auth_providers: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
    storage_quota: StorageQuotaResponse | None = None


class AuthTokenResponse(BaseModel):
    """Access token and user payload returned after auth/refresh."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class LogoutResponse(BaseModel):
    """Logout confirmation response."""

    message: str


class ActionMessageResponse(BaseModel):
    """Generic confirmation response for auth actions."""

    message: str


class AuthProvidersResponse(BaseModel):
    """Public capability flags for supported auth flows."""

    google_enabled: bool
    smtp_enabled: bool


class GoogleAuthStartRequest(BaseModel):
    """Request to start Google OAuth 2.0 authorization-code flow."""

    model_config = ConfigDict(extra="forbid")

    next_path: str | None = Field(default=None, max_length=500)


class GoogleAuthStartResponse(BaseModel):
    """Google OAuth authorization URL payload."""

    authorization_url: str


class GoogleAuthCallbackRequest(BaseModel):
    """Google OAuth authorization code callback payload."""

    model_config = ConfigDict(extra="forbid")

    code: str = Field(..., min_length=4, max_length=2048)
    state: str = Field(..., min_length=8, max_length=512)


class GoogleAuthTokenResponse(AuthTokenResponse):
    """Authenticated session returned after completing Google OAuth."""

    next_path: str | None = None


class EmailVerificationConfirmRequest(BaseModel):
    """Single-use email verification token confirmation payload."""

    model_config = ConfigDict(extra="forbid")

    token: str = Field(..., min_length=16, max_length=512)


class ForgotPasswordRequest(BaseModel):
    """Password reset initiation payload."""

    model_config = ConfigDict(extra="forbid")

    email: EmailStr

    @field_validator("email", mode="before")
    @classmethod
    def clean_email(cls, value: object) -> object:
        if isinstance(value, str):
            return normalize_email(value)
        return value


class ResetPasswordRequest(BaseModel):
    """Single-use password reset completion payload."""

    model_config = ConfigDict(extra="forbid")

    token: str = Field(..., min_length=16, max_length=512)
    new_password: str = Field(..., min_length=10, max_length=128)
    confirm_password: str | None = Field(default=None, min_length=10, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        return validate_password_strength(value)

    @model_validator(mode="after")
    def check_passwords_match(self) -> "ResetPasswordRequest":
        if self.confirm_password is not None and self.confirm_password != self.new_password:
            raise ValueError("Passwords do not match.")
        return self


class ChangePasswordRequest(BaseModel):
    """Authenticated user password change or password creation payload."""

    model_config = ConfigDict(extra="forbid")

    current_password: str | None = Field(default=None, min_length=1, max_length=128)
    new_password: str = Field(..., min_length=10, max_length=128)
    confirm_password: str | None = Field(default=None, min_length=10, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        return validate_password_strength(value)

    @model_validator(mode="after")
    def check_passwords_match(self) -> "ChangePasswordRequest":
        if self.confirm_password is not None and self.confirm_password != self.new_password:
            raise ValueError("Passwords do not match.")
        return self
