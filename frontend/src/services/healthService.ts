import { apiGet } from "@/services/apiClient";
import type { HealthResponse } from "@/types/api";

export async function fetchBackendHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiGet<HealthResponse>("/health", signal);
}
