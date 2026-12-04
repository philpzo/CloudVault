"""Centralized zero-trust permission actions and resource types."""

from enum import Enum


class PermissionAction(str, Enum):
    """Canonical authorization actions enforced across files, folders, and sharing."""

    READ = "read"
    UPLOAD = "upload"
    DOWNLOAD = "download"
    RENAME = "rename"
    MOVE = "move"
    DELETE = "delete"
    SHARE = "share"


class ResourceType(str, Enum):
    """Protected resource categories."""

    FILE = "file"
    FOLDER = "folder"
