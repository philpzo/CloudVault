"""Filename sanitization, MIME/extension allowlist, and magic-byte signature validation."""

import re
from dataclasses import dataclass

_CONTROL_OR_PATH_RE = re.compile(r"[\x00-\x1f\x7f/\\]")
_SAFE_CHAR_RE = re.compile(r"[^A-Za-z0-9._ -]")


@dataclass(frozen=True, slots=True)
class AllowedFileRule:
    """Validation rules for a permitted file extension."""

    extension: str
    allowed_mimes: frozenset[str]
    canonical_mime: str
    category: str


ALLOWED_FILE_RULES: dict[str, AllowedFileRule] = {
    ".pdf": AllowedFileRule(
        extension=".pdf",
        allowed_mimes=frozenset({"application/pdf"}),
        canonical_mime="application/pdf",
        category="documents",
    ),
    ".doc": AllowedFileRule(
        extension=".doc",
        allowed_mimes=frozenset({"application/msword"}),
        canonical_mime="application/msword",
        category="documents",
    ),
    ".docx": AllowedFileRule(
        extension=".docx",
        allowed_mimes=frozenset(
            {
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "application/zip",
            }
        ),
        canonical_mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        category="documents",
    ),
    ".xlsx": AllowedFileRule(
        extension=".xlsx",
        allowed_mimes=frozenset(
            {
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "application/zip",
            }
        ),
        canonical_mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        category="documents",
    ),
    ".pptx": AllowedFileRule(
        extension=".pptx",
        allowed_mimes=frozenset(
            {
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                "application/zip",
            }
        ),
        canonical_mime="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        category="documents",
    ),
    ".txt": AllowedFileRule(
        extension=".txt",
        allowed_mimes=frozenset({"text/plain"}),
        canonical_mime="text/plain",
        category="documents",
    ),
    ".md": AllowedFileRule(
        extension=".md",
        allowed_mimes=frozenset({"text/markdown", "text/plain"}),
        canonical_mime="text/markdown",
        category="documents",
    ),
    ".csv": AllowedFileRule(
        extension=".csv",
        allowed_mimes=frozenset({"text/csv", "application/csv", "text/plain", "application/vnd.ms-excel"}),
        canonical_mime="text/csv",
        category="documents",
    ),
    ".json": AllowedFileRule(
        extension=".json",
        allowed_mimes=frozenset({"application/json", "text/plain"}),
        canonical_mime="application/json",
        category="code",
    ),
    ".png": AllowedFileRule(
        extension=".png",
        allowed_mimes=frozenset({"image/png"}),
        canonical_mime="image/png",
        category="images",
    ),
    ".jpg": AllowedFileRule(
        extension=".jpg",
        allowed_mimes=frozenset({"image/jpeg", "image/pjpeg"}),
        canonical_mime="image/jpeg",
        category="images",
    ),
    ".jpeg": AllowedFileRule(
        extension=".jpeg",
        allowed_mimes=frozenset({"image/jpeg", "image/pjpeg"}),
        canonical_mime="image/jpeg",
        category="images",
    ),
    ".webp": AllowedFileRule(
        extension=".webp",
        allowed_mimes=frozenset({"image/webp"}),
        canonical_mime="image/webp",
        category="images",
    ),
    ".zip": AllowedFileRule(
        extension=".zip",
        allowed_mimes=frozenset({"application/zip", "application/x-zip-compressed"}),
        canonical_mime="application/zip",
        category="archives",
    ),
    ".mp4": AllowedFileRule(
        extension=".mp4",
        allowed_mimes=frozenset({"video/mp4"}),
        canonical_mime="video/mp4",
        category="videos",
    ),
    ".webm": AllowedFileRule(
        extension=".webm",
        allowed_mimes=frozenset({"video/webm"}),
        canonical_mime="video/webm",
        category="videos",
    ),
}


def sanitize_filename(raw_filename: str) -> tuple[str, str, str]:
    """Validate and sanitize a user-supplied filename.

    Returns (original_clean, sanitized_object_filename, lowercase_extension).
    """
    stripped = raw_filename.strip()
    if not stripped or stripped in {".", ".."}:
        raise ValueError("Filename must not be empty.")
    if _CONTROL_OR_PATH_RE.search(stripped):
        raise ValueError("Filename contains invalid path or control characters.")

    dot_idx = stripped.rfind(".")
    if dot_idx <= 0 or dot_idx == len(stripped) - 1:
        raise ValueError("Filename must include a valid file extension.")

    ext = stripped[dot_idx:].lower()
    if ext not in ALLOWED_FILE_RULES:
        raise ValueError(f"File extension '{ext}' is not permitted.")

    stem = _SAFE_CHAR_RE.sub("_", stripped[:dot_idx]).strip(" .")
    if not stem:
        stem = "file"
    sanitized = f"{stem[:180]}{ext}"
    return stripped[:255], sanitized, ext


def validate_mime_for_extension(extension: str, declared_mime: str) -> str:
    """Ensure the declared MIME type matches the extension's allowlist."""
    rule = ALLOWED_FILE_RULES.get(extension.lower())
    if rule is None:
        raise ValueError(f"Unsupported file extension '{extension}'.")

    normalized_mime = declared_mime.split(";")[0].strip().lower()
    if normalized_mime not in rule.allowed_mimes:
        raise ValueError(
            f"Content type '{normalized_mime}' does not match extension '{extension}'."
        )
    return rule.canonical_mime


def verify_magic_bytes(extension: str, header_bytes: bytes) -> bool:
    """Verify leading object bytes match expected format signatures."""
    ext = extension.lower()
    if not header_bytes:
        return False

    if ext == ".pdf":
        return header_bytes.startswith(b"%PDF-")
    if ext == ".png":
        return header_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in {".jpg", ".jpeg"}:
        return header_bytes.startswith(b"\xff\xd8\xff")
    if ext == ".webp":
        return len(header_bytes) >= 12 and header_bytes[:4] == b"RIFF" and header_bytes[8:12] == b"WEBP"
    if ext == ".doc":
        return header_bytes.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")
    if ext in {".docx", ".xlsx", ".pptx", ".zip"}:
        return header_bytes.startswith((b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08"))
    if ext == ".mp4":
        return len(header_bytes) >= 12 and header_bytes[4:8] == b"ftyp"
    if ext == ".webm":
        return header_bytes.startswith(b"\x1a\x45\xdf\xa3")
    if ext in {".txt", ".md", ".csv", ".json"}:
        if b"\x00" in header_bytes:
            return False
        # Reject common binary/HTML executable payloads disguised as plain text/CSV
        lower_prefix = header_bytes.lstrip().lower()
        if lower_prefix.startswith((b"<!doctype html", b"<html", b"<script", b"\x7felf", b"mz")):
            return False
        try:
            header_bytes.decode("utf-8")
            return True
        except UnicodeDecodeError:
            # Allow partial multi-byte UTF-8 sequence at end of truncated 32-byte slice
            for trim in range(1, min(4, len(header_bytes))):
                try:
                    header_bytes[:-trim].decode("utf-8")
                    return True
                except UnicodeDecodeError:
                    continue
            return False
    return False
