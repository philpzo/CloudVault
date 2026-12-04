import type {
  PreviewActivityItem,
  PreviewFileItem,
  PreviewFolderItem,
  PreviewShareItem,
} from "@/types/ui";

/**
 * Isolated Module 1 UI preview fixtures.
 * These static samples illustrate layout hierarchy only and are NEVER returned
 * by or persisted in the backend in Module 1.
 */

export const PREVIEW_STORAGE_BREAKDOWN = [
  { label: "Documents", bytes: 4_820_000_000, colorClass: "bg-navy-900" },
  { label: "Media & Assets", bytes: 3_150_000_000, colorClass: "bg-electric-500" },
  { label: "Encrypted Archives", bytes: 1_940_000_000, colorClass: "bg-indigo-500" },
] as const;

export const PREVIEW_QUOTA_BYTES = 25 * 1024 * 1024 * 1024; // 25 GB preview allocation

export const PREVIEW_FILES: PreviewFileItem[] = [
  {
    id: "prev-file-1",
    name: "zero-trust-threat-model-v2.pdf",
    category: "documents",
    sizeBytes: 2_840_000,
    updatedAtLabel: "Sample preview",
    folderPath: "/Security Specs",
    encryptionLabel: "Envelope key ready (Module 2+)",
  },
  {
    id: "prev-file-2",
    name: "architecture-topology.png",
    category: "images",
    sizeBytes: 1_420_000,
    updatedAtLabel: "Sample preview",
    folderPath: "/Architecture",
    encryptionLabel: "Private MinIO bucket",
  },
  {
    id: "prev-file-3",
    name: "disaster-recovery-snapshot.tar.gz",
    category: "archives",
    sizeBytes: 48_900_000,
    updatedAtLabel: "Sample preview",
    folderPath: "/Backups",
    encryptionLabel: "Private MinIO bucket",
  },
  {
    id: "prev-file-4",
    name: "bucket-iam-policy-draft.json",
    category: "code",
    sizeBytes: 18_400,
    updatedAtLabel: "Sample preview",
    folderPath: "/Infrastructure",
    encryptionLabel: "Policy blueprint",
  },
];

export const PREVIEW_FOLDERS: PreviewFolderItem[] = [
  {
    id: "prev-folder-1",
    name: "Architecture",
    path: "/Architecture",
    itemCount: 6,
    sizeBytes: 14_200_000,
    policyLabel: "Private (Owner only)",
  },
  {
    id: "prev-folder-2",
    name: "Security Specs",
    path: "/Security Specs",
    itemCount: 4,
    sizeBytes: 8_950_000,
    policyLabel: "Zero-Trust Restricted",
  },
  {
    id: "prev-folder-3",
    name: "Backups",
    path: "/Backups",
    itemCount: 3,
    sizeBytes: 128_000_000,
    policyLabel: "Immutable Retention Preview",
  },
];

export const PREVIEW_SHARES: PreviewShareItem[] = [
  {
    id: "prev-share-1",
    resourceName: "zero-trust-threat-model-v2.pdf",
    tokenPreview: "cv_sh_9f2a••••••81c4",
    permission: "Read-only",
    expiresLabel: "24h window (preview)",
    status: "active",
  },
  {
    id: "prev-share-2",
    resourceName: "architecture-topology.png",
    tokenPreview: "cv_sh_3b1d••••••44e0",
    permission: "Download allowed",
    expiresLabel: "Expires in 2h (preview)",
    status: "expiring",
  },
  {
    id: "prev-share-3",
    resourceName: "legacy-sprint-notes.md",
    tokenPreview: "cv_sh_7c09••••••12a8",
    permission: "Read-only",
    expiresLabel: "Manually revoked (preview)",
    status: "revoked",
  },
];

export const PREVIEW_ACTIVITY: PreviewActivityItem[] = [
  {
    id: "prev-act-1",
    category: "security",
    title: "Private bucket policy verification layout",
    detail: "MinIO bucket cloudvault-private configured with anonymous access disabled.",
    actorLabel: "System Infrastructure",
    timestampLabel: "Layout preview",
  },
  {
    id: "prev-act-2",
    category: "upload",
    title: "Object upload audit entry template",
    detail: "Will record SHA-256 checksum, byte size, and encryption metadata in later modules.",
    actorLabel: "Account Owner (Sample)",
    timestampLabel: "Layout preview",
  },
  {
    id: "prev-act-3",
    category: "share",
    title: "Expiring share link issuance template",
    detail: "Will track signed token generation, TTL expiration, and download limits.",
    actorLabel: "Account Owner (Sample)",
    timestampLabel: "Layout preview",
  },
  {
    id: "prev-act-4",
    category: "revoke",
    title: "Immediate link revocation template",
    detail: "Will invalidate active share tokens immediately across edge and Redis cache.",
    actorLabel: "Account Owner (Sample)",
    timestampLabel: "Layout preview",
  },
];
