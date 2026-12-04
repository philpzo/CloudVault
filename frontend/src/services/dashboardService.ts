import { apiRequest } from "@/services/apiClient";
import type {
  DashboardStorageResponse,
  DashboardSummaryResponse,
  PaginatedActivityResponse,
  RecentFilesResponse,
} from "@/types/api";

export interface FetchActivityParams {
  page?: number;
  page_size?: number;
  category?: string;
  outcome?: string;
  action?: string;
  search?: string;
}

export async function fetchDashboardSummary(
  accessToken: string,
  signal?: AbortSignal,
): Promise<DashboardSummaryResponse> {
  return apiRequest<DashboardSummaryResponse>("/dashboard/summary", {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function fetchDashboardStorage(
  accessToken: string,
  signal?: AbortSignal,
): Promise<DashboardStorageResponse> {
  return apiRequest<DashboardStorageResponse>("/dashboard/storage", {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function fetchDashboardRecentFiles(
  accessToken: string,
  limit = 6,
  signal?: AbortSignal,
): Promise<RecentFilesResponse> {
  return apiRequest<RecentFilesResponse>(`/dashboard/recent-files?limit=${limit}`, {
    method: "GET",
    accessToken,
    signal,
  });
}

export async function fetchPaginatedActivity(
  accessToken: string,
  params: FetchActivityParams = {},
  signal?: AbortSignal,
): Promise<PaginatedActivityResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  if (params.category && params.category !== "all") {
    qs.set("category", params.category);
  }
  if (params.outcome && params.outcome !== "all") {
    qs.set("outcome", params.outcome);
  }
  if (params.action) qs.set("action", params.action);
  if (params.search && params.search.trim()) {
    qs.set("search", params.search.trim());
  }

  const query = qs.toString();
  return apiRequest<PaginatedActivityResponse>(
    query ? `/activity?${query}` : "/activity",
    {
      method: "GET",
      accessToken,
      signal,
    },
  );
}
