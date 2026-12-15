"""Transactional email service for verification, password reset, and sharing alerts."""

from dataclasses import dataclass
from email.message import EmailMessage
import smtplib
from threading import Lock

from app.core.config import Settings
from app.core.logging import get_logger

logger = get_logger("cloudvault.email")


@dataclass(slots=True)
class OutboundEmail:
    """Captured email payload used exclusively in automated tests."""

    to_email: str
    subject: str
    text_body: str
    html_body: str | None = None


_capture_lock = Lock()
_capture_enabled = False
_captured_emails: list[OutboundEmail] = []


def enable_test_email_capture(enabled: bool = True) -> None:
    """Enable or disable in-memory outbound email capture for test suites."""
    global _capture_enabled
    with _capture_lock:
        _capture_enabled = enabled
        _captured_emails.clear()


def pop_captured_emails() -> list[OutboundEmail]:
    """Drain and return captured emails (for unit/integration assertions only)."""
    with _capture_lock:
        items = list(_captured_emails)
        _captured_emails.clear()
        return items


def is_smtp_configured(settings: Settings) -> bool:
    """Return True when real SMTP transport settings are configured."""
    return bool(
        (settings.SMTP_HOST or "").strip() and (settings.SMTP_FROM_EMAIL or "").strip()
    )


def _frontend_base_url(settings: Settings) -> str:
    candidate = (settings.FRONTEND_URL or "").strip().rstrip("/")
    if candidate:
        return candidate
    for origin in settings.cors_origins_list:
        if origin != "*":
            return origin.rstrip("/")
    return "http://localhost:5173"


def send_email(
    *,
    settings: Settings,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str | None = None,
) -> bool:
    """Send an email via SMTP TLS without logging credentials or raw tokens."""
    with _capture_lock:
        if _capture_enabled:
            _captured_emails.append(
                OutboundEmail(
                    to_email=to_email,
                    subject=subject,
                    text_body=text_body,
                    html_body=html_body,
                )
            )
            return True

    if not is_smtp_configured(settings):
        logger.warning(
            "smtp_not_configured_email_skipped",
            extra={"subject": subject, "recipient_domain": to_email.split("@")[-1]},
        )
        return False

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = (settings.SMTP_FROM_EMAIL or "").strip()
    message["To"] = to_email
    message.set_content(text_body)
    if html_body:
        message.add_alternative(html_body, subtype="html")

    host = (settings.SMTP_HOST or "").strip()
    port = settings.SMTP_PORT
    username = (settings.SMTP_USER or "").strip()
    password = settings.SMTP_PASSWORD or ""

    try:
        if port == 465 and not settings.SMTP_USE_TLS:
            with smtplib.SMTP_SSL(host, port, timeout=15) as server:
                if username and password:
                    server.login(username, password)
                server.send_message(message)
        else:
            with smtplib.SMTP(host, port, timeout=15) as server:
                if settings.SMTP_USE_TLS:
                    server.starttls()
                if username and password:
                    server.login(username, password)
                server.send_message(message)
        return True
    except Exception:
        logger.exception(
            "smtp_delivery_failed",
            extra={"subject": subject, "recipient_domain": to_email.split("@")[-1]},
        )
        return False


def send_verification_email(
    *,
    settings: Settings,
    to_email: str,
    full_name: str,
    raw_token: str,
) -> bool:
    """Dispatch single-use email address verification link."""
    verify_url = f"{_frontend_base_url(settings)}/verify-email?token={raw_token}"
    subject = "Verify your CloudVault email address"
    text_body = (
        f"Hello {full_name},\n\n"
        "Please verify your CloudVault email address by opening the link below:\n"
        f"{verify_url}\n\n"
        f"This link expires in {settings.EMAIL_VERIFICATION_EXPIRE_MINUTES // 60} hours.\n"
        "If you did not create a CloudVault account, you can safely ignore this message.\n"
    )
    html_body = (
        f"<p>Hello {full_name},</p>"
        "<p>Please verify your CloudVault email address by clicking the link below:</p>"
        f'<p><a href="{verify_url}">Verify Email Address</a></p>'
        f"<p>This link expires in {settings.EMAIL_VERIFICATION_EXPIRE_MINUTES // 60} hours.</p>"
    )
    return send_email(
        settings=settings,
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )


def send_password_reset_email(
    *,
    settings: Settings,
    to_email: str,
    full_name: str,
    raw_token: str,
) -> bool:
    """Dispatch single-use short-lived password reset link."""
    reset_url = f"{_frontend_base_url(settings)}/reset-password?token={raw_token}"
    subject = "Reset your CloudVault password"
    text_body = (
        f"Hello {full_name},\n\n"
        "We received a request to reset your CloudVault password. Open the link below:\n"
        f"{reset_url}\n\n"
        f"This link expires in {settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes and can be used once.\n"
        "If you did not request a password reset, no action is required.\n"
    )
    html_body = (
        f"<p>Hello {full_name},</p>"
        "<p>We received a request to reset your CloudVault password:</p>"
        f'<p><a href="{reset_url}">Reset Password</a></p>'
        f"<p>This link expires in {settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes.</p>"
    )
    return send_email(
        settings=settings,
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )


def send_share_invitation_email(
    *,
    settings: Settings,
    to_email: str,
    sender_name: str,
    resource_name: str,
    permission_mode: str,
    share_url: str,
    pending_account: bool = False,
) -> bool:
    """Notify a share recipient by email when SMTP is available."""
    perm_label = (
        "View Only (15-minute viewing session)"
        if permission_mode == "view_only"
        else "View and Download"
    )
    account_note = (
        "Create or sign in to a verified CloudVault account with this email address to access it."
        if pending_account
        else "Sign in to CloudVault with this email address to open it in Shared with Me."
    )
    subject = f"{sender_name} shared \"{resource_name}\" with you on CloudVault"
    text_body = (
        f"{sender_name} shared \"{resource_name}\" with you on CloudVault.\n"
        f"Permission: {perm_label}\n\n"
        f"{account_note}\n"
        f"Link: {share_url}\n"
    )
    return send_email(
        settings=settings,
        to_email=to_email,
        subject=subject,
        text_body=text_body,
    )
