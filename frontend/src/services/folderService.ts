import { apiRequest } from "@/services/apiClient";
import type {
  DeleteFolderResponse,
  FolderDetailResponse,
  FolderListResponse,
  FolderSummary,
} from "@/types/api";

export async function createFolder(
  accessToken: string,
  payload: { name: string; parent_id?: string | null },
): Promise<FolderSummary> {
  return apiRequest<FolderSummary>("/folders", {
    method: "POST",
    body: payload,
    accessToken,
  });
}

export async function listFolders(
  accessToken: string,
  options: { parent_id?: string | null; include_all?: boolean } = {},
  signal?: AbortSignal,
): Promise<FolderListResponse> {
  const query = new URLSearchParams();
  if (options.include_all) {
    query.set("include_all", "true");
  } else if (options.parent_id) {
    query.set("parent_id", options.parent_id);
  }
  const qs = query.toString();
  return apiRequest<FolderListResponse>(`/folders${qs ? `?${qs}` : ""}`, {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function fetchFolderDetail(
  accessToken: string,
  folderId: string,
  signal?: AbortSignal,
): Promise<FolderDetailResponse> {
  return apiRequest<FolderDetailResponse>(`/folders/${folderId}`, {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function updateFolder(
  accessToken: string,
  folderId: string,
  payload: { name?: string; parent_id?: string | null },
): Promise<FolderSummary> {
  return apiRequest<FolderSummary>(`/folders/${folderId}`, {
    method: "PATCH",
    body: payload,
    accessToken,
  });
}

export async function deleteFolder(
  accessToken: string,
  folderId: string,
): Promise<DeleteFolderResponse> {
  return apiRequest<DeleteFolderResponse>(`/folders/${folderId}`, {
    method: "DELETE",
    accessToken,
  });
}
