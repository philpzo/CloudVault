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

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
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
