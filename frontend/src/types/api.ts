export interface HealthResponse {
  status: string;
  application: string;
}

export interface DatabaseHealthResponse {
  status: string;
  database: string;
}

export type HealthConnectionState = "checking" | "online" | "offline";

export interface ValidationErrorDetail {
  loc?: Array<string | number>;
  msg?: string;
  type?: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    request_id?: string;
    details?: ValidationErrorDetail[];
  };
}

export interface StorageQuota {
  max_storage_bytes: number;
  used_storage_bytes: number;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  account_status: string;
  email_verified?: boolean;
  has_password?: boolean;
  auth_providers?: string[];
  created_at: string;
  updated_at: string;
  storage_quota: StorageQuota | null;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: UserProfile;
}

export interface AuthProvidersResponse {
  google_enabled: boolean;
  smtp_enabled: boolean;
}

export interface GoogleAuthStartResponse {
  authorization_url: string;
}

export interface GoogleAuthTokenResponse extends AuthTokenResponse {
  next_path: string | null;
}

export interface ActionMessageResponse {
  message: string;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
  confirm_password?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface BreadcrumbItem {
  id: string;
  name: string;
}

export interface UploadUrlPayload {
  filename: string;
  content_type: string;
  size_bytes: number;
  folder_id?: string | null;
}

export interface UploadUrlResponse {
  file_id: string;
  object_key: string;
  upload_url: string;
  method: string;
  required_headers: Record<string, string>;
  expires_in: number;
}

export interface FileRecordItem {
  id: string;
  folder_id: string | null;
  original_filename: string;
  sanitized_filename: string;
  mime_type: string;
  extension: string;
  category: "documents" | "images" | "archives" | "code";
  size_bytes: number;
  status: string;
  processing_status?: string;
  scan_status?: string;
  processing_error?: string | null;
  processing_attempts?: number;
  last_task_id?: string | null;
  processed_at?: string | null;
  scanned_at?: string | null;
  thumbnail_available?: boolean;
  is_starred?: boolean;
  trashed_at?: string | null;
  image_width?: number | null;
  image_height?: number | null;
  sha256_checksum?: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface FileDetailItem extends FileRecordItem {
  object_key: string;
  etag: string | null;
  breadcrumbs: BreadcrumbItem[];
  storage_exists: boolean;
}

export interface FileListResponse {
  items: FileRecordItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface DownloadUrlResponse {
  file_id: string;
  filename: string;
  download_url: string;
  expires_in: number;
}

export interface DeleteFileResponse {
  file_id: string;
  status: string;
  message: string;
}

export interface FolderSummary {
  id: string;
  parent_id: string | null;
  name: string;
  subfolder_count: number;
  file_count: number;
  created_at: string;
  updated_at: string;
}

export interface FolderListResponse {
  items: FolderSummary[];
  total: number;
}

export interface FolderDetailResponse {
  folder: FolderSummary;
  breadcrumbs: BreadcrumbItem[];
  subfolders: FolderSummary[];
  files: FileRecordItem[];
}

export interface DeleteFolderResponse {
  id: string;
  message: string;
}

export interface ShareRecordItem {
  id: string;
  file_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  file_status: string;
  token_prefix: string;
  recipient_email: string | null;
  access_count: number;
  last_accessed_at: string | null;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  status: "active" | "expired" | "revoked";
}

export interface CreateSharePayload {
  file_id: string;
  expires_in_minutes: number;
  recipient_email?: string | null;
}

export interface CreateShareResponse {
  share: ShareRecordItem;
  share_token: string;
  share_path: string;
}

export interface ShareListResponse {
  items: ShareRecordItem[];
  total: number;
}

export interface RevokeShareResponse {
  id: string;
  status: string;
  revoked_at: string;
  message: string;
}

export interface PublicShareInfo {
  share_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  expires_at: string;
  recipient_restricted: boolean;
  access_count: number;
}

export interface ActivityLogItem {
  id: string;
  file_id: string | null;
  category: string;
  action: string;
  outcome?: "success" | "denied" | "warning" | string;
  detail: string;
  ip_address?: string | null;
  request_id?: string | null;
  created_at: string;
}

export interface ActivityListResponse {
  items: ActivityLogItem[];
}

export interface AbortUploadResponse {
  file_id: string;
  status: string;
  message: string;
}

export interface StorageCategoryBreakdown {
  category: string;
  file_count: number;
  total_bytes: number;
}

export interface DashboardStorageResponse {
  used_bytes: number;
  max_bytes: number;
  available_bytes: number;
  usage_percent: number;
  categories: StorageCategoryBreakdown[];
}

export interface DashboardSummaryResponse {
  total_files: number;
  total_folders: number;
  storage_used_bytes: number;
  storage_max_bytes: number;
  storage_available_bytes: number;
  active_shares: number;
  expired_shares: number;
  revoked_shares: number;
  recent_uploads_count: number;
  recent_downloads_count: number;
  security_alerts_count: number;
  recent_activity: ActivityLogItem[];
}

export interface PaginatedActivityResponse {
  items: ActivityLogItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface RecentFilesResponse {
  items: FileRecordItem[];
}

export interface WorkerStatusResponse {
  celery_broker_configured: boolean;
  celery_worker_online: boolean;
  celery_workers: string[];
  clamav_enabled: boolean;
  clamav_installed: boolean;
  clamav_reachable: boolean;
  clamav_mode: string;
  clamav_detail: string;
}

export interface MaintenanceRunResponse {
  reconciled_used_bytes: number;
  cleaned_pending_uploads: number;
  missing_objects_marked: number;
  expired_shares_marked: number;
}

export type SharePermissionMode = "view_and_download" | "view_only";

export interface ShareCreatePayloadV2 {
  file_id?: string;
  folder_id?: string;
  expires_in_minutes?: number;
  recipient_email?: string;
  permission_mode?: SharePermissionMode;
  view_duration_minutes?: number;
}

export interface ShareItemV2 {
  id: string;
  file_id: string | null;
  folder_id: string | null;
  resource_type: "file" | "folder";
  resource_name: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  file_status: string;
  token_prefix: string;
  recipient_email: string | null;
  recipient_user_id: string | null;
  permission_mode: SharePermissionMode;
  view_duration_minutes: number | null;
  invitation_status: string;
  allow_download: boolean;
  access_count: number;
  last_accessed_at: string | null;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  status: "active" | "expired" | "revoked";
}

export interface ShareCreateResponseV2 {
  share: ShareItemV2;
  share_token: string;
  share_path: string;
}

export interface ShareListResponseV2 {
  items: ShareItemV2[];
  total: number;
}

export interface PublicShareInfoV2 {
  share_id: string;
  file_id: string | null;
  folder_id: string | null;
  resource_type: "file" | "folder";
  filename: string;
  mime_type: string;
  size_bytes: number;
  permission_mode: SharePermissionMode;
  allow_download: boolean;
  requires_authentication: boolean;
  invitation_status: string;
  owner_name: string | null;
  owner_email: string | null;
  expires_at: string;
  view_duration_minutes: number | null;
  first_opened_at: string | null;
  view_expires_at: string | null;
  viewer_session_expired: boolean;
  status: string;
  recipient_restricted: boolean;
  access_count: number;
}

export interface SharedWithMeItem {
  share_id: string;
  resource_type: "file" | "folder";
  file_id: string | null;
  folder_id: string | null;
  resource_name: string;
  mime_type: string;
  size_bytes: number;
  owner_id: string;
  owner_name: string;
  owner_email: string;
  permission_mode: SharePermissionMode;
  allow_download: boolean;
  invitation_status: string;
  status: string;
  expires_at: string;
  view_duration_minutes: number | null;
  first_opened_at: string | null;
  view_expires_at: string | null;
  viewer_session_expired: boolean;
  created_at: string;
}

export interface SharedWithMeListResponse {
  items: SharedWithMeItem[];
  pending_invitations: SharedWithMeItem[];
  total: number;
  pending_total: number;
}

export interface OpenShareSessionResponse {
  share_id: string;
  permission_mode: SharePermissionMode;
  allow_download: boolean;
  first_opened_at: string | null;
  view_expires_at: string | null;
  remaining_seconds: number | null;
  share_expires_at: string;
  viewer_label: string;
}

export interface SharedFolderContentsResponse {
  share_id: string;
  root_folder_id: string;
  current_folder_id: string;
  current_folder_name: string;
  permission_mode: SharePermissionMode;
  allow_download: boolean;
  first_opened_at: string | null;
  view_expires_at: string | null;
  remaining_seconds: number | null;
  breadcrumbs: BreadcrumbItem[];
  subfolders: Array<{
    id: string;
    parent_id: string | null;
    name: string;
    subfolder_count: number;
    file_count: number;
    created_at: string;
    updated_at: string;
  }>;
  files: FileRecordItem[];
}

export interface PreviewContentResponse {
  kind:
    | "image"
    | "pdf"
    | "video"
    | "text"
    | "document"
    | "spreadsheet"
    | "presentation"
    | "unsupported";
  filename: string;
  mime_type: string;
  size_bytes: number;
  permission_mode: SharePermissionMode;
  watermark_text: string;
  supports_inline_stream: boolean;
  first_opened_at: string | null;
  view_expires_at: string | null;
  remaining_seconds: number | null;
  text_content: string | null;
  sections: Array<{
    title: string;
    items?: string[];
    rows?: string[][];
  }> | null;
  unsupported_reason: string | null;
}
