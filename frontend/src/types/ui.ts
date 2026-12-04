export type FileCategory = "all" | "documents" | "images" | "archives" | "code";

export type ViewMode = "grid" | "list";

export interface PreviewFileItem {
  id: string;
  name: string;
  category: Exclude<FileCategory, "all">;
  sizeBytes: number;
  updatedAtLabel: string;
  folderPath: string;
  encryptionLabel: string;
}

export interface PreviewFolderItem {
  id: string;
  name: string;
  path: string;
  itemCount: number;
  sizeBytes: number;
  policyLabel: string;
}

export type ShareLinkStatus = "active" | "expiring" | "revoked" | "expired";

export interface PreviewShareItem {
  id: string;
  resourceName: string;
  tokenPreview: string;
  permission: "Read-only" | "Download allowed";
  expiresLabel: string;
  status: ShareLinkStatus;
}

export type ActivityCategory =
  | "auth"
  | "upload"
  | "access"
  | "share"
  | "revoke"
  | "security";

export interface PreviewActivityItem {
  id: string;
  category: ActivityCategory;
  title: string;
  detail: string;
  actorLabel: string;
  timestampLabel: string;
}
