import { ApiError, apiRequest, getApiBaseUrl } from "@/services/apiClient";
import type {
  CreateSharePayload,
  CreateShareResponse,
  OpenShareSessionResponse,
  PreviewContentResponse,
  PublicShareInfoV2,
  RevokeShareResponse,
  ShareCreatePayloadV2,
  ShareCreateResponseV2,
  SharedFolderContentsResponse,
  SharedWithMeListResponse,
  ShareListResponseV2,
  ShareItemV2,
} from "@/types/api";

async function fetchBlobWithError(url: string, accessToken?: string | null): Promise<Blob> {
  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const response = await fetch(url, {
    method: "GET",
    headers,
    credentials: "include",
  });
  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    let code = `HTTP_${response.status}`;
    try {
      const data = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      if (data?.error?.message) message = data.error.message;
      if (data?.error?.code) code = data.error.code;
    } catch {
      // keep fallback message
    }
    throw new ApiError(message, response.status, code);
  }
  return response.blob();
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function createShareLink(
  accessToken: string,
  payload: ShareCreatePayloadV2 | CreateSharePayload,
): Promise<ShareCreateResponseV2 & CreateShareResponse> {
  return apiRequest<ShareCreateResponseV2 & CreateShareResponse>("/shares", {
    method: "POST",
    body: payload,
    accessToken,
  });
}

export async function listShares(
  accessToken: string,
  signal?: AbortSignal,
): Promise<ShareListResponseV2> {
  return apiRequest<ShareListResponseV2>("/shares", {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function getShareDetail(
  accessToken: string,
  shareId: string,
): Promise<ShareItemV2> {
  return apiRequest<ShareItemV2>(`/shares/${shareId}`, {
    method: "GET",
    accessToken,
  });
}

export async function revokeShareLink(
  accessToken: string,
  shareId: string,
): Promise<RevokeShareResponse> {
  return apiRequest<RevokeShareResponse>(`/shares/${shareId}`, {
    method: "DELETE",
    accessToken,
  });
}

export async function fetchSharedWithMe(
  accessToken: string,
  signal?: AbortSignal,
): Promise<SharedWithMeListResponse> {
  return apiRequest<SharedWithMeListResponse>("/shares/shared-with-me", {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function openRecipientShare(
  accessToken: string,
  shareId: string,
): Promise<OpenShareSessionResponse> {
  return apiRequest<OpenShareSessionResponse>(`/shares/shared-with-me/${shareId}/open`, {
    method: "POST",
    accessToken,
  });
}

export async function fetchRecipientSharedFolder(
  accessToken: string,
  shareId: string,
  subFolderId?: string,
): Promise<SharedFolderContentsResponse> {
  const qs = subFolderId ? `?sub_folder_id=${encodeURIComponent(subFolderId)}` : "";
  return apiRequest<SharedFolderContentsResponse>(
    `/shares/shared-with-me/${shareId}/folder-contents${qs}`,
    {
      method: "GET",
      accessToken,
    },
  );
}

export async function fetchRecipientPreviewDescriptor(
  accessToken: string,
  shareId: string,
  fileId?: string,
): Promise<PreviewContentResponse> {
  const qs = fileId ? `?file_id=${encodeURIComponent(fileId)}` : "";
  return apiRequest<PreviewContentResponse>(
    `/shares/shared-with-me/${shareId}/preview${qs}`,
    {
      method: "GET",
      accessToken,
    },
  );
}

export async function fetchRecipientPreviewMediaUrl(
  accessToken: string,
  shareId: string,
  fileId?: string,
): Promise<string> {
  const params = new URLSearchParams({ raw: "1" });
  if (fileId) params.set("file_id", fileId);
  const blob = await fetchBlobWithError(
    `${getApiBaseUrl()}/shares/shared-with-me/${shareId}/preview?${params.toString()}`,
    accessToken,
  );
  return URL.createObjectURL(blob);
}

export async function downloadRecipientShareFile(
  accessToken: string,
  shareId: string,
  fileId?: string,
  filename = "download",
): Promise<void> {
  const qs = fileId ? `?file_id=${encodeURIComponent(fileId)}` : "";
  const blob = await fetchBlobWithError(
    `${getApiBaseUrl()}/shares/shared-with-me/${shareId}/download${qs}`,
    accessToken,
  );
  triggerBrowserDownload(blob, filename);
}

export async function fetchPublicShareInfo(
  token: string,
  accessToken?: string | null,
  signal?: AbortSignal,
): Promise<PublicShareInfoV2> {
  return apiRequest<PublicShareInfoV2>(`/public/shares/${encodeURIComponent(token)}`, {
    method: "GET",
    accessToken,
    credentials: "include",
    signal,
  });
}

export async function openPublicShareSession(
  token: string,
  accessToken?: string | null,
): Promise<OpenShareSessionResponse> {
  return apiRequest<OpenShareSessionResponse>(
    `/public/shares/${encodeURIComponent(token)}/open`,
    {
      method: "POST",
      accessToken,
      credentials: "include",
    },
  );
}

export async function fetchPublicSharedFolder(
  token: string,
  subFolderId?: string,
  accessToken?: string | null,
): Promise<SharedFolderContentsResponse> {
  const qs = subFolderId ? `?sub_folder_id=${encodeURIComponent(subFolderId)}` : "";
  return apiRequest<SharedFolderContentsResponse>(
    `/public/shares/${encodeURIComponent(token)}/folder-contents${qs}`,
    {
      method: "GET",
      accessToken,
      credentials: "include",
    },
  );
}

export async function fetchPublicPreviewDescriptor(
  token: string,
  fileId?: string,
  accessToken?: string | null,
): Promise<PreviewContentResponse> {
  const qs = fileId ? `?file_id=${encodeURIComponent(fileId)}` : "";
  return apiRequest<PreviewContentResponse>(
    `/public/shares/${encodeURIComponent(token)}/preview${qs}`,
    {
      method: "GET",
      accessToken,
      credentials: "include",
    },
  );
}

export async function fetchPublicPreviewMediaUrl(
  token: string,
  fileId?: string,
  accessToken?: string | null,
): Promise<string> {
  const params = new URLSearchParams({ raw: "1" });
  if (fileId) params.set("file_id", fileId);
  const blob = await fetchBlobWithError(
    `${getApiBaseUrl()}/public/shares/${encodeURIComponent(token)}/preview?${params.toString()}`,
    accessToken,
  );
  return URL.createObjectURL(blob);
}

export async function downloadPublicShareFile(
  token: string,
  filename: string,
  accessToken?: string | null,
  fileId?: string,
): Promise<void> {
  const qs = fileId ? `?file_id=${encodeURIComponent(fileId)}` : "";
  const blob = await fetchBlobWithError(
    `${getApiBaseUrl()}/public/shares/${encodeURIComponent(token)}/download${qs}`,
    accessToken,
  );
  triggerBrowserDownload(blob, filename);
}
