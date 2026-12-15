import { apiRequest } from "@/services/apiClient";
import type {
  AbortUploadResponse,
  ActivityListResponse,
  DeleteFileResponse,
  DownloadUrlResponse,
  FileDetailItem,
  FileListResponse,
  FileRecordItem,
  MaintenanceRunResponse,
  UploadUrlPayload,
  UploadUrlResponse,
  WorkerStatusResponse,
} from "@/types/api";

export interface FetchFilesParams {
  page?: number;
  page_size?: number;
  search?: string;
  file_type?: string;
  folder_id?: string | null;
  root_only?: boolean;
  starred?: boolean;
  trashed?: boolean;
  sort_by?: "name" | "size" | "date";
  sort_order?: "asc" | "desc";
}

export async function requestUploadUrl(
  accessToken: string,
  payload: UploadUrlPayload,
): Promise<UploadUrlResponse> {
  return apiRequest<UploadUrlResponse>("/files/upload-url", {
    method: "POST",
    body: payload,
    accessToken,
  });
}

export function uploadFileToPresignedUrl(
  uploadUrl: string,
  file: File,
  requiredHeaders: Record<string, string>,
  options: {
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);

    for (const [key, value] of Object.entries(requiredHeaders)) {
      xhr.setRequestHeader(key, value);
    }

    const handleAbort = () => {
      xhr.abort();
    };

    if (options.signal) {
      if (options.signal.aborted) {
        reject(new DOMException("Upload cancelled", "AbortError"));
        return;
      }
      options.signal.addEventListener("abort", handleAbort, { once: true });
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0 && options.onProgress) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        options.onProgress(pct);
      }
    };

    xhr.onload = () => {
      options.signal?.removeEventListener("abort", handleAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        options.onProgress?.(100);
        resolve();
      } else {
        reject(new Error(`Object storage upload failed with status ${xhr.status}`));
      }
    };

    xhr.onerror = () => {
      options.signal?.removeEventListener("abort", handleAbort);
      reject(new Error("Network error while uploading directly to private cloud storage."));
    };

    xhr.onabort = () => {
      options.signal?.removeEventListener("abort", handleAbort);
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    xhr.send(file);
  });
}

export async function completeFileUpload(
  accessToken: string,
  fileId: string,
): Promise<FileRecordItem> {
  return apiRequest<FileRecordItem>("/files/complete", {
    method: "POST",
    body: { file_id: fileId },
    accessToken,
  });
}

export async function abortFileUpload(
  accessToken: string,
  fileId: string,
): Promise<AbortUploadResponse> {
  return apiRequest<AbortUploadResponse>(`/files/${fileId}/abort`, {
    method: "POST",
    accessToken,
  });
}

export async function fetchUserFiles(
  accessToken: string,
  paramsOrSignal?: FetchFilesParams | AbortSignal,
  maybeSignal?: AbortSignal,
): Promise<FileListResponse> {
  const params =
    paramsOrSignal instanceof AbortSignal ? {} : (paramsOrSignal ?? {});
  const signal =
    paramsOrSignal instanceof AbortSignal ? paramsOrSignal : maybeSignal;

  const query = new URLSearchParams();
  if (params.page !== undefined) query.set("page", String(params.page));
  if (params.page_size !== undefined) query.set("page_size", String(params.page_size));
  if (params.search && params.search.trim()) query.set("search", params.search.trim());
  if (params.file_type && params.file_type !== "all") query.set("file_type", params.file_type);
  if (params.folder_id) query.set("folder_id", params.folder_id);
  if (params.root_only) query.set("root_only", "true");
  if (params.starred) query.set("starred", "true");
  if (params.trashed) query.set("trashed", "true");
  if (params.sort_by) query.set("sort_by", params.sort_by);
  if (params.sort_order) query.set("sort_order", params.sort_order);

  const qs = query.toString();
  return apiRequest<FileListResponse>(`/files${qs ? `?${qs}` : ""}`, {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function fetchFileDetail(
  accessToken: string,
  fileId: string,
): Promise<FileDetailItem> {
  return apiRequest<FileDetailItem>(`/files/${fileId}`, {
    method: "GET",
    accessToken,
  });
}

export async function getFileDownloadUrl(
  accessToken: string,
  fileId: string,
): Promise<DownloadUrlResponse> {
  return apiRequest<DownloadUrlResponse>(`/files/${fileId}/download-url`, {
    method: "GET",
    accessToken,
  });
}

export async function updateFileMetadata(
  accessToken: string,
  fileId: string,
  payload: { name?: string; folder_id?: string | null },
): Promise<FileRecordItem> {
  return apiRequest<FileRecordItem>(`/files/${fileId}`, {
    method: "PATCH",
    body: payload,
    accessToken,
  });
}

export async function deleteFile(
  accessToken: string,
  fileId: string,
): Promise<DeleteFileResponse> {
  return apiRequest<DeleteFileResponse>(`/files/${fileId}`, {
    method: "DELETE",
    accessToken,
  });
}

export async function fetchUserActivities(
  accessToken: string,
  signal?: AbortSignal,
): Promise<ActivityListResponse> {
  return apiRequest<ActivityListResponse>("/files/activities", {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function reprocessFile(
  accessToken: string,
  fileId: string,
): Promise<FileRecordItem> {
  return apiRequest<FileRecordItem>(`/files/${fileId}/reprocess`, {
    method: "POST",
    accessToken,
  });
}

export async function fetchWorkerStatus(
  accessToken: string,
  signal?: AbortSignal,
): Promise<WorkerStatusResponse> {
  return apiRequest<WorkerStatusResponse>("/jobs/worker-status", {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function runWorkspaceMaintenance(
  accessToken: string,
): Promise<MaintenanceRunResponse> {
  return apiRequest<MaintenanceRunResponse>("/jobs/maintenance/run", {
    method: "POST",
    accessToken,
  });
}

export async function toggleFileStar(
  accessToken: string,
  fileId: string,
  starred: boolean,
): Promise<FileRecordItem> {
  return apiRequest<FileRecordItem>(`/files/${fileId}/star`, {
    method: "POST",
    body: { starred },
    accessToken,
  });
}

export async function moveFileToTrash(
  accessToken: string,
  fileId: string,
): Promise<FileRecordItem> {
  return apiRequest<FileRecordItem>(`/files/${fileId}/trash`, {
    method: "POST",
    accessToken,
  });
}

export async function restoreTrashedFile(
  accessToken: string,
  fileId: string,
): Promise<FileRecordItem> {
  return apiRequest<FileRecordItem>(`/files/${fileId}/restore`, {
    method: "POST",
    accessToken,
  });
}
