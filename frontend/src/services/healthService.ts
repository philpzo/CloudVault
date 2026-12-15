import { apiGet } from "@/services/apiClient";
import type { DatabaseHealthResponse, HealthResponse } from "@/types/api";

export async function fetchBackendHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiGet<HealthResponse>("/health", signal);
}

export async function fetchDatabaseHealth(signal?: AbortSignal): Promise<DatabaseHealthResponse> {
  return apiGet<DatabaseHealthResponse>("/health/db", signal);
}
