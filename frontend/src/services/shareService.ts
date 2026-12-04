import { ApiError, apiRequest, getApiBaseUrl } from "@/services/apiClient";
import type {
  CreateSharePayload,
  CreateShareResponse,
  PublicShareInfo,
  RevokeShareResponse,
  ShareListResponse,
  ShareRecordItem,
} from "@/types/api";

export async function createShareLink(
  accessToken: string,
  payload: CreateSharePayload,
): Promise<CreateShareResponse> {
  return apiRequest<CreateShareResponse>("/shares", {
    method: "POST",
    body: payload,
    accessToken,
  });
}

export async function listShares(
  accessToken: string,
  signal?: AbortSignal,
): Promise<ShareListResponse> {
  return apiRequest<ShareListResponse>("/shares", {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function getShareDetail(
  accessToken: string,
  shareId: string,
): Promise<ShareRecordItem> {
  return apiRequest<ShareRecordItem>(`/shares/${shareId}`, {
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

export async function fetchPublicShareInfo(
  token: string,
  accessToken?: string | null,
  signal?: AbortSignal,
): Promise<PublicShareInfo> {
  return apiRequest<PublicShareInfo>(`/public/shares/${encodeURIComponent(token)}`, {
    method: "GET",
    accessToken,
    credentials: "omit",
    signal,
  });
}

export async function downloadPublicShareFile(
  token: string,
  filename: string,
  accessToken?: string | null,
): Promise<void> {
  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(
    `${getApiBaseUrl()}/public/shares/${encodeURIComponent(token)}/download`,
    {
      method: "GET",
      headers,
      credentials: "omit",
    },
  );

  if (!response.ok) {
    let message = `Download failed with status ${response.status}`;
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

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
